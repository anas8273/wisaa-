import {teacherAccessExpiration} from './teacher-access-sql.mjs';
import {
 ClassroomRequestError, assertClassroomWrite, classroomDigest, classroomJsonInput,
 classroomSessionWhere, isClassroomId, readClassroomAccount, requireClassroomOrigin,
} from './classroom-account.mjs';
import {PLAN_DB_NOW as nowSql, activePlanWhere, readPlanAccess, schoolTeacherAccessWhere} from './plans-api.js';
import {withUnifiedShell} from './nafs-shell.mjs';

const prefix = '/api/classroom/family';
const invitePattern = /^[a-f0-9]{64}$/;
const day = 86400000;
const headers = {
 'Cache-Control': 'private, no-store',
 'Referrer-Policy': 'no-referrer',
 'X-Content-Type-Options': 'nosniff',
 'X-Robots-Tag': 'noindex, nofollow, noarchive',
};
const familyPage = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>متابعة الأسرة | نافس</title><link rel="preload" href="/fonts/arabic-400.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/fonts/arabic-700.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/classroom.css"><script defer src="/family.js?v=1"></script></head>
<body>
<main id="familyWorkspace" tabindex="-1"><h1>متابعة الأسرة</h1><p id="familyStatus" role="status">جارٍ التحقق من الحساب…</p><div id="familyContent"></div></main></body></html>`;

const fail = (status, code) => { throw new ClassroomRequestError(status, code); };
const json = (body, status = 200, extra = {}) => Response.json(body, {status, headers: {...headers, ...extra}});
const bytesHex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const random = size => bytesHex(crypto.getRandomValues(new Uint8Array(size)));
const recipientCode = async id => (await classroomDigest('nafs-family-recipient-v1:' + id)).slice(0, 32);
const recipientHash = code => classroomDigest('nafs-family-pairing-v1:' + code);
const invitationHash = token => classroomDigest('nafs-family-invite-v1:' + token);

function teacherEntitlement(env) {
 const school = env.CLASSROOM_SCHOOL_ENABLED === '1' ? ' OR ' + schoolTeacherAccessWhere('t.id') : '';
 return `EXISTS (
 SELECT 1 FROM classroom_teachers t LEFT JOIN classroom_access ca ON ca.email=t.email
 LEFT JOIN classroom_trial_tests trial ON trial.teacher_id=t.id
 WHERE t.id=a.teacher_id AND (t.email=? OR ${teacherAccessExpiration('t','ca')}>${nowSql} OR trial.assignment_id=a.id${school})
 )`;
}
const liveLink = alias => `${alias}.revoked_at IS NULL AND ${alias}.access_expires_at>${nowSql}`;
const activePlan = `p.scope_type='family' AND p.scope_id=l.guardian_id AND ${activePlanWhere('p')}`;
const admittedLink = `(
 SELECT COUNT(*) FROM classroom_family_links prior
 WHERE prior.guardian_id=l.guardian_id AND ${liveLink('prior')}
 AND (prior.claimed_at<l.claimed_at OR (prior.claimed_at=l.claimed_at AND prior.id<l.id))
)<p.seats`;

async function body(request, keys) {
 const data = await classroomJsonInput(request);
 if (Object.keys(data).length !== keys.length || !keys.every(key => Object.hasOwn(data, key))) fail(400, 'invalid_family_request');
 return data;
}

async function throttle(db, user, operation) {
 const now = Math.floor(Date.now() / 1000), interval = 600;
 const bucket = Math.floor(now / interval);
 const key = await classroomDigest('nafs-family:' + operation + ':' + user.id + ':' + bucket);
 const row = await db.prepare(`INSERT INTO classroom_limits(key,count,expires_at) VALUES (?,1,?)
 ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count`).bind(key, (bucket + 2) * interval).first();
 if (row.count > 30) fail(429, 'too_many_attempts');
}

async function issue(request, env, origin, user) {
 const input = await body(request, ['assignmentId','studentId','recipientCode','relationshipConfirmed']);
 if (!isClassroomId(input.assignmentId) || !isClassroomId(input.studentId) ||
     !isClassroomId(input.recipientCode) || input.relationshipConfirmed !== true) fail(400, 'invalid_family_request');
 await throttle(env.DB, user, 'issue');
 const id = random(16), token = random(32);
 const hash = await recipientHash(input.recipientCode);
 const invited = await env.DB.prepare(`INSERT INTO classroom_family_links
 (id,student_id,teacher_id,recipient_hash,invitation_hash,confirmed_at,invite_expires_at)
 SELECT ?,s.id,a.teacher_id,?,?,${nowSql},${nowSql}+?
 FROM classroom_students s JOIN classroom_assignments a ON a.id=s.assignment_id
 WHERE a.id=? AND s.id=? AND a.teacher_id=? AND a.archived=0 AND ${user.session.sql} AND ${teacherEntitlement(env)}
 AND NOT EXISTS (SELECT 1 FROM classroom_family_links prior WHERE prior.student_id=s.id AND prior.recipient_hash=?
  AND prior.revoked_at IS NULL AND (prior.access_expires_at>${nowSql} OR (prior.claimed_at IS NULL AND prior.invite_expires_at>${nowSql})))
 RETURNING id,invite_expires_at`).bind(
  id, hash, await invitationHash(token), 2 * day, input.assignmentId, input.studentId, user.id,
  ...user.session.values, (env.CLASSROOM_ADMIN_EMAIL || '').trim().toLowerCase(), hash
 ).first();
 if (!invited) fail(409, 'family_invitation_unavailable');
 return json({id: invited.id, expiresAt: invited.invite_expires_at, url: origin + '/family#invite/' + token}, 201);
}

async function invitations(env, user, url) {
 const assignmentId = url.searchParams.get('assignment');
 const offset = url.searchParams.get('offset') ?? '0';
 if ((assignmentId !== null && !isClassroomId(assignmentId)) || !/^\d{1,6}$/.test(offset)) fail(400, 'invalid_family_request');
 if (assignmentId !== null) {
  const owned = await env.DB.prepare(`SELECT a.id FROM classroom_assignments a WHERE a.id=? AND a.teacher_id=? AND ${user.session.sql}`)
   .bind(assignmentId, user.id, ...user.session.values).first();
  if (!owned) fail(404, 'family_invitation_unavailable');
 }
 const rows = await env.DB.prepare(`SELECT l.id,l.student_id,s.name,a.subject,l.invite_expires_at,l.claimed_at,l.access_expires_at,
 CASE WHEN ${teacherEntitlement(env)} THEN 1 ELSE 0 END AS can_view
 FROM classroom_family_links l JOIN classroom_students s ON s.id=l.student_id
 JOIN classroom_assignments a ON a.id=s.assignment_id AND a.teacher_id=l.teacher_id
 WHERE l.teacher_id=? AND ${user.session.sql} AND l.revoked_at IS NULL
 ${assignmentId !== null ? 'AND a.id=?' : ''}
 AND (l.access_expires_at>${nowSql} OR (l.claimed_at IS NULL AND l.invite_expires_at>${nowSql}))
 ORDER BY l.confirmed_at DESC,l.id LIMIT 51 OFFSET ?`).bind(
  (env.CLASSROOM_ADMIN_EMAIL || '').trim().toLowerCase(), user.id, ...user.session.values,
  ...(assignmentId === null ? [] : [assignmentId]), Number(offset)
 ).all();
 return json({
  invitations: rows.results.slice(0,50).map(row => ({
   id: row.id, ...(row.can_view ? {studentId: row.student_id, student: firstName(row.name), subject: row.subject} : {}),
   state: row.claimed_at === null ? 'pending' : 'linked', expiresAt: row.access_expires_at ?? row.invite_expires_at,
  })),
  nextOffset: rows.results.length > 50 ? Number(offset) + 50 : null,
 });
}

async function claim(request, env, user) {
 const {token} = await body(request, ['token']);
 if (typeof token !== 'string' || !invitePattern.test(token)) fail(400, 'invalid_family_request');
 await throttle(env.DB, user, 'claim');
 if (!(await readPlanAccess(env, 'family', user.id)).active) fail(403, 'family_plan_required');
 const result = await env.DB.prepare(`UPDATE classroom_family_links AS l
 SET guardian_id=?,claimed_at=${nowSql},access_expires_at=${nowSql}+?
 WHERE l.invitation_hash=? AND l.recipient_hash=? AND l.guardian_id IS NULL
 AND l.revoked_at IS NULL AND l.invite_expires_at>${nowSql} AND ${user.session.sql}
 AND EXISTS (SELECT 1 FROM classroom_students s JOIN classroom_assignments a ON a.id=s.assignment_id
  WHERE s.id=l.student_id AND a.teacher_id=l.teacher_id AND a.archived=0)
 AND EXISTS (SELECT 1 FROM classroom_plans p WHERE p.scope_type='family' AND p.scope_id=? AND ${activePlanWhere('p')}
  AND (SELECT COUNT(*) FROM classroom_family_links live WHERE live.guardian_id=p.scope_id AND ${liveLink('live')})<p.seats)
 RETURNING id,access_expires_at`).bind(
  user.id, 30 * day, await invitationHash(token), await recipientHash(await recipientCode(user.id)),
  ...user.session.values, user.id
 ).first();
 if (!result) fail(409, 'family_claim_unavailable');
 return json({id: result.id, expiresAt: result.access_expires_at}, 201);
}

async function revoke(db, user, id, actorColumn) {
 const result = await db.prepare(`UPDATE classroom_family_links
 SET revoked_at=COALESCE(revoked_at,${nowSql}) WHERE id=? AND ${actorColumn}=? AND ${user.session.sql} RETURNING id`)
  .bind(id, user.id, ...user.session.values).first();
 if (!result) fail(404, 'family_link_unavailable');
 return json({ok: true});
}

const firstName = name => name.trim().split(/\s+/)[0];
function projectReport(row) {
 const final = row.submitted_at !== null;
 return {
  id: row.id,
  student: firstName(row.student_name),
  grade: row.grade,
  subject: row.subject,
  assignedAt: row.created_at,
  dueAt: row.due_at,
  closed: !!row.closed || (row.due_at !== null && row.due_at <= Date.now()),
  submittedAt: row.submitted_at,
  score: final ? row.score : null,
  total: final ? row.total : null,
  expiresAt: row.access_expires_at,
 };
}

function skillsFor(snapshot, answers) {
 const skills = new Map();
 for (const question of snapshot.questions || []) {
  const key = JSON.stringify([question.group, question.skill]);
  if (!skills.has(key)) skills.set(key, {skill: question.skill, correct: 0, total: 0});
  const skill = skills.get(key);
  skill.total++;
  if (answers[question.id]?.choice === question.correct) skill.correct++;
 }
 return [...skills.values()].sort((a, b) => (a.correct / a.total) - (b.correct / b.total) || a.skill.localeCompare(b.skill, 'ar'));
}

const reportFields = `l.id,l.access_expires_at,s.name AS student_name,
 a.grade,a.subject,a.created_at,a.due_at,a.closed,z.submitted_at,z.score,z.total`;
const reportSource = `FROM classroom_family_links l
 JOIN classroom_students s ON s.id=l.student_id
 JOIN classroom_assignments a ON a.id=s.assignment_id AND a.teacher_id=l.teacher_id
 JOIN classroom_plans p ON ${activePlan}
 LEFT JOIN classroom_submissions z ON z.student_id=s.id`;
const reportGuard = user => `l.guardian_id=? AND ${liveLink('l')} AND a.archived=0 AND ${admittedLink} AND ${user.session.sql}`;

async function linkedReports(db, user) {
 const rows = await db.batch([
  db.prepare(`SELECT l.id,l.claimed_at,l.access_expires_at
   FROM classroom_family_links l WHERE l.guardian_id=? AND ${liveLink('l')} AND ${user.session.sql}
   ORDER BY l.claimed_at DESC,l.id`).bind(user.id, ...user.session.values),
  db.prepare(`SELECT ${reportFields} ${reportSource} WHERE ${reportGuard(user)} ORDER BY a.created_at DESC,l.id`)
   .bind(user.id, ...user.session.values),
 ]);
 return json({
  links: rows[0].results.map(row => ({id: row.id, claimedAt: row.claimed_at, expiresAt: row.access_expires_at})),
  reports: rows[1].results.map(projectReport),
 });
}

async function report(db, user, id) {
 const row = await db.prepare(`SELECT ${reportFields},a.snapshot,z.answers ${reportSource}
  WHERE l.id=? AND ${reportGuard(user)}`).bind(id, user.id, ...user.session.values).first();
 if (!row) fail(404, 'family_link_unavailable');
 const result = projectReport(row);
 const skills = result.submittedAt === null ? [] : skillsFor(JSON.parse(row.snapshot), JSON.parse(row.answers || '{}'));
 return json({report: {...result, skills}});
}

async function familyAccount(env, user) {
 const preferences = await env.DB.prepare(`SELECT due_alerts FROM classroom_family_preferences
  WHERE guardian_id=? AND ${user.session.sql}`).bind(user.id, ...user.session.values).first();
 const plan = await readPlanAccess(env, 'family', user.id);
 return json({planReference: user.id, csrf: user.csrf, recipientCode: await recipientCode(user.id), plan, dueAlerts: preferences?.due_alerts === 1});
}

async function updatePreferences(request, db, user) {
 const {dueAlerts} = await body(request, ['dueAlerts']);
 if (typeof dueAlerts !== 'boolean') fail(400, 'invalid_family_request');
 const changed = await db.prepare(`INSERT INTO classroom_family_preferences(guardian_id,due_alerts)
 SELECT ?,? WHERE ${user.session.sql} ON CONFLICT(guardian_id) DO UPDATE SET due_alerts=excluded.due_alerts
 RETURNING due_alerts`).bind(user.id, Number(dueAlerts), ...user.session.values).first();
 if (!changed) fail(401, 'login_required');
 return json({dueAlerts: changed.due_alerts === 1});
}

/** A family invitation confers no classroom permissions. A claimed link and an
 * active family entitlement authorize only the selected student's projection. */
export async function familyRoute(request, env, ctx, {previous, client}) {
 const url = new URL(request.url), path = url.pathname;
 if (path !== '/family' && path !== '/family.js' && !path.startsWith(prefix + '/')) return null;
 if (env.CLASSROOM_FAMILY_ENABLED !== '1' || env.CLASSROOM_PLANS_ENABLED !== '1') return json({error:'not_found'}, 404);
 let origin;
 try { origin = requireClassroomOrigin(request, env); } catch (error) { return json({error:error.code}, error.status); }
 if (path === '/family' || path === '/family.js') {
  if (!['GET','HEAD'].includes(request.method)) return json({error:'method_not_allowed'}, 405, {Allow:'GET, HEAD'});
  const type = path === '/family' ? 'text/html; charset=utf-8' : 'application/javascript; charset=utf-8';
  const html = path === '/family' ? withUnifiedShell(familyPage, {
   header: { active: '/family', mode: 'public', skipTarget: '#familyWorkspace', navLabel: 'متابعة الأسرة', extraLinks: [['/family', 'متابعة الأسرة']] },
   footer: true,
   flags: {
    school: env.CLASSROOM_PLANS_ENABLED === '1' && env.CLASSROOM_SCHOOL_ENABLED === '1',
    teacherBank: env.CLASSROOM_TEACHER_BANK_ENABLED === '1',
    family: env.CLASSROOM_PLANS_ENABLED === '1' && env.CLASSROOM_FAMILY_ENABLED === '1',
    activation: env.CLASSROOM_ACTIVATION_ENABLED === '1',
   },
  }) : client;
  return new Response(request.method === 'HEAD' ? null : html, {headers: {
   ...headers, 'Content-Type': type, 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  }});
 }
 const route = path.slice(prefix.length);
 const item = route.match(/^\/(links|invitations)\/([a-f0-9]{32})$/);
 const methods = item ? (item[1] === 'links' ? 'GET, DELETE' : 'DELETE') : {
  '/me':'GET', '/claim':'POST', '/links':'GET', '/invitations':'GET, POST', '/preferences':'PATCH',
 }[route];
 if (!methods) return json({error:'not_found'}, 404);
 if (!methods.split(', ').includes(request.method)) return json({error:'method_not_allowed'}, 405, {Allow: methods});
 try {
  if (!env.DB || !previous?.fetch) fail(503, 'family_unavailable');
  const auth = await readClassroomAccount(request, env, ctx, previous);
  if (request.method !== 'GET') assertClassroomWrite(request, auth);
  const user = {id: auth.teacher.id, csrf: auth.csrf, session: classroomSessionWhere(auth)};
  if (item) {
   if (request.method === 'GET') return await report(env.DB, user, item[2]);
   return await revoke(env.DB, user, item[2], item[1] === 'links' ? 'guardian_id' : 'teacher_id');
  }
  if (route === '/me') return await familyAccount(env, user);
  if (route === '/links') return await linkedReports(env.DB, user);
  if (route === '/claim') return await claim(request, env, user);
  if (route === '/preferences') return await updatePreferences(request, env.DB, user);
  return request.method === 'POST' ? await issue(request, env, origin, user) : await invitations(env, user, url);
 } catch (error) {
  return json({error: error instanceof ClassroomRequestError ? error.code : 'family_unavailable'}, error instanceof ClassroomRequestError ? error.status : 503);
 }
}
