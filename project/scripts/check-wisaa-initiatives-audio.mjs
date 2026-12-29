// Comprehensive Phase-2 verification suite for Wisaa Interactive Initiatives Engine & Honest Audio Studio.
// Tests: static CSP/Worker hygiene, 12 MP3 assets + ASR receipt, R2 -> ASSETS -> fallback audio resolution,
// both Flagship Initiatives (Reading Mystery + Water Conservation), Teacher Custom Initiative Generator,
// mid-branch save & cross-profile resume, honest denominators, cross-school isolation, and exam-free
// Teacher Initiative Report with locked computed metrics + linked evidence + Arabic DOCX export.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import zlib from 'node:zlib';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';

// Support esbuild-style `?raw` imports when running unit tests directly in Node 24
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('?raw')) {
      const filePath = fileURLToPath(url.slice(0, -4));
      return {
        format: 'module',
        shortCircuit: true,
        source: `export default ${JSON.stringify(readFileSync(filePath, 'utf8'))};`,
      };
    }
    return nextLoad(url, context);
  },
});

const audioStudio = await import('../cloudflare/published81/wisaa/audio-studio.mjs');
const initFeature = await import('../cloudflare/published81/wisaa/feature-initiatives.mjs');
const reports = await import('../cloudflare/published81/wisaa/wisaa-reports.mjs');
const {WisaaError, jsonRes, errorRes, readJson, SECURITY_HEADERS} = await import('../cloudflare/published81/wisaa/wisaa-http.mjs');
const {buildArabicDocx, DOCX_MIME} = await import('../cloudflare/published81/wisaa/docx-export.mjs');

const ROOT = path.resolve(import.meta.dirname, '..');
const WISAA_DIR = path.join(ROOT, 'cloudflare/published81/wisaa');
const AUDIO_DIR = path.join(WISAA_DIR, 'audio-assets');
const PROOF_FILE = path.join(ROOT, 'docs/wisaa/evidence/rc-20261204/audio-proof/audio-verification.json');

// Minimal Cloudflare D1 adapter over Node 24 built-in node:sqlite
function createSqliteD1() {
  const raw = new DatabaseSync(':memory:');
  const wrapStmt = (sql, bound = []) => ({
    bind: (...vals) => wrapStmt(sql, vals),
    async first() {
      const row = raw.prepare(sql).get(...bound);
      return row === undefined ? null : {...row};
    },
    async all() {
      const results = raw.prepare(sql).all(...bound).map(r => ({...r}));
      return {results};
    },
    async run() {
      const info = raw.prepare(sql).run(...bound);
      return {success: true, meta: {changes: Number(info.changes || 0)}};
    },
  });
  return {
    raw,
    prepare: sql => wrapStmt(sql),
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

const results = [];
async function check(name, fn) {
  const t0 = Date.now();
  const detail = await fn();
  results.push({name, pass: true, ms: Date.now() - t0, detail});
  console.log(`[PASS] ${name}`);
}

const ORIGIN = 'http://127.0.0.1:8787';

function makeHelpers({actor = null, db = null, clock = () => 1764892800000} = {}) {
  return {
    SECURITY_HEADERS,
    WisaaError,
    jsonRes,
    errorRes,
    readJson,
    requireDb: env => env?.DB || db,
    nowMs: () => clock(),
    teacher: async () => {
      if (!actor) throw new WisaaError(401, 'login_required', 'سجّل الدخول أولًا.');
      return actor;
    },
    optionalTeacher: async () => actor,
  };
}

async function callApi(mod, method, pathAndQuery, {body = null, cookie = '', actor = null, env = {}, clock} = {}) {
  const headers = {Origin: ORIGIN};
  if (cookie) headers.Cookie = cookie;
  if (body !== null) headers['Content-Type'] = 'application/json';
  const req = new Request(`${ORIGIN}${pathAndQuery}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const helpers = makeHelpers({actor, db: env.DB, clock});
  try {
    const res = await mod.handleApi(req, env, {}, helpers);
    if (!res) return {status: 404, data: null, res: null};
    const ct = res.headers.get('Content-Type') || '';
    const data = ct.includes('application/json') ? await res.json() : null;
    return {status: res.status, data, res, setCookie: res.headers.get('Set-Cookie') || ''};
  } catch (err) {
    const res = errorRes(err);
    return {status: res.status, data: await res.json(), res, setCookie: ''};
  }
}

function extractCookiePair(setCookieHeader) {
  return String(setCookieHeader || '').split(';')[0].trim();
}

async function main() {
  // 1. Static hygiene & syntax check on all owned files
  await check('INIT-01 Syntax, zero node: imports, zero innerHTML, zero mveed, compact gzip footprint', async () => {
    const jsFiles = [
      'audio-studio.mjs',
      'catalog-play.js',
      'initiatives-data.mjs',
      'feature-initiatives.mjs',
      'initiatives-pages.mjs',
      'initiatives-client.js',
    ];
    let rawSum = 0;
    let gzSum = 0;
    const combinedChunks = [];
    for (const f of jsFiles) {
      const fp = path.join(WISAA_DIR, f);
      const syn = spawnSync(process.execPath, ['--check', fp], {encoding: 'utf8'});
      assert.equal(syn.status, 0, `Syntax check failed on ${f}: ${syn.stderr}`);
      const src = await fs.readFile(fp, 'utf8');
      assert.equal(/from\s+['"]node:|import\s*\(\s*['"]node:/.test(src), false, `Forbidden node: import in ${f}`);
      assert.equal(/\.(?:innerHTML|outerHTML|insertAdjacentHTML)\b/.test(src), false, `Forbidden HTML sink in ${f}`);
      assert.equal(/mveed/i.test(src), false, `Forbidden reference in ${f}`);
      if (f === 'feature-initiatives.mjs') {
        assert.equal(/\b(?:LIKE|GLOB)\s+\?/i.test(src), false, 'feature-initiatives.mjs must not use SQLite LIKE/GLOB (Cloudflare D1 50-byte limit)');
      }
      if (f.startsWith('initiatives') || f === 'feature-initiatives.mjs') {
        rawSum += Buffer.byteLength(src, 'utf8');
        combinedChunks.push(src);
      }
    }
    const cssSrc = await fs.readFile(path.join(WISAA_DIR, 'initiatives.css'), 'utf8');
    assert.equal(/mveed/i.test(cssSrc), false);
    assert.ok(cssSrc.includes('prefers-reduced-motion'), 'CSS must respect prefers-reduced-motion');
    rawSum += Buffer.byteLength(cssSrc, 'utf8');
    combinedChunks.push(cssSrc);
    gzSum = zlib.gzipSync(Buffer.from(combinedChunks.join('\n'), 'utf8'), {level: 9}).length;
    assert.ok(gzSum < 48 * 1024, `Combined initiative code gzip (${gzSum} B) must stay compact (< 48 KiB)`);
    return {checkedFiles: jsFiles.length + 1, initiativeRawKiB: +(rawSum / 1024).toFixed(1), initiativeGzipKiB: +(gzSum / 1024).toFixed(1)};
  });

  // 2. Audio assets & ASR verification proof + Audio Studio R2 -> ASSETS -> 404 resolution
  await check('INIT-02 12 MP3 clips match historical audible/ASR receipt by SHA-256 + honest R2/ASSETS/404 provenance', async () => {
    const proof = JSON.parse(await fs.readFile(PROOF_FILE, 'utf8'));
    assert.equal(proof.summary.totalClips, 12);
    assert.equal(proof.summary.allAudible, true);
    assert.equal(proof.summary.asrVerifiedCount, 12, 'The historical receipt must record ASR verification for all 12 clips');
    assert.equal(proof.summary.workerBundleAddedBytes, 0);

    for (const c of proof.clips) {
      assert.equal(c.provenanceTier, 'studio_generated');
      const st = await fs.stat(path.join(AUDIO_DIR, `${c.clipId}.mp3`));
      assert.equal(st.size, c.bytes);
      assert.equal(createHash('sha256').update(await fs.readFile(path.join(AUDIO_DIR, `${c.clipId}.mp3`))).digest('hex'), c.sha256, `${c.clipId}: current bytes must match the historical ASR receipt`);
    }

    // Mock env.ASSETS backed by local audio-assets dir
    const assetsBinding = {
      async fetch(req) {
        const u = new URL(req.url);
        const m = /^\/wisaa-audio\/([a-z0-9_-]+\.mp3)$/i.exec(u.pathname);
        if (!m) return new Response('<html>not found</html>', {status: 200, headers: {'Content-Type': 'text/html'}});
        try {
          const bytes = await fs.readFile(path.join(AUDIO_DIR, m[1]));
          return new Response(bytes, {status: 200, headers: {'Content-Type': 'audio/mpeg', 'Content-Length': String(bytes.length)}});
        } catch {
          return new Response('Not Found', {status: 404});
        }
      },
    };

    // Manifest reports studio_generated honestly (NEVER recorded_human)
    const manRes = await callApi(audioStudio, 'GET', '/api/wisaa/audio/manifest', {env: {ASSETS: assetsBinding}});
    assert.equal(manRes.status, 200);
    assert.equal(manRes.data.clips['step-listen-1'].tier, 'studio_generated');
    assert.equal(manRes.data.clips['step-listen-1'].isHuman, false);
    assert.equal(manRes.data.clips['init-rm-open'].tier, 'studio_generated');
    assert.equal(manRes.data.clips['init-wc-open'].tier, 'studio_generated');
    assert.ok(manRes.data.clips['init-rm-open'].provenanceLabelAr.includes('غير بشري'));

    // Static assets serving via /api/wisaa/audio/clip/:id.mp3
    const clipRes = await callApi(audioStudio, 'GET', '/api/wisaa/audio/clip/init-rm-open.mp3', {env: {ASSETS: assetsBinding}});
    assert.equal(clipRes.status, 200);
    assert.equal(clipRes.res.headers.get('Content-Type'), 'audio/mpeg');
    assert.equal(clipRes.res.headers.get('X-Wisaa-Audio-Source'), 'static-assets');
    const mp3Buf = new Uint8Array(await clipRes.res.arrayBuffer());
    assert.ok(mp3Buf.length > 50000);

    // R2 human override takes Priority 1 over static assets
    const r2Mock = {
      async get(key) {
        if (key === 'wisaa-audio/init-rm-open.mp3') {
          return {body: new Uint8Array([0x49, 0x44, 0x33, 0x04]), httpMetadata: {contentType: 'audio/mpeg'}};
        }
        return null;
      },
    };
    const r2Res = await callApi(audioStudio, 'GET', '/api/wisaa/audio/clip/init-rm-open.mp3', {env: {ASSETS: assetsBinding, WISAA_AUDIO_BUCKET: r2Mock}});
    assert.equal(r2Res.status, 200);
    assert.equal(r2Res.res.headers.get('X-Wisaa-Audio-Source'), 'r2');

    // Missing clip returns honest 404 (never serves HTML fallback as audio)
    const missRes = await callApi(audioStudio, 'GET', '/api/wisaa/audio/clip/nonexistent-clip.mp3', {env: {ASSETS: assetsBinding}});
    assert.equal(missRes.status, 404);
    assert.equal(missRes.data.error, 'audio_clip_not_uploaded');

    return {clipsVerified: 12, totalKiB: proof.summary.totalKiB};
  });

  // Setup real SQLite D1 with canonical Wisaa schema
  const db = createSqliteD1();
  const schemaSql = await fs.readFile(path.join(WISAA_DIR, 'wisaa-schema.sql'), 'utf8');
  for (const stmt of schemaSql.split('--> statement-breakpoint').filter(s => s.trim())) {
    db.raw.exec(stmt);
  }
  const env = {DB: db};

  const teacherA = {teacherId: 'tch_school_a', name: 'أ. نورة الدوسري', scopeId: 'school:sch_alpha', schoolId: 'sch_alpha', role: 'teacher', admin: false};
  const directorA = {teacherId: 'dir_school_a', name: 'أ. خالد السبيعي', scopeId: 'school:sch_alpha', schoolId: 'sch_alpha', role: 'director', admin: false};
  const teacherB = {teacherId: 'tch_school_b', name: 'أ. فهد القحطاني', scopeId: 'school:sch_beta', schoolId: 'sch_beta', role: 'teacher', admin: false};

  // 3. Flagship 1 (Reading Mystery): Assign -> Branch Misconception -> Interrupt -> Fresh-Profile Resume -> Transfer -> Evidence
  let rmAssignCode = '';
  await check('INIT-03 Flagship 1 Reading Mystery: key isolation, cards, misconception branch, cross-profile resume, transfer', async () => {
    // Public view NEVER leaks transfer answerKey
    const pub = await callApi(initFeature, 'GET', '/api/wisaa/initiatives/init-reading-mystery', {env});
    assert.equal(pub.status, 200);
    assert.equal(pub.data.initiative.transferTask.answerKey, undefined, 'Public payload must never leak transfer answerKey');
    assert.equal(pub.data.initiative.opening.skippable, true);

    // Teacher A creates shareable class link
    const asg = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-reading-mystery/assign', {
      env, actor: teacherA, body: {className: 'سادس أ'},
    });
    assert.equal(asg.status, 201);
    rmAssignCode = asg.data.assignment.assignCode;
    assert.ok(rmAssignCode.startsWith('INI-'));

    // Learner 1 starts run (device 1)
    const st1 = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-reading-mystery/start', {
      env, body: {assignCode: rmAssignCode, learnerName: 'ريم العتيبي', learnerRef: 'STU-6A-01'},
    });
    assert.equal(st1.status, 201);
    const cookie1 = extractCookiePair(st1.setCookie);
    const run1 = st1.data.run;
    assert.ok(run1.resumeCode.startsWith('RES-'));
    assert.equal(run1.state.cluesExamined, 0);

    // Inspect 3 evidence cards + play audio clip
    for (const cardId of ['card_log', 'card_calligrapher', 'card_borrow']) {
      const cp = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-reading-mystery/checkpoint', {
        env, cookie: cookie1, body: {runId: run1.runId, inspectedCardId: cardId, audioClipId: 'init-rm-clue', audioProvenance: 'studio_generated'},
      });
      assert.equal(cp.status, 200);
    }

    // Choose misconception branch (c_main_hall -> rm_corrective_main) then INTERRUPT mid-branch!
    const br1 = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-reading-mystery/checkpoint', {
      env, cookie: cookie1, body: {runId: run1.runId, event: 'choice', nodeId: 'rm_clue_board', choiceId: 'c_main_hall', stepSeq: 1},
    });
    assert.equal(br1.status, 200);
    assert.equal(br1.data.run.currentNodeId, 'rm_corrective_main');
    assert.equal(br1.data.run.state.cluesExamined, 3);
    assert.equal(br1.data.run.state.manuscriptStatus, 'mismatch_alert');
    assert.equal(br1.data.lastFeedback.tone, 'risk');

    // FRESH BROWSER PROFILE (ZERO cookies!) resumes strictly via Resume Code!
    const resFresh = await callApi(initFeature, 'GET', `/api/wisaa/initiatives/init-reading-mystery/resume?code=${encodeURIComponent(run1.resumeCode)}`, {env});
    assert.equal(resFresh.status, 200);
    assert.equal(resFresh.data.resumedVia, 'resume_code');
    assert.equal(resFresh.data.run.currentNodeId, 'rm_corrective_main');
    assert.equal(resFresh.data.run.state.cluesExamined, 3);
    assert.equal(resFresh.data.run.resumedFromCheckpoint, true);

    // Complete corrective branch -> verdict -> transfer -> submit fresh independent transfer task (zero cookies, via resumeCode!)
    const br2 = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-reading-mystery/checkpoint', {
      env, body: {resumeCode: run1.resumeCode, event: 'choice', nodeId: 'rm_corrective_main', choiceId: 'c_recover_upper', stepSeq: 2},
    });
    assert.equal(br2.status, 200);
    assert.equal(br2.data.run.currentNodeId, 'rm_verdict_lock');

    const br3 = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-reading-mystery/checkpoint', {
      env, body: {resumeCode: run1.resumeCode, event: 'choice', nodeId: 'rm_verdict_lock', choiceId: 'c_go_transfer', stepSeq: 3},
    });
    assert.equal(br3.status, 200);
    assert.equal(br3.data.run.phase, 'transfer');

    const tr = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-reading-mystery/transfer', {
      env, body: {resumeCode: run1.resumeCode, choiceId: 't2'},
    });
    assert.equal(tr.status, 200);
    assert.equal(tr.data.transfer.passed, true);
    assert.equal(tr.data.transfer.independent, true);
    assert.equal(tr.data.run.status, 'completed');

    // Learner 2 starts and stays mid-branch (in_progress) to test honest denominators
    const st2 = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-reading-mystery/start', {
      env, body: {assignCode: rmAssignCode, learnerName: 'سعد الحربي', learnerRef: 'STU-6A-02', openingSkipped: true},
    });
    assert.equal(st2.status, 201);

    return {assignCode: rmAssignCode, learner1ResumeCode: run1.resumeCode, transferPassed: tr.data.transfer.passed};
  });

  // 4. Flagship 2 (Water Conservation): Live Observable State Consequences + Distinct Branches + Transfer
  await check('INIT-04 Flagship 2 Water Conservation: observable tank/liters/budget/leak consequences + transfer', async () => {
    const asg = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-water-conservation/assign', {
      env, actor: teacherA, body: {className: 'سادس أ'},
    });
    assert.equal(asg.status, 201);
    const code = asg.data.assignment.assignCode;

    // Optimal branch: aerators + leak repair -> dawn drip irrigation
    const sOpt = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-water-conservation/start', {
      env, body: {assignCode: code, learnerName: 'ليان الشهري'},
    });
    const runOpt = sOpt.data.run;
    assert.equal(runOpt.state.tankLevelPct, 38);
    assert.equal(runOpt.state.pipeLeakActive, 1);
    assert.equal(runOpt.state.budgetRemainingSar, 1200);

    const step1 = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-water-conservation/checkpoint', {
      env, body: {resumeCode: runOpt.resumeCode, event: 'choice', nodeId: 'wc_intervention_1', choiceId: 'c_aerators_repair', stepSeq: 1, audioClipId: 'init-wc-step1', audioProvenance: 'studio_generated'},
    });
    assert.equal(step1.status, 200);
    assert.equal(step1.data.run.state.pipeLeakActive, 0, 'Leak must visually stop');
    assert.equal(step1.data.run.state.tankLevelPct, 72);
    assert.equal(step1.data.run.state.litersSavedDaily, 820);
    assert.equal(step1.data.run.state.budgetRemainingSar, 750);

    const step2 = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-water-conservation/checkpoint', {
      env, body: {resumeCode: runOpt.resumeCode, event: 'choice', nodeId: 'wc_heat_week', choiceId: 'c_dawn_drip', stepSeq: 2},
    });
    assert.equal(step2.status, 200);
    assert.equal(step2.data.run.state.evaporationLevel, 'low');
    assert.equal(step2.data.run.state.litersSavedDaily, 1180);

    const tr = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-water-conservation/transfer', {
      env, body: {resumeCode: runOpt.resumeCode, choiceId: 'w2'},
    });
    assert.equal(tr.status, 200);
    assert.equal(tr.data.transfer.passed, true);

    // Budget-crunch branch check (distinct consequence!)
    const sRisk = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-water-conservation/start', {
      env, body: {assignCode: code, learnerName: 'عمر الغامدي'},
    });
    const rRisk = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-water-conservation/checkpoint', {
      env, body: {resumeCode: sRisk.data.run.resumeCode, event: 'choice', nodeId: 'wc_intervention_1', choiceId: 'c_garden_overhaul', stepSeq: 1},
    });
    assert.equal(rRisk.status, 200);
    assert.equal(rRisk.data.run.currentNodeId, 'wc_branch_budget_crunch');
    assert.equal(rRisk.data.run.state.budgetRemainingSar, 100);
    assert.equal(rRisk.data.run.state.pipeLeakActive, 1, 'Leak must remain active when only garden was overhauled');

    return {optimalLitersSaved: step2.data.run.state.litersSavedDaily, budgetCrunchRemaining: rRisk.data.run.state.budgetRemainingSar};
  });

  // 5. Teacher Custom Initiative Generator -> Shared Player -> Evidence
  await check('INIT-05 Teacher Custom Initiative Generator produces valid wisaa.initiative.v1 running on shared player', async () => {
    const gen = await callApi(initFeature, 'POST', '/api/wisaa/initiatives', {
      env,
      actor: teacherA,
      body: {
        titleAr: 'مبادرة ترشيد الورق المدرسي',
        subjectAr: 'النشاط العلمي',
        gradeAr: 'الخامس الابتدائي',
        theme: 'civic',
        skillAr: 'تقليل الهدر الورقي بحلول عملية',
        openingText: 'يستهلك فصلنا مئتي ورقة أسبوعيًا دون استغلال الوجه الثاني للورق.',
        decisionPrompt: 'ما الخطوة العملية الأولى لتقليل هدر الورق؟',
        optimalChoiceLabel: 'تخصيص صندوق مسودات والطباعة على الوجهين',
        optimalExplanation: 'يخفض الاستهلاك فورًا إلى النصف.',
        altChoiceLabel: 'ملصق تذكيري واحد فقط',
        altExplanation: 'الملصق وحده لا يوفر آلية لإعادة استخدام الورق.',
        transferStem: 'في المنزل توجد أوراق مطبوعة من وجه واحد؛ ما الحل الأفضل؟',
        transferCorrectOption: 'استخدام ظهرها كمسودات للتمارين',
        transferWrongOption1: 'شراء طابعة إضافية',
        className: 'خامس ب',
      },
    });
    assert.equal(gen.status, 201);
    const customId = gen.data.initiative.id;
    const assignCode = gen.data.assignment.assignCode;
    assert.equal(gen.data.initiative.schema, 'wisaa.initiative.v1');
    assert.equal(gen.data.initiative.transferTask.answerKey, undefined);

    const s = await callApi(initFeature, 'POST', `/api/wisaa/initiatives/${customId}/start`, {
      env, body: {assignCode, learnerName: 'يزيد المطيري'},
    });
    assert.equal(s.status, 201);
    const c1 = await callApi(initFeature, 'POST', `/api/wisaa/initiatives/${customId}/checkpoint`, {
      env, body: {resumeCode: s.data.run.resumeCode, event: 'choice', nodeId: 'step_decision', choiceId: 'c_optimal', stepSeq: 1},
    });
    assert.equal(c1.status, 200);
    assert.equal(c1.data.run.state.impactScore, 90);
    const tr = await callApi(initFeature, 'POST', `/api/wisaa/initiatives/${customId}/transfer`, {
      env, body: {resumeCode: s.data.run.resumeCode, choiceId: 'opt_a'},
    });
    assert.equal(tr.status, 200);
    assert.equal(tr.data.transfer.passed, true);
    const evCustom = await callApi(initFeature, 'GET', `/api/wisaa/initiatives/${customId}/evidence`, {env, actor: teacherA});
    assert.equal(evCustom.status, 200);
    assert.equal(evCustom.data.counts.completedCount, 1, 'Custom initiative evidence prefix query (substr) must match exactly');
    return {customId, assignCode, customEvidenceCompleted: evCustom.data.counts.completedCount};
  });

  // 6. Teacher Evidence Aggregation, Cross-School Isolation & Exam-Free Teacher Initiative Report + Approval + DOCX
  await check('INIT-06 Exam-free Teacher Initiative Report (locked computed metrics, honest denominators, school isolation, DOCX)', async () => {
    // School B cannot see School A evidence
    const evB = await callApi(initFeature, 'GET', '/api/wisaa/initiatives/init-reading-mystery/evidence', {env, actor: teacherB});
    assert.equal(evB.status, 200);
    assert.equal(evB.data.counts.startedCount, 0, 'Cross-school evidence isolation must hold strictly');
    const repB = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-reading-mystery/generate-report', {env, actor: teacherB, body: {}});
    assert.equal(repB.status, 422, 'School B must not fabricate a report without evidence');

    // School A sees exact counts: 1 completed (100% transfer), 1 in_progress (NOT counted as 0!)
    const evA = await callApi(initFeature, 'GET', '/api/wisaa/initiatives/init-reading-mystery/evidence', {env, actor: teacherA});
    assert.equal(evA.status, 200);
    assert.equal(evA.data.examRequired, false);
    assert.equal(evA.data.counts.startedCount, 2);
    assert.equal(evA.data.counts.completedCount, 1);
    assert.equal(evA.data.counts.inProgressCount, 1);
    assert.equal(evA.data.counts.resumedCount, 1);
    assert.equal(evA.data.counts.audioEngagedCount, 1);
    assert.equal(evA.data.counts.transferMasteryPct, 100);

    // Generate exam-free teacher initiative report in wisaa_reports + wisaa_evidence
    const genRep = await callApi(initFeature, 'POST', '/api/wisaa/initiatives/init-reading-mystery/generate-report', {
      env, actor: teacherA, body: {schoolName: 'مدرسة الأفق الابتدائية'},
    });
    assert.equal(genRep.status, 201);
    const rep = genRep.data.report;
    assert.equal(rep.family, 'programs_initiatives');
    assert.ok(rep.sections.some(s => s.computed === true && s.sourceRef === 'initiative:init-reading-mystery'));
    assert.equal(genRep.data.evidence.length, 2, 'Execution + impact evidence auto-linked');

    // Attempt to tamper with locked computed section -> MUST fail with 422 computed_section_locked!
    let tamperedErr = null;
    try {
      await reports.editReport(db, teacherA, rep.id, {
        expectedVersion: rep.version,
        section: {id: 'initiative_metrics', body: 'أرقام معدلة يدويًا 999'},
      }, 1764892900000);
    } catch (e) {
      tamperedErr = e;
    }
    assert.equal(tamperedErr?.status, 422);
    assert.equal(tamperedErr?.code, 'computed_section_locked');

    // Submit & Director Approve -> Immutable Snapshot -> Valid Arabic DOCX Export!
    const submitted = await reports.transitionReport(db, teacherA, rep.id, {action: 'submit'}, 1764892950000);
    assert.equal(submitted.approvalStatus, 'in_review');
    const approved = await reports.transitionReport(db, directorA, rep.id, {action: 'approve', expectedVersion: submitted.version}, 1764893000000);
    assert.equal(approved.approvalStatus, 'approved_internal');

    const {report: rFull, snapshot} = await reports.getSnapshot(db, directorA, rep.id, approved.approvedVersion);
    const model = reports.exportModel(rFull, snapshot, await reports.listEvidence(db, directorA, rep.id));
    const docxBytes = await buildArabicDocx(model);
    assert.ok(docxBytes instanceof Uint8Array && docxBytes.length > 3000, 'Approved initiative report must export valid DOCX');
    assert.equal(docxBytes[0], 0x50); // 'P'
    assert.equal(docxBytes[1], 0x4b); // 'K' (valid ZIP/DOCX)

    return {reportId: rep.id, docxBytes: docxBytes.length, evidenceLinked: genRep.data.evidence.length, mime: DOCX_MIME};
  });

  // 7. SSR Pages Render Cleanly with Zero Unescaped HTML / Zero Inline Scripts
  await check('INIT-07 SSR Hub & Player pages render cleanly under strict CSP (zero inline script / on*=)', async () => {
    const hubHtml = await initFeature.renderPage('/wisaa/initiatives', new URL(`${ORIGIN}/wisaa/initiatives`), {env, helpers: makeHelpers({actor: teacherA, db})});
    assert.ok(typeof hubHtml === 'string' && hubHtml.includes('لغز المخطوطة الضائعة') && hubHtml.includes('مهمة ترشيد المياه في مدرستنا'));
    assert.equal(/<script(?![^>]*\bsrc=)/i.test(hubHtml), false, 'Hub HTML must contain zero inline scripts');
    assert.equal(/\son[a-z]+\s*=/i.test(hubHtml), false, 'Hub HTML must contain zero inline on*= handlers');

    const p1Html = await initFeature.renderPage('/wisaa/initiative/init-reading-mystery', new URL(`${ORIGIN}/wisaa/initiative/init-reading-mystery?assign=${rmAssignCode}`), {env, helpers: makeHelpers({db})});
    assert.ok(typeof p1Html === 'string' && p1Html.includes('wi-theme--manuscript') && p1Html.includes(rmAssignCode));
    assert.equal(/<script(?![^>]*\bsrc=)/i.test(p1Html), false);

    const p2Html = await initFeature.renderPage('/wisaa/initiative/init-water-conservation', new URL(`${ORIGIN}/wisaa/initiative/init-water-conservation`), {env, helpers: makeHelpers({db})});
    assert.ok(typeof p2Html === 'string' && p2Html.includes('wi-theme--water'));
    assert.equal(/<script(?![^>]*\bsrc=)/i.test(p2Html), false);

    return {hubLen: hubHtml.length, p1Len: p1Html.length, p2Len: p2Html.length};
  });

  console.log('\n' + JSON.stringify({
    suite: 'check-wisaa-initiatives-audio',
    passed: results.length,
    total: results.length,
    results,
  }, null, 2));
}

main().catch(err => {
  console.error('[FAIL]', err);
  process.exit(1);
});
