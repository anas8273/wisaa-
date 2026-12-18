import {
  CLASSROOM_DB_NOW as nowSql,
  ClassroomRequestError,
  assertClassroomWrite,
  classroomDigest,
  classroomJsonInput,
  classroomSessionWhere,
  isClassroomId,
  readClassroomAccount,
} from './classroom-account.mjs';
import { withUnifiedShell } from './nafs-shell.mjs';

// Public suggestions board. Schema is applied only through the reviewed
// additive migration (suggestions-schema.sql); this module never runs DDL and
// never seeds rows, so no fabricated votes or statuses are shown to visitors.
const pagePath = '/suggestions';
const apiPrefix = '/api/suggestions';
const voterCookie = 'nafs-suggest-v1';
const categories = new Set(['student', 'teacher', 'school', 'uiux', 'content', 'print']);
const roles = new Set(['student', 'teacher', 'principal', 'parent', 'visitor']);
const statuses = new Set(['reviewing', 'planned', 'in_progress', 'shipped', 'archived']);
const columns = 'id,title,detail,category,role,author_label,status,admin_reply,votes_count,created_at,updated_at';
const publicHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
};
const apiHeaders = { ...publicHeaders, 'X-Robots-Tag': 'noindex, nofollow, noarchive' };
const pageCsp = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

const fail = (status, code) => { throw new ClassroomRequestError(status, code); };
const json = (body, status = 200, extra = {}) => Response.json(body, { status, headers: { ...apiHeaders, ...extra } });
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

function cleanText(value, min, max) {
  if (typeof value !== 'string') fail(400, 'invalid_suggestion');
  const normalized = value.normalize('NFC').replace(/\s+/gu, ' ').trim();
  if (normalized.length < min || normalized.length > max || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(normalized)) {
    fail(400, 'invalid_suggestion');
  }
  return normalized;
}

// Child privacy: block e-mails, phone-like digit runs (ASCII/Arabic/Persian/fullwidth + separators + tatweel/zero-width), and external links.
const piiDigits = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
function hasPersonalData(value) {
  const nfkc = String(value ?? '')
    .normalize('NFKC')
    .replace(/[\u0640\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, '');
  if (/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/u.test(nfkc)) return true;
  if (/(?:https?:\/\/|www\.|wa\.me\/|t\.me\/|bit\.ly\/|tinyurl\.com\/|tiktok\.com\/|snapchat\.com\/|instagram\.com\/)/iu.test(nfkc)) return true;
  const folded = nfkc.replace(/[٠-٩۰-۹]/g, ch => String(piiDigits.indexOf(ch) % 10));
  if (/(?:\d[\s()._/+–—،-]*){8,}/u.test(folded)) return true;
  return false;
}

function readCookie(request, name) {
  const list = (request.headers.get('Cookie') || '').split(';').map(v => v.trim()).filter(v => v.startsWith(name + '='));
  return list.length === 1 ? list[0].slice(name.length + 1) : '';
}

function assertSameOriginWrite(request, env) {
  const own = new URL(request.url).origin;
  const expected = env.CLASSROOM_ORIGIN || own;
  const origin = request.headers.get('Origin');
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site') fail(403, 'origin_rejected');
  if (!origin || origin !== expected || own !== expected) fail(403, 'origin_rejected');
}

async function schemaReady(db) {
  try {
    await db.prepare('SELECT 1 FROM nafs_site_suggestions LIMIT 0').all();
    await db.prepare('SELECT 1 FROM nafs_site_suggestion_votes LIMIT 0').all();
    return true;
  } catch {
    return false;
  }
}

async function resolveActor(request, env, ctx, previous) {
  let account = null;
  if ((request.headers.get('Cookie') || '').includes('__Host-nafs_teacher=')) {
    try { account = await readClassroomAccount(request, env, ctx, previous); } catch { account = null; }
  }
  const existingToken = readCookie(request, voterCookie);
  const validExisting = /^[a-f0-9]{32}$/.test(existingToken);
  let token = existingToken;
  let setCookie = null;
  if (!validExisting) {
    token = randomId();
    const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
    setCookie = `${voterCookie}=${token}; Path=/; Max-Age=15552000; HttpOnly; SameSite=Lax${secure}`;
  }
  const rawIp = (request.headers.get('CF-Connecting-IP') || '').trim();
  const ipHash = rawIp ? await classroomDigest('nafs-suggestion-ip-v1:' + rawIp) : null;
  const source = account?.teacher?.id ? 'teacher:' + account.teacher.id : 'visitor:' + token;
  return {
    account,
    hasVerifiedActor: Boolean(account?.teacher?.id || validExisting),
    ipHash,
    voterHash: await classroomDigest('nafs-suggestion-voter-v1:' + source),
    setCookie,
  };
}
const cookieHeader = actor => actor.setCookie ? { 'Set-Cookie': actor.setCookie } : {};

async function throttle(db, scope, keyPart, limit, windowSeconds) {
  const bucket = Math.floor(Date.now() / 1000 / windowSeconds);
  const key = await classroomDigest(`nafs-suggestions:${scope}:${keyPart}:${bucket}`);
  const row = await db.prepare(`INSERT INTO classroom_limits(key,count,expires_at) VALUES (?,1,?)
    ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count`).bind(key, (bucket + 2) * windowSeconds).first();
  if (Number(row?.count || 0) > limit) fail(429, 'too_many_attempts');
}

function project(row, voted) {
  return {
    id: row.id, title: row.title, detail: row.detail, category: row.category, role: row.role,
    authorLabel: row.author_label || '', status: row.status, adminReply: row.admin_reply || '',
    votes: Number(row.votes_count) || 0, voted: voted.has(row.id),
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

async function listSuggestions(env, url, actor) {
  const category = url.searchParams.get('category') || 'all';
  const status = url.searchParams.get('status') || 'all';
  const sort = url.searchParams.get('sort') || 'votes';
  const q = (url.searchParams.get('q') || '').trim().slice(0, 80).replace(/[%_\\]/g, '');
  const admin = actor.account?.teacher?.admin === true;
  if (category !== 'all' && !categories.has(category)) fail(400, 'invalid_filter');
  if (status !== 'all' && (!statuses.has(status) || (status === 'archived' && !admin))) fail(400, 'invalid_filter');
  if (!['votes', 'newest'].includes(sort)) fail(400, 'invalid_filter');

  const where = [], params = [];
  if (status === 'all') { if (!admin) where.push("status<>'archived'"); }
  else { where.push('status=?'); params.push(status); }
  if (category !== 'all') { where.push('category=?'); params.push(category); }
  if (q) { where.push('(title LIKE ? OR detail LIKE ?)'); params.push('%' + q + '%', '%' + q + '%'); }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const order = sort === 'newest' ? 'created_at DESC,votes_count DESC' : 'votes_count DESC,created_at DESC';

  const [rows, votes, summary] = await env.DB.batch([
    env.DB.prepare(`SELECT ${columns} FROM nafs_site_suggestions ${whereSql} ORDER BY ${order},id LIMIT 120`).bind(...params),
    env.DB.prepare('SELECT suggestion_id FROM nafs_site_suggestion_votes WHERE voter_hash=?').bind(actor.voterHash),
    env.DB.prepare("SELECT status,COUNT(*) AS n FROM nafs_site_suggestions WHERE status<>'archived' GROUP BY status"),
  ]);
  const voted = new Set(votes.results.map(r => r.suggestion_id));
  const counts = { total: 0, reviewing: 0, planned: 0, in_progress: 0, shipped: 0 };
  for (const r of summary.results) {
    const n = Number(r.n) || 0;
    if (Object.hasOwn(counts, r.status)) counts[r.status] = n;
    counts.total += n;
  }
  return json({
    suggestions: rows.results.map(r => project(r, voted)),
    counts,
    viewer: { admin, csrf: admin ? actor.account.csrf : null },
  }, 200, cookieHeader(actor));
}

async function createSuggestion(request, env, actor) {
  assertSameOriginWrite(request, env);
  if (!actor.hasVerifiedActor) fail(400, 'visitor_cookie_required');
  const input = await classroomJsonInput(request, 4096);
  const allowed = ['title', 'detail', 'category', 'role', 'authorLabel', 'requestId'];
  if (Object.keys(input).some(k => !allowed.includes(k))) fail(400, 'invalid_suggestion');
  const title = cleanText(input.title, 6, 120);
  const detail = cleanText(input.detail, 15, 800);
  const authorLabel = typeof input.authorLabel === 'string' && input.authorLabel.trim() ? cleanText(input.authorLabel, 2, 40) : '';
  const { category, role, requestId } = input;
  if (!categories.has(category) || !roles.has(role) || !isClassroomId(requestId)) fail(400, 'invalid_suggestion');
  if ([title, detail, authorLabel].some(hasPersonalData)) fail(400, 'personal_data_blocked');

  // Idempotent retry: the same request ID from the same voter returns the receipt.
  const prior = await env.DB.prepare(`SELECT ${columns},voter_hash FROM nafs_site_suggestions WHERE request_id=?`).bind(requestId).first();
  if (prior) {
    if (prior.voter_hash !== actor.voterHash || prior.title !== title || prior.detail !== detail) fail(409, 'request_already_used');
    return json({ ok: true, reused: true, suggestion: project(prior, new Set([prior.id])) }, 200, cookieHeader(actor));
  }
  await throttle(env.DB, 'create', actor.voterHash, 5, 3600);
  if (actor.ipHash) await throttle(env.DB, 'create-ip', actor.ipHash, 10, 3600);
  await throttle(env.DB, 'create-shared', 'global', 300, 3600);

  const id = randomId();
  const [inserted] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO nafs_site_suggestions
      (id,title,detail,category,role,author_label,status,admin_reply,votes_count,voter_hash,request_id,created_at,updated_at)
      VALUES (?,?,?,?,?,?,'reviewing','',1,?,?,${nowSql},${nowSql}) ON CONFLICT(request_id) DO NOTHING RETURNING ${columns}`)
      .bind(id, title, detail, category, role, authorLabel, actor.voterHash, requestId),
    env.DB.prepare(`INSERT INTO nafs_site_suggestion_votes(suggestion_id,voter_hash,created_at)
      SELECT id,voter_hash,created_at FROM nafs_site_suggestions WHERE id=? ON CONFLICT DO NOTHING`).bind(id),
  ]);
  const row = inserted.results[0];
  if (!row) {
    const winner = await env.DB.prepare(`SELECT ${columns},voter_hash FROM nafs_site_suggestions WHERE request_id=?`).bind(requestId).first();
    if (winner && winner.voter_hash === actor.voterHash && winner.title === title && winner.detail === detail) {
      return json({ ok: true, reused: true, suggestion: project(winner, new Set([winner.id])) }, 200, cookieHeader(actor));
    }
    fail(409, 'request_already_used');
  }
  return json({ ok: true, reused: false, suggestion: project(row, new Set([id])) }, 201, cookieHeader(actor));
}

async function toggleVote(request, env, actor, id) {
  assertSameOriginWrite(request, env);
  if (!actor.hasVerifiedActor) fail(400, 'visitor_cookie_required');
  await throttle(env.DB, 'vote', actor.voterHash, 60, 600);
  if (actor.ipHash) await throttle(env.DB, 'vote-ip', actor.ipHash, 60, 600);
  await throttle(env.DB, 'vote-shared', 'global', 2000, 600);
  if (!await env.DB.prepare("SELECT 1 AS ok FROM nafs_site_suggestions WHERE id=? AND status<>'archived'").bind(id).first()) {
    fail(404, 'suggestion_not_found');
  }
  const existing = await env.DB.prepare('SELECT 1 AS ok FROM nafs_site_suggestion_votes WHERE suggestion_id=? AND voter_hash=?')
    .bind(id, actor.voterHash).first();
  // The stored count is always recomputed from the vote rows, so concurrent
  // double clicks cannot drift the total or make it negative.
  const [, recount] = await env.DB.batch([
    existing
      ? env.DB.prepare('DELETE FROM nafs_site_suggestion_votes WHERE suggestion_id=? AND voter_hash=?').bind(id, actor.voterHash)
      : env.DB.prepare(`INSERT INTO nafs_site_suggestion_votes(suggestion_id,voter_hash,created_at) VALUES (?,?,${nowSql}) ON CONFLICT DO NOTHING`).bind(id, actor.voterHash),
    env.DB.prepare(`UPDATE nafs_site_suggestions SET votes_count=(SELECT COUNT(*) FROM nafs_site_suggestion_votes WHERE suggestion_id=?)
      WHERE id=? RETURNING votes_count`).bind(id, id),
  ]);
  return json({ ok: true, id, voted: !existing, votes: Number(recount.results[0]?.votes_count) || 0 }, 200, cookieHeader(actor));
}

async function moderate(request, env, actor, id) {
  if (!actor.account || actor.account.teacher.admin !== true) fail(403, 'admin_required');
  assertClassroomWrite(request, actor.account);
  const input = await classroomJsonInput(request, 2048);
  if (Object.keys(input).some(k => !['status', 'adminReply'].includes(k))) fail(400, 'invalid_suggestion');
  const status = input.status === undefined ? null : String(input.status);
  if (status !== null && !statuses.has(status)) fail(400, 'invalid_suggestion');
  const reply = input.adminReply === undefined ? null
    : String(input.adminReply).trim() ? cleanText(String(input.adminReply), 2, 500) : '';
  if (status === null && reply === null) fail(400, 'invalid_suggestion');
  const session = classroomSessionWhere(actor.account);
  const ownerEmail = (env.CLASSROOM_ADMIN_EMAIL || '').trim().toLowerCase();
  const row = await env.DB.prepare(`UPDATE nafs_site_suggestions SET status=COALESCE(?,status),admin_reply=COALESCE(?,admin_reply),
    updated_at=${nowSql} WHERE id=? AND ${session.sql} AND EXISTS(SELECT 1 FROM classroom_teachers admin_actor WHERE admin_actor.id=? AND lower(trim(admin_actor.email))=?) RETURNING ${columns}`)
    .bind(status, reply, id, ...session.values, actor.account.teacher.id, ownerEmail).first();
  if (!row) {
    const alive = await env.DB.prepare(`SELECT 1 AS ok WHERE ${session.sql}`).bind(...session.values).first();
    if (!alive) fail(401, 'login_required');
    fail(404, 'suggestion_not_found');
  }
  return json({ ok: true, suggestion: project(row, new Set()) });
}

export async function routeSuggestions(request, env, ctx, { previous, page, client, style }) {
  const url = new URL(request.url), path = url.pathname;
  const flags = {
    school: env.CLASSROOM_PLANS_ENABLED === '1' && env.CLASSROOM_SCHOOL_ENABLED === '1',
    teacherBank: env.CLASSROOM_TEACHER_BANK_ENABLED === '1',
    family: env.CLASSROOM_PLANS_ENABLED === '1' && env.CLASSROOM_FAMILY_ENABLED === '1',
    activation: env.CLASSROOM_ACTIVATION_ENABLED === '1',
  };
  const assets = {
    [pagePath]: [withUnifiedShell(page, {
      header: { active: '/suggestions', mode: 'public', skipTarget: '#suggestions-main' },
      footer: true,
      flags,
    }), 'text/html; charset=utf-8'],
    '/suggestions.js': [client, 'application/javascript; charset=utf-8'],
    '/suggestions.css': [style, 'text/css; charset=utf-8'],
  };
  const asset = Object.hasOwn(assets, path) ? assets[path] : null;
  if (!asset && path !== apiPrefix && !path.startsWith(apiPrefix + '/')) return null;
  try {
    if (asset) {
      if (!['GET', 'HEAD'].includes(request.method)) return json({ error: 'method_not_allowed' }, 405, { Allow: 'GET, HEAD' });
      const extra = {};
      if (path === pagePath && !/^[a-f0-9]{32}$/.test(readCookie(request, voterCookie))) {
        const secure = url.protocol === 'https:' ? '; Secure' : '';
        extra['Set-Cookie'] = `${voterCookie}=${randomId()}; Path=/; Max-Age=15552000; HttpOnly; SameSite=Lax${secure}`;
      }
      return new Response(request.method === 'HEAD' ? null : asset[0], {
        headers: { ...publicHeaders, ...extra, 'Content-Type': asset[1], 'Content-Security-Policy': pageCsp },
      });
    }
    if (!env.DB || !await schemaReady(env.DB)) fail(503, 'suggestions_not_ready');
    const actor = await resolveActor(request, env, ctx, previous);
    if (path === apiPrefix) {
      if (request.method === 'GET') return await listSuggestions(env, url, actor);
      if (request.method === 'POST') return await createSuggestion(request, env, actor);
      return json({ error: 'method_not_allowed' }, 405, { Allow: 'GET, POST' });
    }
    const vote = path.match(/^\/api\/suggestions\/([a-f0-9]{32})\/vote$/);
    if (vote) {
      if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { Allow: 'POST' });
      return await toggleVote(request, env, actor, vote[1]);
    }
    const item = path.match(/^\/api\/suggestions\/([a-f0-9]{32})$/);
    if (item) {
      if (request.method !== 'PATCH') return json({ error: 'method_not_allowed' }, 405, { Allow: 'PATCH' });
      return await moderate(request, env, actor, item[1]);
    }
    fail(404, 'not_found');
  } catch (error) {
    if (error instanceof ClassroomRequestError) return json({ error: error.code }, error.status);
    console.error(JSON.stringify({ event: 'suggestions-error', path }));
    return json({ error: 'suggestions_unavailable' }, 503);
  }
}
