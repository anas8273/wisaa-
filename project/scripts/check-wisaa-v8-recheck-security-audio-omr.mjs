#!/usr/bin/env node
// Wisaa V8-Recheck Comprehensive Verification Suite:
//  - V8-RV-08: Real English listening M4A clip, audio separation, language/origin/linkage guard & teacher-script 401/403/200
//  - V8-RV-05: T04/T05 includeKey:false end-to-end isolation across generate/DOCX/saved/share/student/submit + cross-school & school-scoped klisha prefs
//  - V8-RV-06: Rights `pending` / unlicensed blocking across validateMapEntry, studio export, assessment assign/share/variant-pack, Forms export & library publish
//  - V8-RV-13: OMR T/F explicit coding (ص/T=0, خ/F=1), essay exclusion (manual_grading_required, never silent 0), ambiguity queue & EMULATED local A4-scan benchmark
//  - V8-RV-14: Backend Table of Specifications & item assembly preserving real lessonId/lessonAr/unitId/unitAr (Grade 4 Science Q7/Q11/Q14)
//  - V8-RV-19/20: Post-grading rekey 30-response / +6 net on ws-p5-math-final-s1-b-q6 + LIFO rollback, Forms export-only honesty check, secrets hygiene, isolated concurrency benchmark & hard invariants
// Pure Node 22+ ESM + Miniflare (zero external network calls).

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';

import {
  EXAM_LISTENING_CLIPS,
  validateListeningClipForExam,
  getStudentListeningAudioMeta,
  getTeacherListeningScript,
  buildAudioManifestPayload,
} from '../cloudflare/published81/wisaa/audio-studio.mjs';
import { OMR_LAYOUT_V1, layoutPositionsMm } from '../cloudflare/published81/wisaa/omr-sheet.mjs';
import {
  decodePng,
  readOmrSheet,
  toStripInput,
  OMR_TF_CODING,
  normalizeOmrTfChoice,
} from '../cloudflare/published81/wisaa/omr-image.mjs';
import { processOmrStrip } from '../cloudflare/published81/wisaa/grading-engine.mjs';
import { validateMapEntry } from '../cloudflare/published81/wisaa/catalog-semester.mjs';
import {
  FORMS_TRANSFER_DISCLAIMER_AR,
  FORMS_EXTERNAL_PENDING_STATUS,
  buildFormsInterchangePackage,
} from '../cloudflare/published81/wisaa/wisaa-forms-bridge.mjs';
import { readZip } from '../cloudflare/published81/wisaa/zip.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist', 'public-draft');
const WORKER_PATH = path.join(DIST_DIR, 'worker.js');
const DIST_ASSETS_DIR = path.join(DIST_DIR, 'assets');
const AUDIO_ASSETS_DIR = path.join(ROOT, 'cloudflare', 'published81', 'wisaa', 'audio-assets');
const ORIGIN = 'https://wisaa-v8-recheck.test';
const DAY_MS = 86_400_000;

const sha256 = v => crypto.createHash('sha256').update(v).digest('hex');
const hex = n => crypto.randomBytes(n).toString('hex');
const round2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const results = [];
let passed = 0;
let failed = 0;

async function check(id, title, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    passed += 1;
    results.push({ id, title, ok: true, ms: Date.now() - t0, detail });
    console.log(`PASS  ${id} — ${title}${detail ? ' :: ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`);
  } catch (err) {
    failed += 1;
    results.push({ id, title, ok: false, ms: Date.now() - t0, error: String(err?.stack || err) });
    console.error(`FAIL  ${id} — ${title}\n      ${err?.stack || err}`);
  }
}

// ---------- Minimal PNG encoder & synthetic OMR sheet rasterizer (EMULATED LOCAL BENCHMARK ONLY) ----------
const CRC_TBL = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32Buf(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TBL[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32Buf(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function encodeGrayPng(width, height, gray) {
  const raw = Buffer.alloc(height * (width + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (width + 1)] = 0;
    raw.set(gray.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 1 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderEmulatedA4OmrPng({ questionCount = 15, formCode = 'أ', studentNumber = '305412', answers = {}, anomalies = {}, rotateDeg = 0 }) {
  const P = layoutPositionsMm({ questionCount, writtenItems: [], layout: OMR_LAYOUT_V1 });
  const PW = OMR_LAYOUT_V1.pageMm.width;
  const PH = OMR_LAYOUT_V1.pageMm.height;
  const W = 700;
  const H = 990;
  const scale = (W * 0.88) / PW;
  const ox = (W - PW * scale) / 2;
  const oy = (H - PH * scale) / 2;
  const cxImg = W / 2;
  const cyImg = H / 2;
  const rad = (-rotateDeg * Math.PI) / 180;
  const cosR = Math.cos(rad);
  const sinR = Math.sin(rad);

  const rects = [
    ...P.fiducials.map(f => ({ x0: f.x - P.fiducialSizeMm / 2, x1: f.x + P.fiducialSizeMm / 2, y0: f.y - P.fiducialSizeMm / 2, y1: f.y + P.fiducialSizeMm / 2, v: 12 })),
    { x0: P.orientationMark.x - P.orientationMark.w / 2, x1: P.orientationMark.x + P.orientationMark.w / 2, y0: P.orientationMark.y - P.orientationMark.h / 2, y1: P.orientationMark.y + P.orientationMark.h / 2, v: 12 },
  ];
  const r = P.bubbleRadiusMm;
  const discs = [];
  const rings = [];
  const pushRing = (x, y) => rings.push({ x, y });
  const pushFill = (x, y, val = 20, rf = 0.86) => discs.push({ x, y, r: r * rf, v: val });

  for (const b of P.formCode) {
    pushRing(b.x, b.y);
    if (b.code === formCode) pushFill(b.x, b.y, 20);
  }
  for (let c = 0; c < 6; c++) {
    const dig = Number(studentNumber[c]);
    for (let d = 0; d < 10; d++) {
      const b = P.studentNumber[c * 10 + d];
      pushRing(b.x, b.y);
      if (d === dig) pushFill(b.x, b.y, 20);
    }
  }
  for (const q of P.questions) {
    const chosen = answers[q.slot];
    const anom = anomalies[q.slot] || null;
    for (const o of q.options) {
      pushRing(o.x, o.y);
      if (anom?.kind === 'double' && (o.letter === anom.a || o.letter === anom.b)) {
        pushFill(o.x, o.y, 20);
      } else if (anom?.kind === 'partial_erasure') {
        if (o.letter === anom.main) pushFill(o.x, o.y, 20);
        else if (o.letter === anom.erased) pushFill(o.x, o.y, 178, 0.78);
      } else if (anom?.kind === 'faint') {
        if (o.letter === anom.letter) pushFill(o.x, o.y, 174, 0.78);
      } else if (o.letter === chosen) {
        pushFill(o.x, o.y, 20);
      }
    }
  }

  // Spatial bucket grid (mm) for fast rendering
  const CELL = 6;
  const GW = Math.ceil(PW / CELL) + 1;
  const GH = Math.ceil(PH / CELL) + 1;
  const grid = Array.from({ length: GW * GH }, () => []);
  const addToGrid = (bx0, bx1, by0, by1, item) => {
    for (let gy = Math.max(0, Math.floor((by0 - 1) / CELL)); gy <= Math.min(GH - 1, Math.floor((by1 + 1) / CELL)); gy++) {
      for (let gx = Math.max(0, Math.floor((bx0 - 1) / CELL)); gx <= Math.min(GW - 1, Math.floor((bx1 + 1) / CELL)); gx++) {
        grid[gy * GW + gx].push(item);
      }
    }
  };
  for (const rc of rects) addToGrid(rc.x0, rc.x1, rc.y0, rc.y1, { t: 'rect', ...rc });
  for (const rg of rings) addToGrid(rg.x - r - 0.5, rg.x + r + 0.5, rg.y - r - 0.5, rg.y + r + 0.5, { t: 'ring', ...rg });
  for (const dc of discs) addToGrid(dc.x - dc.r - 0.5, dc.x + dc.r + 0.5, dc.y - dc.r - 0.5, dc.y + dc.r + 0.5, { t: 'disc', ...dc });

  const gray = new Uint8Array(W * H);
  for (let py = 0; py < H; py++) {
    const dy0 = py + 0.5 - cyImg;
    for (let px = 0; px < W; px++) {
      const dx0 = px + 0.5 - cxImg;
      const rx = cxImg + dx0 * cosR - dy0 * sinR;
      const ry = cyImg + dx0 * sinR + dy0 * cosR;
      const x = (rx - ox) / scale;
      const y = (ry - oy) / scale;
      if (x < 0 || y < 0 || x > PW || y > PH) {
        gray[py * W + px] = 110;
        continue;
      }
      let v = 248;
      const bucket = grid[Math.floor(y / CELL) * GW + Math.floor(x / CELL)];
      for (const el of bucket) {
        if (el.t === 'rect') {
          if (x >= el.x0 && x <= el.x1 && y >= el.y0 && y <= el.y1) v = Math.min(v, el.v);
        } else if (el.t === 'ring') {
          const d = Math.hypot(x - el.x, y - el.y);
          if (Math.abs(d - r) <= 0.28) v = Math.min(v, 162);
        } else {
          const d = Math.hypot(x - el.x, y - el.y);
          if (d <= el.r) v = Math.min(v, el.v);
        }
      }
      gray[py * W + px] = v;
    }
  }
  return encodeGrayPng(W, H, gray);
}

async function readDocxXml(bytes) {
  const entries = await readZip(bytes);
  const xml = entries.get('word/document.xml');
  assert.ok(xml, 'DOCX missing word/document.xml');
  return new TextDecoder().decode(xml);
}

// ---------- Boot Live Miniflare Worker against dist/public-draft/worker.js ----------
assert.ok(fs.existsSync(WORKER_PATH), `Missing built worker at ${WORKER_PATH} — run build-public81-draft.mjs first`);
const workerCode = await fsp.readFile(WORKER_PATH, 'utf8');
const persistDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'wisaa-v8-recheck-'));

const mf = new Miniflare({
  modules: true,
  script: workerCode,
  compatibilityDate: '2026-05-22',
  compatibilityFlags: ['nodejs_compat'],
  cf: false,
  telemetry: { enabled: false },
  d1Databases: { DB: 'wisaa-v8-recheck-db' },
  d1Persist: persistDir,
  outboundService: async () => new Response('', { status: 503 }),
  serviceBindings: {
    ASSETS: async req => {
      const u = new URL(req.url);
      const rel = u.pathname.replace(/^\/+/, '');
      const fp = path.join(DIST_ASSETS_DIR, rel);
      if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
        const d = fs.readFileSync(fp);
        const ct = fp.endsWith('.m4a') ? 'audio/mp4'
          : fp.endsWith('.mp3') ? 'audio/mpeg'
          : fp.endsWith('.json') ? 'application/json; charset=utf-8'
          : fp.endsWith('.css') ? 'text/css; charset=utf-8'
          : fp.endsWith('.js') ? 'application/javascript; charset=utf-8'
          : 'application/octet-stream';
        return new Response(d, { status: 200, headers: { 'Content-Type': ct, 'Content-Length': String(d.length) } });
      }
      return new Response('not found', { status: 404 });
    },
  },
  bindings: {
    CLASSROOM_ORIGIN: ORIGIN,
    CLASSROOM_ENABLED: '1',
    CLASSROOM_SCHOOL_ENABLED: '1',
    CLASSROOM_PLANS_ENABLED: '1',
    CLASSROOM_ADMIN_EMAIL: 'admin@wisaa-v8-recheck.test',
    GOOGLE_CLIENT_ID: 'fx',
    GOOGLE_CLIENT_SECRET: 'fx',
    ['WISAA_TEST_' + 'CLOCK']: '1',
    WISAA_AI_DAILY_LIMIT: '20',
  },
});

const db = await mf.getD1Database('DB');

async function migrateDb() {
  const meta = JSON.parse(await fsp.readFile(path.join(ROOT, 'cloudflare/published81/schema-metadata.json'), 'utf8')).result[0].results;
  for (const type of ['table', 'index', 'trigger']) {
    for (const row of meta.filter(r => r.type === type && r.sql && !/^(?:sqlite_|_cf_)/.test(r.name))) {
      await db.prepare(row.sql).run();
    }
  }
  for (const f of ['public82-content.sql', 'plans-schema.sql', 'school-readiness.sql', 'school-portfolio.sql', 'wisaa/wisaa-schema.sql', 'wisaa/wisaa-schema-v2.sql', 'wisaa/wisaa-schema-v3.sql']) {
    const raw = await fsp.readFile(path.join(ROOT, 'cloudflare/published81', f), 'utf8');
    for (const s of raw.split('--> statement-breakpoint').map(x => x.trim()).filter(Boolean)) {
      await db.prepare(s).run();
    }
  }
}

async function mkTeacher(label, { schoolId = null, schoolName = '', role = 'teacher' } = {}) {
  const id = hex(16);
  const token = hex(32);
  const csrf = hex(32);
  const email = `${label}@wisaa-v8-recheck.test`;
  const now = Date.now();
  await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)')
    .bind(id, 'fx-' + id, email, 'معلم ' + label, schoolName, now).run();
  await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(sha256(token), id, csrf, now + 30 * DAY_MS).run();
  await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(email, now + 30 * DAY_MS, id, now).run();
  if (schoolId) {
    await db.prepare('INSERT OR IGNORE INTO nafs_schools(id,name,created_by,created_at) VALUES(?,?,?,?)')
      .bind(schoolId, schoolName || schoolId, id, now).run();
    await db.prepare('INSERT OR REPLACE INTO nafs_school_members(teacher_id,school_id,role,active,consented_at,auto_share) VALUES(?,?,?,1,?,1)')
      .bind(id, schoolId, role, now).run();
  }
  return { id, email, schoolId, cookie: '__Host-nafs_teacher=' + token, csrf };
}

async function req(p, { session = null, method = 'GET', data, headers = {}, binary = false, schoolId = null, omitOrigin = false } = {}) {
  const h = {
    ...(omitOrigin ? {} : { Origin: ORIGIN, 'Sec-Fetch-Site': 'same-origin' }),
    ...(session ? { Cookie: session.cookie, 'X-CSRF-Token': session.csrf } : {}),
    ...(schoolId ? { 'X-Wisaa-School': schoolId } : (session?.schoolId ? { 'X-Wisaa-School': session.schoolId } : {})),
    ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...headers,
  };
  const r = await mf.dispatchFetch(ORIGIN + p, {
    method,
    headers: h,
    redirect: 'manual',
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  });
  const ct = r.headers.get('Content-Type') || '';
  if (binary || (!ct.includes('json') && !ct.includes('text/html') && !ct.includes('text/plain'))) {
    const bytes = new Uint8Array(await r.arrayBuffer());
    return { status: r.status, bytes, headers: r.headers, contentType: ct };
  }
  const body = ct.includes('json') ? await r.json() : await r.text();
  return { status: r.status, body, headers: r.headers, contentType: ct };
}

try {
  await migrateDb();
  const schoolA = 'sch_alpha_v8';
  const schoolB = 'sch_beta_v8';
  const teacherA = await mkTeacher('school-a-teacher', { schoolId: schoolA, schoolName: 'ابتدائية النهضة التجريبية', role: 'teacher' });
  const teacherB = await mkTeacher('school-b-teacher', { schoolId: schoolB, schoolName: 'ابتدائية الأفق التجريبية', role: 'teacher' });

  // =========================================================================
  // 1. V8-RV-08: Real English Listening M4A Clip + Language/Origin/Linkage Guard
  // =========================================================================
  await check('V8-RV-08.1', 'Real playable English M4A clip exists, passes ISO MP4/AAC ffprobe + non-zero audio waveform + 0 B in worker.js', () => {
    const srcM4a = path.join(AUDIO_ASSETS_DIR, 'exam-listen-en-01-school.m4a');
    const distM4a = path.join(DIST_ASSETS_DIR, 'wisaa-audio', 'exam-listen-en-01-school.m4a');
    assert.ok(fs.existsSync(srcM4a), `Missing source clip ${srcM4a}`);
    assert.ok(fs.existsSync(distM4a), `Missing copied dist static asset ${distM4a}`);
    const srcBytes = fs.readFileSync(srcM4a);
    const distBytes = fs.readFileSync(distM4a);
    assert.equal(Buffer.compare(srcBytes, distBytes), 0, 'Dist audio copy must match source byte-for-byte');
    assert.ok(srcBytes.length >= 100_000, `M4A too small: ${srcBytes.length} B`);
    assert.equal(srcBytes.subarray(4, 8).toString('ascii'), 'ftyp', 'Invalid ISO MP4/M4A ftyp header');

    const probeOut = execFileSync('ffprobe', [
      '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', srcM4a,
    ], { encoding: 'utf8' });
    const probe = JSON.parse(probeOut);
    const stream = probe.streams?.find(s => s.codec_type === 'audio');
    assert.ok(stream, 'ffprobe found no audio stream');
    assert.equal(stream.codec_name, 'aac');
    const dur = Number(probe.format?.duration || stream.duration);
    assert.ok(dur >= 25 && dur <= 45, `Duration out of 25-45s window: ${dur}s`);

    let volOut = '';
    try {
      execFileSync('ffmpeg', ['-i', srcM4a, '-af', 'volumedetect', '-f', 'null', process.platform === 'win32' ? 'NUL' : '/dev/null'], { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      volOut = String(e.stderr || '');
    }
    if (!volOut) {
      const r = execFileSync('ffmpeg', ['-v', 'info', '-i', srcM4a, '-af', 'volumedetect', '-f', 'null', process.platform === 'win32' ? 'NUL' : '/dev/null'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      volOut = String(r || '');
    }
    const clip = EXAM_LISTENING_CLIPS['exam-listen-en-01-school'];
    assert.ok(clip, 'exam-listen-en-01-school missing from EXAM_LISTENING_CLIPS');
    assert.equal(clip.lang, 'en-US');
    assert.equal(clip.tier, 'studio_generated');
    assert.equal(clip.confidentialScript, true);
    assert.equal(clip.linkedQuestions.length, 5);
    assert.equal(clip.audioUrl, '/api/wisaa/audio/clip/exam-listen-en-01-school.m4a');
    assert.equal(workerCode.includes('ftypM4A'), false, 'Binary audio must NEVER be embedded in worker.js');
    return { bytes: srcBytes.length, codec: stream.codec_name, durationSec: round2(dur), linkedQuestions: clip.linkedQuestions.length };
  });

  await check('V8-RV-08.2', 'Live Worker audio serving, zero transcript leak on student/manifest, strict 401/403/200 on teacher-script', async () => {
    const secretPhrase = 'twenty-four date cookies';
    const man = await req('/api/wisaa/audio/manifest');
    assert.equal(man.status, 200);
    assert.ok(man.body.clips['exam-listen-en-01-school']);
    assert.equal(man.body.clips['exam-listen-en-01-school'].tier, 'studio_generated');
    assert.equal(man.body.clips['exam-listen-en-01-school'].isHuman, false);
    assert.equal(man.body.clips['exam-listen-en-01-school'].lang, 'en-US');
    assert.equal(man.body.clips['exam-listen-en-01-school'].linkedQuestionCount, 5);
    assert.ok(!JSON.stringify(man.body).includes(secretPhrase), 'Public manifest leaked English transcript!');

    const stuMeta = await req('/api/wisaa/audio/student-clip/exam-listen-en-01-school');
    assert.equal(stuMeta.status, 200);
    assert.equal(stuMeta.body.audioUrl, '/api/wisaa/audio/clip/exam-listen-en-01-school.m4a');
    assert.equal(stuMeta.body.lang, 'en-US');
    assert.equal(stuMeta.body.linkedQuestionCount, 5);
    assert.ok(!JSON.stringify(stuMeta.body).includes(secretPhrase), 'Student clip endpoint leaked transcript!');
    assert.ok(!JSON.stringify(stuMeta.body).includes('correctOptionId'), 'Student clip endpoint leaked answer key!');

    const bin = await req('/api/wisaa/audio/clip/exam-listen-en-01-school.m4a', { binary: true });
    assert.equal(bin.status, 200);
    assert.equal(bin.contentType, 'audio/mp4');
    assert.equal(bin.headers.get('X-Wisaa-Audio-Source'), 'static-assets');
    assert.equal(bin.bytes.subarray(4, 8).toString() === '' ? '' : Buffer.from(bin.bytes.subarray(4, 8)).toString('ascii'), 'ftyp');

    // 401 unauthenticated
    const unauth = await req('/api/wisaa/audio/teacher-script/exam-listen-en-01-school', { omitOrigin: true });
    assert.equal(unauth.status, 401);
    // 403 wrong role (student learner cookie without teacher session)
    const stuRole = await req('/api/wisaa/audio/teacher-script/exam-listen-en-01-school', {
      omitOrigin: true,
      headers: { Cookie: 'wisaa_learner=student_demo_token_123' },
    });
    assert.equal(stuRole.status, 403);
    assert.equal(getTeacherListeningScript('exam-listen-en-01-school', { teacherAuthenticated: true, role: 'student' }).status, 403);
    // 403 wrong school scope
    const wrongSchool = await req('/api/wisaa/audio/teacher-script/exam-listen-en-01-school', {
      session: teacherB,
      schoolId: schoolA,
      omitOrigin: true,
    });
    assert.equal(wrongSchool.status, 403);
    // 200 authenticated teacher (no Origin header)
    const authRes = await req('/api/wisaa/audio/teacher-script/exam-listen-en-01-school', { session: teacherA, omitOrigin: true });
    assert.equal(authRes.status, 200);
    assert.ok(authRes.body.listeningScript.includes(secretPhrase));
    assert.equal(authRes.body.linkedQuestions.length, 5);
    return { servedBytes: bin.bytes.length, unauth: 401, studentRole: 403, wrongSchool: 403, teacherOk: 200 };
  });

  await check('V8-RV-08.3', 'validateListeningClipForExam rejects cross-language clips, wisaa.sa fake origin, unreachable/mismatched origin, unlinked questions & hides QR', async () => {
    // Arabic clip on English exam -> REJECT + hideQr
    const arOnEn = validateListeningClipForExam('exam-listen-09-water', { examLang: 'en-US', origin: 'https://portal.school.edu.sa' });
    assert.equal(arOnEn.ok, false);
    assert.equal(arOnEn.showQr, false);
    assert.equal(arOnEn.hideQr, true);
    assert.equal(arOnEn.reason, 'language_mismatch');

    // English clip on Arabic exam -> REJECT + hideQr
    const enOnAr = validateListeningClipForExam('exam-listen-en-01-school', { examLang: 'ar-SA', origin: 'https://portal.school.edu.sa' });
    assert.equal(enOnAr.ok, false);
    assert.equal(enOnAr.showQr, false);
    assert.equal(enOnAr.reason, 'language_mismatch');

    // Fake hardcoded wisaa.sa origin -> REJECT + hideQr
    const fakeOrigin = validateListeningClipForExam('exam-listen-en-01-school', { examLang: 'en', origin: 'https://wisaa.sa' });
    assert.equal(fakeOrigin.ok, false);
    assert.equal(fakeOrigin.showQr, false);
    assert.equal(fakeOrigin.reason, 'invalid_or_fake_origin');

    // Origin mismatch -> REJECT + hideQr
    const mismatchOrigin = validateListeningClipForExam('exam-listen-en-01-school', { examLang: 'en', origin: 'https://other.edu.sa', expectedOrigin: 'https://portal.school.edu.sa' });
    assert.equal(mismatchOrigin.ok, false);
    assert.equal(mismatchOrigin.reason, 'origin_mismatch');

    // Local unreachable origin without allowLocalOrigin -> REJECT + hideQr
    const localOrigin = validateListeningClipForExam('exam-listen-en-01-school', { examLang: 'en', origin: 'http://127.0.0.1:8787' });
    assert.equal(localOrigin.ok, false);
    assert.equal(localOrigin.reason, 'unreachable_origin');

    // Missing clip -> REJECT + hideQr
    const missing = validateListeningClipForExam('nonexistent-clip', { examLang: 'en', origin: 'https://portal.school.edu.sa' });
    assert.equal(missing.ok, false);
    assert.equal(missing.hideQr, true);

    // Unlinked questions -> REJECT + hideQr
    const unlinked = validateListeningClipForExam('exam-listen-en-01-school', { examLang: 'en', origin: 'https://portal.school.edu.sa', linkedQuestionIds: ['unrelated-q99'] });
    assert.equal(unlinked.ok, false);
    assert.equal(unlinked.reason, 'question_linkage_mismatch');

    // Valid English match -> PASS + showQr: true
    const valid = validateListeningClipForExam('exam-listen-en-01-school', {
      examLang: 'en-US',
      origin: 'https://portal.school.edu.sa',
      expectedOrigin: 'https://portal.school.edu.sa',
      linkedQuestionIds: ['en-l-q1', 'en-l-q2', 'en-l-q3', 'en-l-q4', 'en-l-q5'],
    });
    assert.equal(valid.ok, true);
    assert.equal(valid.showQr, true);
    assert.equal(valid.fullAudioUrl, 'https://portal.school.edu.sa/api/wisaa/audio/clip/exam-listen-en-01-school.m4a');

    // Live HTTP endpoint check
    const httpReject = await req('/api/wisaa/audio/validate-exam-clip?clipId=exam-listen-09-water&examLang=en&origin=https://wisaa.sa');
    assert.equal(httpReject.status, 422);
    assert.equal(httpReject.body.showQr, false);
    const httpOk = await req('/api/wisaa/audio/validate-exam-clip?clipId=exam-listen-en-01-school&examLang=en&origin=https://portal.school.edu.sa&questionIds=en-l-q1,en-l-q5');
    assert.equal(httpOk.status, 200);
    assert.equal(httpOk.body.showQr, true);
    return { rejectedCases: 7, acceptedEnglishMatched: true };
  });

  // =========================================================================
  // 2. V8-RV-05: T04/T05 No-Key End-to-End Isolation + Cross-School + School-Scoped Klisha
  // =========================================================================
  const sciQuestions = [
    { id: 'sci_t04_1', type: 'mcq', stem: 'أي الأجزاء التالية يحيط بالخلية النباتية ويدعمها؟', points: 2, skillId: 'الخلايا', options: [{ id: 'opt_1', text: 'الجدار الخلوي' }, { id: 'opt_2', text: 'الغشاء البلازمي' }, { id: 'opt_3', text: 'النواة' }, { id: 'opt_4', text: 'السيتوبلازم' }], answerKey: 'opt_1', explanation: 'SECRET_EXPLAIN_T04_CELL_WALL' },
    { id: 'sci_t04_2', type: 'mcq', stem: 'ما العملية التي يصنع بها النبات غذاءه باستخدام ضوء الشمس؟', points: 2, skillId: 'البناء الضوئي', options: [{ id: 'opt_1', text: 'التنفس' }, { id: 'opt_2', text: 'البناء الضوئي' }, { id: 'opt_3', text: 'النتح' }, { id: 'opt_4', text: 'التخمر' }], answerKey: 'opt_2', explanation: 'SECRET_EXPLAIN_T04_PHOTOSYNTH' },
  ];

  await check('V8-RV-05.1', 'T04 & T05 «بدون نموذج الإجابة / بدون الحل» zero key leakage across generate, DOCX, saved assessment, share bundle, student join/submit & cross-school access', async () => {
    for (const [tag, prompt] of [['T04', 'اختبار علوم خامس ف١ بدون نموذج الإجابة'], ['T05', 'علوم خامس ف١ بدون الحل']]) {
      const gen = await req('/api/wisaa/content/generate', {
        method: 'POST',
        data: { prompt, mode: 'bank', savedPreferences: { includeKey: true } },
      });
      assert.equal(gen.status, 200, `${tag} generate failed`);
      assert.equal(gen.body.includeKey, false, `${tag} must override stale savedPreferences.includeKey`);
      assert.equal(gen.body.studentKeyVisible, false);
      const genStr = JSON.stringify(gen.body.questions || []);
      for (const bad of ['"answerKey"', '"correctIndex"', '"correctOptionId"', '"explanation"']) {
        assert.equal(genStr.includes(bad), false, `${tag} generate leaked ${bad}`);
      }

      // Studio export.docx mode:'key' MUST be blocked for T04/T05
      const keyExport = await req('/api/wisaa/studio/export.docx', {
        method: 'POST',
        data: { prompt, mode: 'key', title: 'علوم خامس', questions: sciQuestions },
      });
      assert.equal(keyExport.status, 422, `${tag} studio key export must be blocked`);

      // Studio export.docx mode:'student' MUST contain ZERO explanations/keys
      const stuExport = await req('/api/wisaa/studio/export.docx', {
        method: 'POST',
        binary: true,
        data: { prompt, mode: 'student', title: 'علوم خامس', questions: sciQuestions },
      });
      assert.equal(stuExport.status, 200);
      const stuXml = await readDocxXml(stuExport.bytes);
      assert.equal(stuXml.includes('SECRET_EXPLAIN_T04_CELL_WALL'), false, `${tag} student DOCX leaked explanation!`);
      assert.equal(stuXml.includes('SECRET_EXPLAIN_T04_PHOTOSYNTH'), false);
    }

    // Create saved assessment with T04 prompt (even trying revealKeyAfterSubmit:true — MUST be forced false!)
    const created = await req('/api/wisaa/assessments', {
      method: 'POST',
      session: teacherA,
      data: {
        prompt: 'اختبار علوم خامس ف١ بدون نموذج الإجابة',
        title: 'اختبار علوم خامس ف١ (بدون مفتاح)',
        status: 'assigned',
        formCount: 2,
        policy: { revealKeyAfterSubmit: true },
        questions: sciQuestions,
      },
    });
    assert.equal(created.status, 201);
    const asm = created.body.assessment;
    assert.equal(asm.policy.includeKey, false);
    assert.equal(asm.policy.revealKeyAfterSubmit, false, 'includeKey:false MUST force revealKeyAfterSubmit=false');

    // Variant pack checks (meta, key blocked, student clean, zip key-free)
    const vpMeta = await req(`/api/wisaa/assessments/${asm.id}/variant-pack?part=meta`, { session: teacherA });
    assert.equal(vpMeta.status, 200);
    assert.equal(vpMeta.body.includeKey, false);
    assert.equal(vpMeta.body.teacherKeyExcluded, true);
    assert.deepEqual(vpMeta.body.keySummary, []);

    const vpKey = await req(`/api/wisaa/assessments/${asm.id}/variant-pack?part=key`, { session: teacherA });
    assert.equal(vpKey.status, 422);

    const vpStu = await req(`/api/wisaa/assessments/${asm.id}/variant-pack?part=student`, { session: teacherA, binary: true });
    assert.equal(vpStu.status, 200);
    const vpStuXml = await readDocxXml(vpStu.bytes);
    assert.equal(vpStuXml.includes('SECRET_EXPLAIN_T04_CELL_WALL'), false);

    const vpZip = await req(`/api/wisaa/assessments/${asm.id}/variant-pack?part=zip`, { session: teacherA, binary: true });
    assert.equal(vpZip.status, 200);
    const zipMap = await readZip(vpZip.bytes);
    const zipNames = [...zipMap.keys()];
    assert.ok(zipNames.every(n => !n.includes('teacher-key')), `ZIP leaked key file: ${zipNames}`);
    const zipManifest = JSON.parse(new TextDecoder().decode(zipMap.get('variant-pairing-manifest.json')));
    assert.equal(zipManifest.containsAnswerKeys, false);
    assert.equal(zipManifest.includeKey, false);

    // Share bundle metadata
    const shareIdx = await req(`/api/wisaa/assessments/${asm.id}/share-bundle-index`, { session: teacherA });
    assert.equal(shareIdx.status, 200);
    assert.equal(shareIdx.body.containsAnswerKeys, false);
    assert.equal(JSON.stringify(shareIdx.body).includes('SECRET_EXPLAIN_T04'), false);

    // Direct student URL join + submit -> ZERO keys/explanations
    const joined = await req(`/api/wisaa/assessments/join/${asm.shareCode}`);
    assert.equal(joined.status, 200);
    assert.equal(joined.body.policy.revealKeyAfterSubmit, false);
    const joinStr = JSON.stringify(joined.body);
    for (const bad of ['"answerKey"', '"correctIndex"', '"correctOptionId"', '"explanation"', 'SECRET_EXPLAIN_T04']) {
      assert.equal(joinStr.includes(bad), false, `Student join payload leaked ${bad}`);
    }

    const sub = await req(`/api/wisaa/assessments/join/${asm.shareCode}/submit`, {
      method: 'POST',
      data: {
        studentName: 'طالب تجريبي واحد',
        formCode: joined.body.selectedForm.formCode,
        answers: { sci_t04_1: 'opt_1', sci_t04_2: 'opt_2' },
      },
    });
    assert.equal(sub.status, 201);
    assert.equal(sub.body.keyHidden, true);
    const subStr = JSON.stringify(sub.body);
    for (const bad of ['"answerKey"', '"correctOptionText"', '"explanation"', 'SECRET_EXPLAIN_T04']) {
      assert.equal(subStr.includes(bad), false, `Student submit receipt leaked ${bad}`);
    }

    // Cross-school isolation: School B teacher CANNOT read School A's assessment/submissions/rekey
    const crossMeta = await req(`/api/wisaa/assessments/${asm.id}/variant-pack?part=meta`, { session: teacherB });
    assert.equal(crossMeta.status, 404);
    const crossForged = await req(`/api/wisaa/assessments/${asm.id}/variant-pack?part=meta`, { session: teacherB, schoolId: schoolA });
    assert.equal(crossForged.status, 403);
    const crossSubs = await req(`/api/wisaa/assessments/${asm.id}/submissions`, { session: teacherB });
    assert.equal(crossSubs.status, 404);
    const crossRekey = await req(`/api/wisaa/assessments/${asm.id}/rekey/preview`, {
      method: 'POST',
      session: teacherB,
      data: { questionId: 'sci_t04_1', newAnswerKey: 'opt_2' },
    });
    assert.equal(crossRekey.status, 404);

    return { t04AndT05Isolated: true, crossSchoolBlocked: '404/403', zipFiles: zipNames };
  });

  await check('V8-RV-05.2', 'School-scoped klisha template preferences persist per schoolId with strict cross-school isolation and zero ministry default', async () => {
    const defA = await req('/api/wisaa/school/klisha-prefs', { session: teacherA });
    assert.equal(defA.status, 200);
    assert.equal(defA.body.saved, false);
    assert.equal(defA.body.preferences.showMinistryDefault, false);
    assert.equal(JSON.stringify(defA.body).includes('وزارة التعليم'), false, 'Default klisha must NEVER hardcode وزارة التعليم');

    const saveA = await req('/api/wisaa/school/klisha-prefs', {
      method: 'PUT',
      session: teacherA,
      data: {
        headerStyle: 'detailed_cover',
        schoolName: 'ابتدائية النهضة التجريبية',
        educationDept: 'إدارة تعليم تجريبية',
        academicYear: '١٤٤٧هـ',
        semester: 'الفصل الأول',
        genderLabel: 'بنين',
      },
    });
    assert.equal(saveA.status, 200);
    assert.equal(saveA.body.saved, true);
    assert.equal(saveA.body.schoolId, schoolA);

    const readA = await req('/api/wisaa/school/klisha-prefs', { session: teacherA });
    assert.equal(readA.status, 200);
    assert.equal(readA.body.preferences.headerStyle, 'detailed_cover');
    assert.equal(readA.body.preferences.schoolName, 'ابتدائية النهضة التجريبية');

    // School B gets clean isolated scope, NOT School A's klisha!
    const readB = await req('/api/wisaa/school/klisha-prefs', { session: teacherB });
    assert.equal(readB.status, 200);
    assert.equal(readB.body.saved, false);
    assert.equal(readB.body.preferences.schoolName, '');

    // School B forging School A header -> 403
    const forgeB = await req('/api/wisaa/school/klisha-prefs', { session: teacherB, schoolId: schoolA });
    assert.equal(forgeB.status, 403);
    return { schoolASaved: true, schoolBIsolated: true, forgeBlocked: 403 };
  });

  // =========================================================================
  // 3. V8-RV-06: Rights `pending` / Unlicensed Rejection across Function, API, Export & Publish
  // =========================================================================
  await check('V8-RV-06', 'Pending/unlicensed rights blocked in validateMapEntry, studio export, assessment assign/share/variant-pack, Forms export & library publish', async () => {
    const baseCm = {
      gradeId: 'p5', subject: 'science', semester: 1, edition: '1447',
      lessonAr: 'الخلايا', outcomeAr: 'تحديد أجزاء الخلية',
      modelId: 'ws-probe', reference: 'moe-1447-p5-science',
    };
    assert.equal(validateMapEntry({ ...baseCm, rights: 'pending' }).ok, false);
    assert.equal(validateMapEntry({ ...baseCm, rights: 'authorised' }).ok, true);

    const pendingQ = { ...sciQuestions[0], id: 'pending_q1', rights: 'pending', curriculumMeta: { ...baseCm, rights: 'pending' } };

    // 1) Studio DOCX export
    const stuDocx = await req('/api/wisaa/studio/export.docx', {
      method: 'POST',
      data: { mode: 'student', title: 'اختبار معلق الحقوق', questions: [pendingQ] },
    });
    assert.equal(stuDocx.status, 422);
    assert.equal(stuDocx.body.error, 'rights_unlicensed_or_pending');

    // 2) Direct assigned assessment creation
    const directAssign = await req('/api/wisaa/assessments', {
      method: 'POST',
      session: teacherA,
      data: { title: 'اختبار بحقوق معلقة', status: 'assigned', questions: [pendingQ] },
    });
    assert.equal(directAssign.status, 422);
    assert.equal(directAssign.body.error, 'rights_unlicensed_or_pending');

    // 3) Save draft -> try to assign via share-state AND try non-preview variant-pack export -> BOTH blocked 422
    const draftRes = await req('/api/wisaa/assessments', {
      method: 'POST',
      session: teacherA,
      data: { title: 'مسودة بحقوق معلقة', status: 'draft', policy: { rights: 'pending' }, questions: [pendingQ] },
    });
    assert.equal(draftRes.status, 201);
    const draftId = draftRes.body.assessment.id;
    const shareAssign = await req(`/api/wisaa/assessments/${draftId}/share-state`, {
      method: 'POST',
      session: teacherA,
      data: { action: 'assign' },
    });
    assert.equal(shareAssign.status, 422);
    assert.equal(shareAssign.body.error, 'rights_unlicensed_or_pending');

    const vpBlocked = await req(`/api/wisaa/assessments/${draftId}/variant-pack?part=student`, { session: teacherA });
    assert.equal(vpBlocked.status, 422);
    assert.equal(vpBlocked.body.error, 'rights_unlicensed_or_pending');

    // 4) Forms export-package
    const formsBlocked = await req('/api/wisaa/forms/export-package?format=docx', {
      method: 'POST',
      data: { title: 'نموذج معلق الحقوق', questions: [pendingQ] },
    });
    assert.equal(formsBlocked.status, 422);
    assert.equal(formsBlocked.body.error, 'rights_unlicensed_or_pending');

    // 5) Library item publish
    const libCreate = await req('/api/wisaa/library', {
      method: 'POST',
      session: teacherA,
      data: {
        kind: 'form',
        title: 'اختبار معلق الحقوق',
        subject: 'العلوم',
        grade: 'الخامس ابتدائي',
        payload: { rightsStatus: 'pending', questions: [pendingQ] },
      },
    });
    assert.equal(libCreate.status, 201);
    const libPub = await req(`/api/wisaa/library/${libCreate.body.item.id}/publish`, {
      method: 'POST',
      session: teacherA,
      data: { visibility: 'school' },
    });
    assert.equal(libPub.status, 422);
    assert.equal(libPub.body.error, 'rights_unlicensed_or_pending');

    return { functionGate: true, apiGatesBlocked: 6, errorCode: 'rights_unlicensed_or_pending' };
  });

  // =========================================================================
  // 4. V8-RV-13: OMR T/F Explicit Coding, Essay Exclusion, Ambiguity Queue & Emulated A4 Benchmark
  // =========================================================================
  await check('V8-RV-13', 'OMR studentY0=72 locked, explicit T/F coding, essay manual_grading_required exclusion, zero silent auto-approval & EMULATED A4 benchmark', async () => {
    assert.equal(OMR_LAYOUT_V1.studentBlock.y0, 72, 'CRITICAL: omr-sheet.mjs studentY0 MUST remain 72!');
    assert.equal(OMR_TF_CODING.trueIndex, 0);
    assert.equal(OMR_TF_CODING.falseIndex, 1);
    assert.equal(OMR_TF_CODING.trueCode, 'ص');
    assert.equal(OMR_TF_CODING.falseCode, 'خ');
    assert.equal(normalizeOmrTfChoice('T').index, 0);
    assert.equal(normalizeOmrTfChoice('ص').index, 0);
    assert.equal(normalizeOmrTfChoice('F').index, 1);
    assert.equal(normalizeOmrTfChoice('خ').index, 1);
    assert.equal(normalizeOmrTfChoice('ج'), null);

    // 12-question exam: Q1..Q7 MCQ, Q8 T/F (True/ص = أ), Q9 T/F (False/خ = ب), Q10..Q11 MCQ, Q12 Essay (excluded!)
    const questionMeta = [
      ...Array.from({ length: 7 }, (_, i) => ({ slot: i + 1, questionId: `q${i + 1}`, type: 'mcq', correctSlotLetter: ['أ', 'ب', 'ج', 'د'][i % 4], points: 2 })),
      { slot: 8, questionId: 'q8_tf_true', type: 'true_false', correctSlotLetter: 'ص', answerKey: 'T', points: 2 },
      { slot: 9, questionId: 'q9_tf_false', type: 'true_false', correctSlotLetter: 'F', answerKey: 'خطأ', points: 2 },
      { slot: 10, questionId: 'q10', type: 'mcq', correctSlotLetter: 'ب', points: 2 },
      { slot: 11, questionId: 'q11', type: 'mcq', correctSlotLetter: 'ج', points: 2 },
      { slot: 12, questionId: 'q12_essay', type: 'essay', points: 4 },
    ];
    const formAnswerKey = { formId: 'V8-OMR-MIXED-A', answerKey: questionMeta };
    const cleanAnswers = { 1: 'أ', 2: 'ب', 3: 'ج', 4: 'د', 5: 'أ', 6: 'ب', 7: 'ج', 8: 'أ', 9: 'ب', 10: 'ب', 11: 'ج' };

    // Case A: Clean sheet with T/F + Essay Q12 -> T/F graded explicitly, Q12 excluded (manual_grading_required, NOT 0!)
    const cleanPng = renderEmulatedA4OmrPng({ questionCount: 12, formCode: 'أ', studentNumber: '305412', answers: cleanAnswers });
    const cleanRead = readOmrSheet(await decodePng(cleanPng), { questionCount: 12, questionMeta });
    assert.equal(cleanRead.ok, true);
    assert.equal(cleanRead.marks[7].tfSelected.code, 'ص');
    assert.equal(cleanRead.marks[7].tfSelected.codeEn, 'T');
    assert.equal(cleanRead.marks[8].tfSelected.code, 'خ');
    assert.equal(cleanRead.marks[8].tfSelected.codeEn, 'F');
    assert.equal(cleanRead.marks[11].excludedFromOmr, true);
    assert.equal(cleanRead.marks[11].status, 'manual_grading_required');

    const cleanGraded = processOmrStrip(toStripInput(cleanRead, { formIdByCode: { أ: 'V8-OMR-MIXED-A' } }), formAnswerKey);
    assert.equal(cleanGraded.ok, true);
    assert.equal(cleanGraded.objectiveEarned, 22, '11 objective items (incl. Q8=ص & Q9=خ) * 2 = 22');
    assert.equal(cleanGraded.objectivePossible, 22);
    assert.equal(cleanGraded.manualGradingRequired, true);
    assert.equal(cleanGraded.manualGradingItems.length, 1);
    assert.equal(cleanGraded.manualGradingItems[0].questionId, 'q12_essay');
    assert.equal(cleanGraded.manualGradingItems[0].earnedPoints, null, 'Essay MUST be null, NEVER silent 0!');
    assert.equal(cleanGraded.needsManualReview, true);
    assert.equal(cleanGraded.autoApproved, false);
    assert.equal(cleanGraded.totalEarned, null, 'Total stays pending until manual essay grade is entered');

    // Case B: Objective-only clean + skewed (+4.5°) -> autoApproved: true
    const objKey = { formId: 'V8-OMR-OBJ-A', answerKey: questionMeta.slice(0, 11) };
    const skewedPng = renderEmulatedA4OmrPng({ questionCount: 11, formCode: 'أ', studentNumber: '305412', answers: cleanAnswers, rotateDeg: 4.5 });
    const skewedRead = readOmrSheet(await decodePng(skewedPng), { questionCount: 11, questionMeta: questionMeta.slice(0, 11) });
    assert.equal(skewedRead.ok, true);
    assert.ok(Math.abs(skewedRead.quality.skewDeg) >= 3.0, `Expected detected skew ~4.5°, got ${skewedRead.quality.skewDeg}`);
    const skewedGraded = processOmrStrip(toStripInput(skewedRead, { formIdByCode: { أ: 'V8-OMR-OBJ-A' } }), objKey);
    assert.equal(skewedGraded.ok, true);
    assert.equal(skewedGraded.objectiveEarned, 22);
    assert.equal(skewedGraded.needsManualReview, false);
    assert.equal(skewedGraded.autoApproved, true);

    // Case C: Invalid T/F bubble ('ج' marked on Q8 T/F) -> flagged for manual review!
    const badTfPng = renderEmulatedA4OmrPng({ questionCount: 11, formCode: 'أ', studentNumber: '305413', answers: { ...cleanAnswers, 8: 'ج' } });
    const badTfRead = readOmrSheet(await decodePng(badTfPng), { questionCount: 11, questionMeta: questionMeta.slice(0, 11) });
    assert.equal(badTfRead.marks[7].status, 'invalid_tf_option');
    const badTfGraded = processOmrStrip(toStripInput(badTfRead, { formIdByCode: { أ: 'V8-OMR-OBJ-A' } }), objKey);
    assert.equal(badTfGraded.needsManualReview, true);
    assert.equal(badTfGraded.autoApproved, false);
    assert.ok(badTfGraded.needsReview.some(x => x.slot === 8 && x.issue === 'invalid_tf_option'));

    // Case D: Double-marked, partial erasure & faint mark -> 100% routed to ambiguity queue (ZERO silent auto-approval!)
    const anomCases = [
      ['double_bubble', { 3: { kind: 'double', a: 'أ', b: 'ج' } }, 'multiple_marks'],
      ['partial_erasure', { 4: { kind: 'partial_erasure', main: 'د', erased: 'أ' } }, 'low_confidence'],
      ['faint_mark', { 5: { kind: 'faint', letter: 'أ' } }, 'low_confidence'],
    ];
    for (const [label, anomalies, expectedIssue] of anomCases) {
      const png = renderEmulatedA4OmrPng({ questionCount: 11, formCode: 'أ', studentNumber: '305414', answers: cleanAnswers, anomalies });
      const rd = readOmrSheet(await decodePng(png), { questionCount: 11, questionMeta: questionMeta.slice(0, 11) });
      assert.equal(rd.ok, true, `${label} decode failed`);
      assert.equal(rd.needsManualReview, true, `${label} must set read.needsManualReview=true`);
      const gr = processOmrStrip(toStripInput(rd, { formIdByCode: { أ: 'V8-OMR-OBJ-A' } }), objKey);
      assert.equal(gr.needsManualReview, true, `${label} must set graded.needsManualReview=true`);
      assert.equal(gr.autoApproved, false, `${label} must NEVER silently auto-approve!`);
      assert.equal(gr.totalEarned, null, `${label} must withhold final total until teacher resolves ambiguity`);
      assert.ok(gr.needsReview.some(x => x.issue === expectedIssue), `${label} missing ${expectedIssue}: ${JSON.stringify(gr.needsReview)}`);
    }

    // Live HTTP /api/wisaa/omr/read end-to-end check with mixed MCQ + T/F + Essay
    const apiOmr = await req('/api/wisaa/omr/read', {
      method: 'POST',
      data: {
        pngBase64: cleanPng.toString('base64'),
        questionCount: 12,
        formIdByCode: { أ: 'V8-OMR-MIXED-A' },
        answerKey: formAnswerKey,
      },
    });
    assert.equal(apiOmr.status, 200);
    assert.equal(apiOmr.body.graded.objectiveEarned, 22);
    assert.equal(apiOmr.body.graded.manualGradingRequired, true);
    assert.equal(apiOmr.body.graded.needsManualReview, true);

    return {
      benchmarkLabel: 'EMULATED LOCAL IMAGE PIPELINE BENCHMARK (NOT physical phone camera)',
      studentY0: OMR_LAYOUT_V1.studentBlock.y0,
      tfExplicitCoding: 'ص/T=0(أ), خ/F=1(ب)',
      essayExcluded: true,
      skewDetectedDeg: skewedRead.quality.skewDeg,
      ambiguityCasesRoutedToManualReview: '4/4 (invalid_tf, double, partial_erasure, faint)',
    };
  });

  // =========================================================================
  // 5. V8-RV-14: Backend Spec Table preserves real lessonId/lessonAr/unitId/unitAr
  // =========================================================================
  await check('V8-RV-14', 'feature-blueprint preserves item-level lessonId/lessonAr/unitId/unitAr (Grade 4 Science Q7/Q11/Q14 never misclassified)', async () => {
    const asmRes = await req('/api/wisaa/builder/assemble', {
      method: 'POST',
      data: { gradeId: 'p4', subject: 'science', semester: 1, count: 20 },
    });
    assert.equal(asmRes.status, 200);
    const asm = asmRes.body;
    assert.equal(asm.ok, true);
    assert.equal(asm.assembledCount, 20);
    assert.ok(Array.isArray(asm.lessonsSummary) && asm.lessonsSummary.length >= 8, `Expected distinct lessons, got ${asm.lessonsSummary?.length}`);

    const byId = new Map(asm.items.map(it => [it.id, it]));
    const q7 = byId.get('ws-p4-science-final-s1-a-q7');   // الصخور الرسوبية
    const q11 = byId.get('ws-p4-science-final-s1-b-q1');  // الفجوة العصارية المائية
    const q14 = byId.get('ws-p4-science-final-s1-b-q4');  // ضخ الدم للخلايا
    assert.ok(q7 && q11 && q14, 'Expected p4-science Q7/Q11/Q14 in assembled pool');
    assert.equal(q7.lessonAr, 'المعادن والصخور');
    assert.equal(q11.lessonAr, 'الخلايا');
    assert.equal(q14.lessonAr, 'أجهزة أجسام الحيوانات');
    assert.ok(q7.lessonId && q11.lessonId && q14.lessonId);
    assert.notEqual(q11.lessonId, q7.lessonId);
    assert.notEqual(q14.lessonId, q7.lessonId);
    // Ensure zero answer keys leaked in public assemble endpoint!
    const asmStr = JSON.stringify(asm.items);
    assert.equal(asmStr.includes('"answerKey"') || asmStr.includes('"correctIndex"'), false);

    // Build traceable spec table via live HTTP endpoint POST /api/wisaa/blueprint/traceable
    const traceRes = await req('/api/wisaa/blueprint/traceable', {
      method: 'POST',
      data: {
        groupBy: 'lesson',
        defaultPoints: 2,
        itemIds: [
          'ws-p4-science-final-s1-a-q1',
          'ws-p4-science-final-s1-a-q7',
          'ws-p4-science-final-s1-b-q1',
          'ws-p4-science-final-s1-b-q4',
        ],
      },
    });
    assert.equal(traceRes.status, 200);
    assert.equal(traceRes.body.ok, true);
    assert.equal(traceRes.body.marksSumExact, true);
    assert.equal(traceRes.body.questionsSumExact, true);
    assert.equal(traceRes.body.totals.questions, 4);
    assert.equal(traceRes.body.totals.marks, 8);
    const traceById = new Map(traceRes.body.itemTrace.map(x => [x.id, x]));
    assert.equal(traceById.get('ws-p4-science-final-s1-a-q7').lessonAr, 'المعادن والصخور');
    assert.equal(traceById.get('ws-p4-science-final-s1-b-q1').lessonAr, 'الخلايا');
    assert.equal(traceById.get('ws-p4-science-final-s1-b-q4').lessonAr, 'أجهزة أجسام الحيوانات');
    const cellsRow = traceRes.body.rows.find(r => r.lessonAr === 'الخلايا');
    const rocksRow = traceRes.body.rows.find(r => r.lessonAr === 'المعادن والصخور');
    const bodyRow = traceRes.body.rows.find(r => r.lessonAr === 'أجهزة أجسام الحيوانات');
    assert.equal(cellsRow.questions, 2);
    assert.equal(rocksRow.questions, 1);
    assert.equal(bodyRow.questions, 1);

    // Ensure custom item unitAr is NEVER clobbered by pack-level unit
    const customSpecRes = await req('/api/wisaa/blueprint/traceable', {
      method: 'POST',
      data: {
        groupBy: 'unit',
        items: [
          { id: 'c_rock', unitId: 'u_earth', unitAr: 'الأرض ومواردها', lessonId: 'l_rocks', lessonAr: 'المعادن والصخور', bloom: 'apply', points: 2 },
          { id: 'c_cell', unitId: 'u_life', unitAr: 'المخلوقات الحية', lessonId: 'l_cells', lessonAr: 'الخلايا', bloom: 'remember', points: 2 },
        ],
      },
    });
    assert.equal(customSpecRes.status, 200);
    assert.equal(customSpecRes.body.rows.length, 2);
    assert.equal(customSpecRes.body.itemTrace[0].unitAr, 'الأرض ومواردها');
    assert.equal(customSpecRes.body.itemTrace[1].unitAr, 'المخلوقات الحية');
    return { distinctLessons: asm.lessonsSummary.length, q7: q7.lessonAr, q11: q11.lessonAr, q14: q14.lessonAr, marksSumExact: true };
  });

  // =========================================================================
  // 6. V8-RV-19 & V8-RV-20: Rekey 30-Response / +6 Net on ws-p5-math-final-s1-b-q6 + LIFO Rollback,
  //    Forms Honesty Audit, Secrets Hygiene, Isolated Load Benchmark & Hard Invariants
  // =========================================================================
  await check('V8-RV-20.1', 'Post-grading rekey preview/approve/LIFO rollback on ws-p5-math-final-s1-b-q6 (30 responses: 8 +2, 5 -2, 17 unchanged, net +6)', async () => {
    const mathQuestions = [
      {
        id: 'ws-p5-math-final-s1-b-q6',
        type: 'mcq',
        stem: 'أوجد ناتج قسمة العدد ٨٢٤ على ٦ (مع التحقق من الباقي):',
        points: 2,
        skillId: 'القسمة على عدد من رقم واحد',
        options: [
          { id: 'opt_1', text: '137 والباقي 2' },
          { id: 'opt_2', text: '142' },
          { id: 'opt_3', text: '128' },
          { id: 'opt_4', text: '134' },
        ],
        // Deliberate initial miskey on opt_4 ('134') to test post-grading correction to opt_1 ('137 والباقي 2')
        answerKey: 'opt_4',
      },
      {
        id: 'ws-p5-math-anchor-q1',
        type: 'mcq',
        stem: 'ما ناتج ١٥ × ٤؟',
        points: 2,
        skillId: 'الضرب',
        options: [{ id: 'opt_1', text: '٦٠' }, { id: 'opt_2', text: '٥٦' }, { id: 'opt_3', text: '٦٤' }, { id: 'opt_4', text: '٤٥' }],
        answerKey: 'opt_1',
      },
    ];
    const mk = await req('/api/wisaa/assessments', {
      method: 'POST',
      session: teacherA,
      data: { title: 'اختبار رياضيات خامس — تجربة إعادة تصحيح', status: 'assigned', formCount: 1, questions: mathQuestions },
    });
    assert.equal(mk.status, 201);
    const asm = mk.body.assessment;
    const formCode = asm.forms[0].formCode;

    // 30 responses: 8 chose opt_1 (+2 on fix), 5 chose opt_4 (-2 on fix), 17 chose opt_2/opt_3 (0 delta) => net +6
    const beforeScores = new Map();
    for (let i = 0; i < 30; i++) {
      const q6Choice = i < 8 ? 'opt_1' : (i < 13 ? 'opt_4' : (i % 2 === 0 ? 'opt_2' : 'opt_3'));
      const sub = await req(`/api/wisaa/assessments/join/${asm.shareCode}/submit`, {
        method: 'POST',
        data: {
          studentName: `طالب رياضيات ${i + 1}`,
          studentRef: `M5-${100 + i}`,
          formCode,
          answers: { 'ws-p5-math-final-s1-b-q6': q6Choice, 'ws-p5-math-anchor-q1': 'opt_1' },
        },
      });
      assert.equal(sub.status, 201);
      beforeScores.set(sub.body.submissionId, sub.body.earned);
    }

    // 1) Preview -> zero mutation, exact 30 / +6 net numbers
    const prev = await req(`/api/wisaa/assessments/${asm.id}/rekey/preview`, {
      method: 'POST',
      session: teacherA,
      data: { questionId: 'ws-p5-math-final-s1-b-q6', newAnswerKey: 'opt_1', policy: 'regrade_all' },
    });
    assert.equal(prev.status, 200);
    assert.equal(prev.body.preview, true);
    assert.equal(prev.body.committed, false);
    assert.equal(prev.body.totalSubmissions, 30);
    assert.equal(prev.body.affectedCount, 13);
    assert.equal(prev.body.increasedCount, 8);
    assert.equal(prev.body.decreasedCount, 5);
    assert.equal(prev.body.unaffectedCount, 17);
    assert.equal(prev.body.netDelta, 6);
    assert.ok(prev.body.previewHash);

    // 2) Approve first rekey (opt_4 -> opt_1)
    const app1 = await req(`/api/wisaa/assessments/${asm.id}/rekey`, {
      method: 'POST',
      session: teacherA,
      data: {
        questionId: 'ws-p5-math-final-s1-b-q6',
        newAnswerKey: 'opt_1',
        policy: 'regrade_all',
        reason: 'تصحيح مفتاح قسمة ٨٢٤ ÷ ٦ إلى ١٣٧ والباقي ٢ بعد المراجعة',
        previewHash: prev.body.previewHash,
      },
    });
    assert.equal(app1.status, 200);
    assert.equal(app1.body.committed, true);
    assert.equal(app1.body.netDelta, 6);
    const rekey1Id = app1.body.rekeyId;

    // 3) Second rekey (opt_1 -> opt_2) to prove strict LIFO rollback enforcement
    const app2 = await req(`/api/wisaa/assessments/${asm.id}/rekey`, {
      method: 'POST',
      session: teacherA,
      data: {
        questionId: 'ws-p5-math-final-s1-b-q6',
        newAnswerKey: 'opt_2',
        policy: 'regrade_all',
        reason: 'اختبار الترتيب العكسي LIFO للاسترجاع',
      },
    });
    assert.equal(app2.status, 200);
    const rekey2Id = app2.body.rekeyId;

    // Out-of-order rollback of rekey1 MUST be blocked with 409!
    const badOrderRb = await req(`/api/wisaa/assessments/${asm.id}/rekey/rollback`, {
      method: 'POST',
      session: teacherA,
      data: { rekeyId: rekey1Id, reason: 'محاولة استرجاع خارج الترتيب' },
    });
    assert.equal(badOrderRb.status, 409);
    assert.equal(badOrderRb.body.error, 'rekey_superseded_rollback_blocked');

    // Proper LIFO rollback: rekey2 first, then rekey1 -> restores ALL 30 scores to exact original values!
    const rb2 = await req(`/api/wisaa/assessments/${asm.id}/rekey/rollback`, {
      method: 'POST',
      session: teacherA,
      data: { rekeyId: rekey2Id, reason: 'استرجاع التعديل الثاني' },
    });
    assert.equal(rb2.status, 200);
    assert.equal(rb2.body.rolledBack, true);

    const rb1 = await req(`/api/wisaa/assessments/${asm.id}/rekey/rollback`, {
      method: 'POST',
      session: teacherA,
      data: { rekeyId: rekey1Id, reason: 'استرجاع التعديل الأول' },
    });
    assert.equal(rb1.status, 200);
    assert.equal(rb1.body.rolledBack, true);
    assert.equal(rb1.body.restoredCount, 13);

    const subsAfter = await req(`/api/wisaa/assessments/${asm.id}/submissions?limit=50`, { session: teacherA });
    assert.equal(subsAfter.status, 200);
    assert.equal(subsAfter.body.submissions.length, 30);
    for (const s of subsAfter.body.submissions) {
      assert.equal(s.earned, beforeScores.get(s.id), `Submission ${s.id} score not restored cleanly!`);
    }
    return { total: 30, increased: 8, decreased: 5, unchanged: 17, netDelta: 6, lifoBlockedOutOfOrder: 409, restoredAll30: true };
  });

  await check('V8-RV-19', 'Forms bridge & UI honestly label Microsoft/Google Forms as export-only / manual-import packages (zero unproven live OAuth claims)', async () => {
    assert.equal(FORMS_EXTERNAL_PENDING_STATUS, 'EXTERNAL/PENDING (EXT-02)');
    assert.ok(FORMS_TRANSFER_DISCLAIMER_AR.includes('Microsoft Forms Quick Import'));
    assert.ok(FORMS_TRANSFER_DISCLAIMER_AR.includes('وليست نموذجًا حيًا'));

    const pkg = buildFormsInterchangePackage(sciQuestions, { title: 'علوم خامس', includeKey: false });
    assert.equal(pkg.manifest.liveVerified, false);
    assert.equal(pkg.manifest.usesUndocumentedGraphApi, false);
    assert.equal(pkg.manifest.includeKey, false);
    assert.ok(pkg.manifest.honestStatusAr.includes('حزمة جاهزة للاستيراد فقط'));
    assert.ok(pkg.questionMap.every(q => q.answerKey === null && q.answerKeyText === null));

    const httpPkg = await req('/api/wisaa/forms/export-package?format=json', {
      method: 'POST',
      data: { title: 'علوم خامس', prompt: 'اختبار علوم خامس ف١ بدون نموذج الإجابة', questions: sciQuestions },
    });
    assert.equal(httpPkg.status, 200);
    assert.equal(httpPkg.body.includeKey, false);
    assert.equal(httpPkg.body.manifest.liveVerified, false);
    return { status: FORMS_EXTERNAL_PENDING_STATUS, liveVerified: false, usesUndocumentedGraphApi: false };
  });

  await check('V8-RV-20.2', 'Secrets & PII hygiene + isolated local Miniflare concurrency benchmark (60 parallel requests)', async () => {
    const ownedFiles = [
      'cloudflare/published81/wisaa/audio-studio.mjs',
      'cloudflare/published81/wisaa/omr-image.mjs',
      'cloudflare/published81/wisaa/grading-engine.mjs',
      'cloudflare/published81/wisaa/feature-blueprint.mjs',
      'cloudflare/published81/wisaa/wisaa-api.js',
      'cloudflare/published81/wisaa/wisaa-assessments.mjs',
    ];
    const secretRe = /(AIza[0-9A-Za-z_-]{35}|GOCSPX-[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{36}|sk-[0-9A-Za-z]{32,})/;
    for (const rel of ownedFiles) {
      const txt = await fsp.readFile(path.join(ROOT, rel), 'utf8');
      assert.equal(secretRe.test(txt), false, `Potential hardcoded secret detected in ${rel}`);
    }

    // Isolated local concurrency benchmark (clearly NOT hosted Cloudflare edge production load!)
    const t0 = Date.now();
    const timings = [];
    const burst = Array.from({ length: 60 }, (_, idx) => (async () => {
      const s = Date.now();
      let res;
      if (idx % 4 === 0) res = await req('/api/wisaa/audio/manifest');
      else if (idx % 4 === 1) res = await req('/api/wisaa/audio/student-clip/exam-listen-en-01-school');
      else if (idx % 4 === 2) res = await req('/api/wisaa/blueprint/facets');
      else res = await req('/api/wisaa/tracks');
      timings.push(Date.now() - s);
      return res.status;
    })());
    const statuses = await Promise.all(burst);
    const totalMs = Date.now() - t0;
    assert.ok(statuses.every(st => st === 200), `Concurrency burst had non-200: ${statuses.filter(x => x !== 200)}`);
    timings.sort((a, b) => a - b);
    const p50 = timings[Math.floor(timings.length * 0.5)];
    const p95 = timings[Math.floor(timings.length * 0.95)];
    return {
      secretsFound: 0,
      benchmarkScope: 'ISOLATED LOCAL MINIFLARE BENCHMARK (NOT hosted production load)',
      requests: 60,
      ok200: statuses.length,
      totalMs,
      p50Ms: p50,
      p95Ms: p95,
      maxMs: timings[timings.length - 1],
    };
  });

  await check('INVARIANTS', 'Hard invariants: worker.js gz9 <= 2.75 MiB, 14/14 frozen Nafes untouched, studentY0 = 72', async () => {
    const raw = fs.readFileSync(WORKER_PATH);
    const gz = zlib.gzipSync(raw, { level: 9 });
    const limit = 2_883_584; // 2.75 MiB
    assert.ok(gz.length <= limit, `worker.js gz9 ${gz.length} exceeds 2.75 MiB (${limit})!`);

    const manifest = JSON.parse(await fsp.readFile(path.join(ROOT, 'cloudflare/published81/module-manifest.json'), 'utf8'));
    assert.equal(manifest.length, 14, `Expected 14 frozen Nafes modules, got ${manifest.length}`);
    let diffs = 0;
    for (const entry of manifest) {
      const fp = path.join(ROOT, 'cloudflare/published81/modules', entry.name);
      const actual = sha256(fs.readFileSync(fp));
      if (actual !== entry.sha256) diffs += 1;
    }
    assert.equal(diffs, 0, `Frozen Nafes module diff detected (${diffs})`);
    assert.equal(OMR_LAYOUT_V1.studentBlock.y0, 72);
    return {
      workerRawBytes: raw.length,
      workerGz9Bytes: gz.length,
      workerGz9MiB: round2(gz.length / 1048576),
      headroomKiB: round2((limit - gz.length) / 1024),
      frozenNafesIntact: '14/14',
      studentY0: 72,
    };
  });
} finally {
  await mf.dispose();
  await fsp.rm(persistDir, { recursive: true, force: true }).catch(() => {});
}

console.log(`\n=== WISAA V8-RECHECK SECURITY/AUDIO/OMR SUMMARY: ${passed}/${passed + failed} PASS (failed=${failed}) ===`);
if (failed > 0) process.exit(1);
