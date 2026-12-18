import {parse} from 'acorn';
import {createHash} from 'node:crypto';

const sha = value => createHash('sha256').update(value).digest('hex');

function once(source, before, after, label) {
  if (source.split(before).length !== 2) throw Error('content_review_write_boundary_changed:' + label);
  return source.replace(before, () => after);
}

const helpers = String.raw`
const CONTENT_REVIEW_DB_NOW81 = "CAST(unixepoch('subsec')*1000 AS INTEGER)";
function contentReviewToken81(request) {
  const tokens = (request.headers.get("Cookie") || "").split(";").map((part) => part.trim()).filter((part) => part.startsWith("__Host-nafs_teacher="));
  const token = tokens.length === 1 ? tokens[0].slice("__Host-nafs_teacher=".length) : "";
  if (!/^[a-f0-9]{64}$/.test(token)) fail(401, "login_required");
  return token;
}
async function contentReviewGuard81(request, env, member, { admin = false } = {}) {
  const tokenHash = await hash(contentReviewToken81(request));
  let sql = "EXISTS(SELECT 1 FROM classroom_sessions content_review_session WHERE content_review_session.token_hash=? AND content_review_session.teacher_id=? AND content_review_session.csrf=? AND content_review_session.expires_at>" + CONTENT_REVIEW_DB_NOW81 + ")";
  const values = [tokenHash, member.id, member.csrf];
  if (admin) {
    const adminEmail = (env.CLASSROOM_ADMIN_EMAIL || "").trim().toLowerCase();
    if (!adminEmail || member.admin !== true) fail(403, "owner_required");
    sql += " AND EXISTS(SELECT 1 FROM classroom_teachers content_review_actor WHERE content_review_actor.id=? AND LOWER(TRIM(content_review_actor.email))=?)";
    values.push(member.id, adminEmail);
  }
  return { sql, values, tokenHash };
}
async function assertContentReviewActor81(request, env, member, { admin = false } = {}) {
  const tokenHash = await hash(contentReviewToken81(request));
  const row = await env.DB.prepare("SELECT content_review_session.csrf, content_review_actor.email FROM classroom_sessions content_review_session JOIN classroom_teachers content_review_actor ON content_review_actor.id=content_review_session.teacher_id WHERE content_review_session.token_hash=? AND content_review_session.teacher_id=? AND content_review_session.expires_at>" + CONTENT_REVIEW_DB_NOW81).bind(tokenHash, member.id).first();
  if (!row) fail(401, "login_required");
  if (row.csrf !== member.csrf) fail(403, "csrf_rejected");
  if (admin) {
    const adminEmail = (env.CLASSROOM_ADMIN_EMAIL || "").trim().toLowerCase();
    if (!adminEmail || member.admin !== true || (row.email || "").trim().toLowerCase() !== adminEmail) fail(403, "owner_required");
  }
  return row;
}
`;

/** Add statement-time session, CSRF, database-clock, and admin-identity
 * authorization to content-review mutations outside the modules/ tree. */
export function patchContentReviewModule(source) {
  let code = source.replace(/\r\n/g, '\n');

  code = once(
    code,
    `async function rate(env,value,max,window){const bucket=Math.floor(Date.now()/1000/window),key=await hash('content-review|'+value+'|'+bucket);const row=await env.DB.prepare('INSERT INTO classroom_limits(key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(key,(bucket+2)*window).first();if((row?.count||0)>max)fail(429,'too_many_attempts');}`,
    helpers.trimStart() +
      `async function rate(env,value,max,window,guard,request,member){const bucket=Math.floor(Date.now()/1000/window),key=await hash('content-review|'+value+'|'+bucket);const row=await env.DB.prepare('INSERT INTO classroom_limits(key,count,expires_at) SELECT ?,1,? WHERE '+guard.sql+' ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(key,(bucket+2)*window,...guard.values).first();if(!row)await assertContentReviewActor81(request,env,member);if((row?.count||0)>max)fail(429,'too_many_attempts');}`,
    'rate-helper'
  );

  code = once(
    code,
    `    if (path === "/issues" && method === "POST") {\n      writeAccess(request, env);`,
    `    if (path === "/issues" && method === "POST") {\n      writeAccess(request, env);\n      const issueGuard81 = await contentReviewGuard81(request, env, member);`,
    'issue-post-guard'
  );

  code = once(
    code,
    `      const prior = await env.DB.prepare("SELECT question_id,category,detail FROM nafs_content_issues WHERE id=?").bind(receipt).first();
      if (prior) {
        if (prior.question_id !== id || prior.category !== category || prior.detail !== detail) fail(409, "content_issue_changed");
        return json({ ok: true, receipt, reused: true });
      }
      await rate(env, "content-issue:" + member.id, 10, 3600);
      await rate(env, "content-issue:shared", 1e3, 3600);
      await env.DB.prepare("INSERT INTO nafs_content_issues(id,question_id,category,detail,status,created_at) VALUES (?,?,?,?,'open',?) ON CONFLICT(id) DO NOTHING").bind(receipt, id, category, detail, Date.now()).run();
      const saved = await env.DB.prepare("SELECT question_id,category,detail FROM nafs_content_issues WHERE id=?").bind(receipt).first();
      if (!saved || saved.question_id !== id || saved.category !== category || saved.detail !== detail) fail(409, "content_issue_changed");
      return json({ ok: true, receipt }, 201);`,
    `      const prior = await env.DB.prepare("SELECT question_id,category,detail FROM nafs_content_issues WHERE id=?").bind(receipt).first();
      if (prior) {
        await assertContentReviewActor81(request, env, member);
        if (prior.question_id !== id || prior.category !== category || prior.detail !== detail) fail(409, "content_issue_changed");
        return json({ ok: true, receipt, reused: true });
      }
      await rate(env, "content-issue:" + member.id, 10, 3600, issueGuard81, request, member);
      await rate(env, "content-issue:shared", 1e3, 3600, issueGuard81, request, member);
      const inserted = await env.DB.prepare("INSERT INTO nafs_content_issues(id,question_id,category,detail,status,created_at) SELECT ?,?,?,?,'open',? WHERE " + issueGuard81.sql + " ON CONFLICT(id) DO NOTHING RETURNING id").bind(receipt, id, category, detail, Date.now(), ...issueGuard81.values).first();
      const saved = await env.DB.prepare("SELECT question_id,category,detail FROM nafs_content_issues WHERE id=?").bind(receipt).first();
      if (!inserted) await assertContentReviewActor81(request, env, member);
      if (!saved || saved.question_id !== id || saved.category !== category || saved.detail !== detail) fail(409, "content_issue_changed");
      return json({ ok: true, receipt }, 201);`,
    'issue-post-write'
  );

  code = once(
    code,
    `    if (path === "/issues" && method === "PUT") {
      writeAccess(request, env);
      const value = await body(request);
      if (!own(value, ["id", "status"]) || typeof value.id !== "string" || !/^[a-f0-9]{32}$/.test(value.id) || !["open", "resolved"].includes(String(value.status))) fail(400, "invalid_content_issue");
      const row = await env.DB.prepare("UPDATE nafs_content_issues SET status=? WHERE id=? RETURNING id").bind(value.status, value.id).first();
      if (!row) fail(404, "content_issue_not_found");
      return json({ ok: true });
    }`,
    `    if (path === "/issues" && method === "PUT") {
      writeAccess(request, env);
      const issueAdminGuard81 = await contentReviewGuard81(request, env, member, { admin: true });
      const value = await body(request);
      if (!own(value, ["id", "status"]) || typeof value.id !== "string" || !/^[a-f0-9]{32}$/.test(value.id) || !["open", "resolved"].includes(String(value.status))) fail(400, "invalid_content_issue");
      const row = await env.DB.prepare("UPDATE nafs_content_issues SET status=? WHERE id=? AND " + issueAdminGuard81.sql + " RETURNING id").bind(value.status, value.id, ...issueAdminGuard81.values).first();
      if (!row) {
        await assertContentReviewActor81(request, env, member, { admin: true });
        fail(404, "content_issue_not_found");
      }
      return json({ ok: true });
    }`,
    'issue-put-write'
  );

  code = once(
    code,
    `    if (path === "" && method === "PUT") {\n      writeAccess(request, env);`,
    `    if (path === "" && method === "PUT") {\n      writeAccess(request, env);\n      const reviewAdminGuard81 = await contentReviewGuard81(request, env, member, { admin: true });`,
    'review-put-guard'
  );

  code = once(
    code,
    `      const now = Date.now(), revision = Number(value.revision) + 1;
      const statements = [
        env.DB.prepare("INSERT INTO nafs_content_reviews(question_id,status,proposal,notes,subject_reviewer,language_reviewer,subject_reviewed_at,language_reviewed_at,withdrawn,revision,updated_by,updated_at) VALUES (?,?,?,?,?,?,?,?,?,1,?,?) ON CONFLICT(question_id) DO UPDATE SET status=excluded.status,proposal=excluded.proposal,notes=excluded.notes,subject_reviewer=excluded.subject_reviewer,language_reviewer=excluded.language_reviewer,subject_reviewed_at=excluded.subject_reviewed_at,language_reviewed_at=excluded.language_reviewed_at,withdrawn=excluded.withdrawn,revision=nafs_content_reviews.revision+1,updated_by=excluded.updated_by,updated_at=excluded.updated_at WHERE nafs_content_reviews.revision=? RETURNING revision").bind(id, status, proposal, notes, subjectReviewer, languageReviewer, subjectAt, languageAt, value.withdrawn ? 1 : 0, member.id, now, value.revision),
        env.DB.prepare("INSERT OR IGNORE INTO nafs_content_review_events(id,question_id,revision,status,proposal,notes,subject_reviewer,language_reviewer,subject_reviewed_at,language_reviewed_at,withdrawn,actor_id,created_at) SELECT ?,question_id,revision,status,proposal,notes,subject_reviewer,language_reviewer,subject_reviewed_at,language_reviewed_at,withdrawn,?,? FROM nafs_content_reviews WHERE question_id=? AND revision=? AND updated_by=? AND updated_at=?").bind(random(16), member.id, now, id, revision, member.id, now)
      ];
      const result = await env.DB.batch(statements);
      if (!result[0].results.length) fail(409, "content_review_changed");
      return json({ ok: true, revision, status, withdrawn: value.withdrawn });`,
    `      const now = Date.now(), revision = Number(value.revision) + 1;
      const statements = [
        env.DB.prepare("INSERT INTO nafs_content_reviews(question_id,status,proposal,notes,subject_reviewer,language_reviewer,subject_reviewed_at,language_reviewed_at,withdrawn,revision,updated_by,updated_at) SELECT ?,?,?,?,?,?,?,?,?,1,?,? WHERE " + reviewAdminGuard81.sql + " ON CONFLICT(question_id) DO UPDATE SET status=excluded.status,proposal=excluded.proposal,notes=excluded.notes,subject_reviewer=excluded.subject_reviewer,language_reviewer=excluded.language_reviewer,subject_reviewed_at=excluded.subject_reviewed_at,language_reviewed_at=excluded.language_reviewed_at,withdrawn=excluded.withdrawn,revision=nafs_content_reviews.revision+1,updated_by=excluded.updated_by,updated_at=excluded.updated_at WHERE nafs_content_reviews.revision=? RETURNING revision").bind(id, status, proposal, notes, subjectReviewer, languageReviewer, subjectAt, languageAt, value.withdrawn ? 1 : 0, member.id, now, ...reviewAdminGuard81.values, value.revision),
        env.DB.prepare("INSERT OR IGNORE INTO nafs_content_review_events(id,question_id,revision,status,proposal,notes,subject_reviewer,language_reviewer,subject_reviewed_at,language_reviewed_at,withdrawn,actor_id,created_at) SELECT ?,question_id,revision,status,proposal,notes,subject_reviewer,language_reviewer,subject_reviewed_at,language_reviewed_at,withdrawn,?,? FROM nafs_content_reviews WHERE question_id=? AND revision=? AND updated_by=? AND updated_at=? AND " + reviewAdminGuard81.sql).bind(random(16), member.id, now, id, revision, member.id, now, ...reviewAdminGuard81.values)
      ];
      const result = await env.DB.batch(statements);
      if (!result[0].results.length || !(result[1]?.meta?.changes > 0)) {
        await assertContentReviewActor81(request, env, member, { admin: true });
        fail(409, "content_review_changed");
      }
      return json({ ok: true, revision, status, withdrawn: value.withdrawn });`,
    'review-put-write'
  );

  parse(code, { sourceType: 'module', ecmaVersion: 'latest' });

  return {
    code,
    manifest: {
      version: 'content-review-write-integrity-v1',
      inputSha256: sha(source),
      outputSha256: sha(code),
      guarded: [
        'content-issue-rate',
        'content-issue-reuse',
        'content-issue-create',
        'content-issue-status',
        'content-review-upsert',
      ],
      sessionAndCsrfAtWrite: true,
      databaseClockAtWrite: true,
      adminIdentityAtWrite: true,
      originalModuleUnchanged: true,
    },
  };
}
