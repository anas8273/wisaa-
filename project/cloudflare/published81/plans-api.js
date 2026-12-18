import {
  CLASSROOM_DB_NOW,
  ClassroomRequestError,
  assertClassroomWrite,
  classroomDigest,
  classroomJsonInput,
  classroomSessionWhere,
  isClassroomId,
  readClassroomAccount,
  requireClassroomOrigin,
} from './classroom-account.mjs';
import { withUnifiedShell } from './nafs-shell.mjs';

export const PLAN_DB_NOW = CLASSROOM_DB_NOW;
const day = 86400000;
const seatLimits = {family: 10, school: 200};
const pathPrefix = '/api/classroom/plans';
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};
const json = (body, status = 200) => Response.json(body, {status, headers});
const fail = (status, code) => {throw new ClassroomRequestError(status, code);};

export function activePlanWhere(alias) {
  return alias + '.starts_at<=' + PLAN_DB_NOW + ' AND ' + alias + '.expires_at>' + PLAN_DB_NOW +
    ' AND (' + alias + '.cancel_at IS NULL OR ' + alias + '.cancel_at>' + PLAN_DB_NOW + ')';
}

// References are static SQL aliases passed by the calling code.
export function schoolTeacherAccessWhere(teacherColumn) {
  return schoolTeacherExpiration(teacherColumn) + '>' + PLAN_DB_NOW;
}

export function schoolTeacherExpiration(teacherColumn) {
  return "COALESCE((SELECT MIN(paid_plan.expires_at,COALESCE(paid_plan.cancel_at,paid_plan.expires_at)) FROM nafs_school_members paid_member JOIN classroom_plans paid_plan ON paid_plan.scope_type='school' AND paid_plan.scope_id=paid_member.school_id WHERE paid_member.teacher_id=" +
    teacherColumn + " AND paid_member.role='teacher' AND paid_member.active=1 AND " + activePlanWhere('paid_plan') + '),0)';
}

function planValue(row) {
  return row
    ? {active: row.active === 1, seats: row.seats, startsAt: row.starts_at, expiresAt: row.expires_at, cancelAt: row.cancel_at, version: row.revision}
    : {active: false, seats: 0, startsAt: null, expiresAt: null, cancelAt: null, version: 0};
}

async function readPlan(env, scopeType, scopeId) {
  return env.DB.prepare('SELECT p.*, CASE WHEN ' + activePlanWhere('p') +
    ' THEN 1 ELSE 0 END AS active FROM classroom_plans p WHERE p.scope_type=? AND p.scope_id=?').bind(scopeType, scopeId).first();
}

export async function readPlanAccess(env, scopeType, scopeId) {
  if (env.CLASSROOM_PLANS_ENABLED !== '1') return planValue(null);
  return planValue(await readPlan(env, scopeType, scopeId));
}

async function existingEvent(env, actorId, requestId) {
  return env.DB.prepare('SELECT id,fingerprint,revision FROM classroom_plan_events WHERE actor_id=? AND request_id=?')
    .bind(actorId, requestId).first();
}

function eventResponse(row, fingerprint, reused) {
  if (row.fingerprint !== fingerprint) fail(409, 'request_already_used');
  return json({ok: true, version: row.revision, reused});
}

function planMutation(input, current, now, scopeType) {
  if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 0 || !isClassroomId(input.requestId)) {
    fail(400, 'invalid_plan_request');
  }
  if ((current?.revision || 0) !== input.expectedVersion) fail(409, 'plan_changed');
  if (input.action === 'activate' || input.action === 'renew') {
    if (!Number.isSafeInteger(input.days) || input.days < 1 || input.days > 366 ||
        !Number.isSafeInteger(input.seats) || input.seats < 1 || input.seats > seatLimits[scopeType]) {
      fail(400, 'invalid_plan_limits');
    }
    if (input.action === 'activate' && current?.active) fail(409, 'plan_already_active');
    if (input.action === 'renew' && !current) fail(404, 'plan_not_found');
    const keepCurrent = input.action === 'renew' && current.active === 1;
    return {
      startsAt: keepCurrent ? current.starts_at : now,
      expiresAt: (keepCurrent ? current.expires_at : now) + input.days * day,
      seats: input.seats,
      cancelAt: null,
    };
  }
  if (input.action !== 'cancel_now' && input.action !== 'cancel_at_end') fail(400, 'invalid_plan_action');
  if (!current?.active) fail(409, 'plan_inactive');
  return {
    startsAt: current.starts_at,
    expiresAt: current.expires_at,
    seats: current.seats,
    cancelAt: input.action === 'cancel_now' ? now : current.expires_at,
  };
}

async function applyPlanMutation(request, env, account, scopeType, scopeId, scopeSql) {
  assertClassroomWrite(request, account);
  const input = await classroomJsonInput(request);
  if (!isClassroomId(input.requestId)) fail(400, 'invalid_plan_request');
  const fingerprint = await classroomDigest(JSON.stringify([
    scopeType, scopeId, input.action, input.expectedVersion, input.days ?? null, input.seats ?? null,
  ]));
  const replay = await existingEvent(env, account.teacher.id, input.requestId);
  if (replay) return eventResponse(replay, fingerprint, true);

  const current = await readPlan(env, scopeType, scopeId);
  // Another request may commit between the first event lookup and this read.
  // Recover its receipt before the optimistic revision check rejects it.
  if ((current?.revision || 0) !== input.expectedVersion) {
    const winner = await existingEvent(env, account.teacher.id, input.requestId);
    if (winner) return eventResponse(winner, fingerprint, true);
  }
  const {now} = await env.DB.prepare('SELECT ' + PLAN_DB_NOW + ' AS now').first();
  const mutation = planMutation(input, current, now, scopeType);
  const session = classroomSessionWhere(account);
  const ownerEmail = (env.CLASSROOM_ADMIN_EMAIL || '').trim().toLowerCase();
  const eventId = crypto.randomUUID().replaceAll('-', '');
  // Prevent shrinking a live school plan below its allocated teaching seats.
  // Family redemption enforces capacity, and an existing link remains usable.
  const schoolCapacity = scopeType === 'school' && ['activate', 'renew'].includes(input.action)
    ? " AND (SELECT COUNT(*) FROM nafs_school_members WHERE school_id=? AND role='teacher' AND active=1)<=?"
    : '';
  const writes = await env.DB.batch([
    env.DB.prepare(`INSERT INTO classroom_plan_events
      (id,actor_id,request_id,fingerprint,scope_type,scope_id,revision,starts_at,expires_at,seats,cancel_at,created_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,${PLAN_DB_NOW}
      WHERE ${session.sql} AND EXISTS(SELECT 1 FROM classroom_teachers WHERE id=? AND email=?)
        AND ${scopeSql} AND COALESCE((SELECT revision FROM classroom_plans WHERE scope_type=? AND scope_id=?),0)=?${schoolCapacity}
      ON CONFLICT DO NOTHING RETURNING id,fingerprint,revision`).bind(
      eventId, account.teacher.id, input.requestId, fingerprint, scopeType, scopeId, input.expectedVersion + 1,
      mutation.startsAt, mutation.expiresAt, mutation.seats, mutation.cancelAt,
      ...session.values, account.teacher.id, ownerEmail, scopeId, scopeType, scopeId, input.expectedVersion,
      ...(schoolCapacity ? [scopeId, mutation.seats] : []),
    ),
    env.DB.prepare(`INSERT INTO classroom_plans (scope_type,scope_id,revision,starts_at,expires_at,seats,cancel_at)
      SELECT scope_type,scope_id,revision,starts_at,expires_at,seats,cancel_at FROM classroom_plan_events WHERE id=?
      ON CONFLICT(scope_type,scope_id) DO UPDATE SET revision=excluded.revision,starts_at=excluded.starts_at,
        expires_at=excluded.expires_at,seats=excluded.seats,cancel_at=excluded.cancel_at`).bind(eventId),
  ]);
  const event = writes[0].results[0];
  if (event) return eventResponse(event, fingerprint, false);
  const guarded = await env.DB.prepare('SELECT 1 AS ok WHERE ' + session.sql).bind(...session.values).first();
  if (!guarded) fail(401, 'login_required');
  const winner = await existingEvent(env, account.teacher.id, input.requestId);
  if (winner) return eventResponse(winner, fingerprint, true);
  fail(409, 'plan_changed_or_seats_in_use');
}

export async function routePlans(request, env, ctx, {previous, page}) {
  const path = new URL(request.url).pathname;
  const isPage = path === '/plans';
  if (!isPage && path !== pathPrefix && !path.startsWith(pathPrefix + '/')) return null;
  if (env.CLASSROOM_PLANS_ENABLED !== '1') return json({error: 'not_found'}, 404);
  try {
    requireClassroomOrigin(request, env);
    if (isPage) {
      if (!['GET', 'HEAD'].includes(request.method)) return json({error: 'method_not_allowed'}, 405);
      const html = withUnifiedShell(page, {
        header: {active: '/plans', mode: 'admin', skipTarget: '#main-content', navLabel: 'تنقل الإدارة'},
        footer: true,
        flags: {
          school: env.CLASSROOM_PLANS_ENABLED === '1' && env.CLASSROOM_SCHOOL_ENABLED === '1',
          teacherBank: env.CLASSROOM_TEACHER_BANK_ENABLED === '1',
          family: env.CLASSROOM_PLANS_ENABLED === '1' && env.CLASSROOM_FAMILY_ENABLED === '1',
          activation: env.CLASSROOM_ACTIVATION_ENABLED === '1',
        },
      });
      return new Response(request.method === 'HEAD' ? null : html, {headers: {
        ...headers,
        'Content-Type': 'text/html; charset=utf-8',
        'X-Frame-Options': 'DENY',
        'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      }});
    }
    const account = await readClassroomAccount(request, env, ctx, previous);
    if (account.teacher.admin !== true) fail(403, 'admin_required');
    if (path === pathPrefix && request.method === 'GET') return json({csrf: account.csrf});
    const target = path.slice(pathPrefix.length + 1).split('/');
    const [scopeType, scopeId] = target;
    if (target.length !== 2 || !Object.hasOwn(seatLimits, scopeType) || !isClassroomId(scopeId)) fail(404, 'plan_target_not_found');
    if (scopeType === 'school' && env.CLASSROOM_SCHOOL_ENABLED !== '1' ||
        scopeType === 'family' && env.CLASSROOM_FAMILY_ENABLED !== '1') fail(404, 'plan_target_not_found');
    const scopeSql = scopeType === 'school'
      ? 'EXISTS(SELECT 1 FROM nafs_schools WHERE id=?)'
      : 'EXISTS(SELECT 1 FROM classroom_teachers WHERE id=?)';
    if (!(await env.DB.prepare('SELECT 1 AS ok WHERE ' + scopeSql).bind(scopeId).first())) fail(404, 'plan_target_not_found');
    if (request.method === 'GET') return json(await readPlanAccess(env, scopeType, scopeId));
    if (request.method === 'PUT') return await applyPlanMutation(request, env, account, scopeType, scopeId, scopeSql);
    return json({error: 'method_not_allowed'}, 405);
  } catch (error) {
    return error instanceof ClassroomRequestError ? json({error: error.code}, error.status) : json({error: 'plans_unavailable'}, 503);
  }
}
