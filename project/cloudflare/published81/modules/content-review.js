
import {files} from './content-review-assets.js';
const grades={g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'},subjects={math:'الرياضيات',reading:'القراءة',science:'العلوم'};
const origin=env=>env.CLASSROOM_ORIGIN||'https://upgrade-nafes.top';
const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Nafs-Content-Release':'public82-content-v1'}});
class ApiError extends Error{constructor(status,code){super(code);this.status=status;this.code=code;}}
function fail(status,code){throw new ApiError(status,code);}
function sameOrigin(request,env){if(request.headers.get('Origin')!==origin(env)||request.headers.get('Sec-Fetch-Site')==='cross-site')fail(403,'origin_rejected');}
const random=(n=16)=>Array.from(crypto.getRandomValues(new Uint8Array(n)),b=>b.toString(16).padStart(2,'0')).join('');
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
async function body(request){if(!request.headers.get('Content-Type')?.startsWith('application/json'))fail(415,'json_required');if(Number(request.headers.get('Content-Length')||0)>20000)fail(413,'too_large');const reader=request.body?.getReader();if(!reader)fail(400,'invalid_json');let size=0,text='',decoder=new TextDecoder();for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>20000){await reader.cancel();fail(413,'too_large');}text+=decoder.decode(part.value,{stream:true});}text+=decoder.decode();let value;try{value=JSON.parse(text);}catch{fail(400,'invalid_json');}if(!value||typeof value!=='object'||Array.isArray(value))fail(400,'invalid_json');return value;}
async function rate(env,value,max,window){const bucket=Math.floor(Date.now()/1000/window),key=await hash('content-review|'+value+'|'+bucket);const row=await env.DB.prepare('INSERT INTO classroom_limits(key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(key,(bucket+2)*window).first();if((row?.count||0)>max)fail(429,'too_many_attempts');}
async function identity(request,env,ctx,previous){if(new URL(request.url).origin!==origin(env))fail(403,'canonical_origin_required');const response=await previous.fetch(new Request(new URL('/api/classroom/me',request.url),{headers:request.headers}),env,ctx);if(!response.ok)fail(response.status===401?401:503,response.status===401?'login_required':'account_unavailable');const data=await response.json();if(!/^[a-f0-9]{32}$/.test(data.teacher?.id)||typeof data.csrf!=='string'||!data.csrf)fail(401,'login_required');return {...data.teacher,csrf:data.csrf};}
const states = ["draft", "subject", "language", "ready"];
const clean = (value, max) => typeof value === "string" ? value.trim().replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, "").slice(0, max) : "";
const own = (value, keys) => Object.keys(value).every((key) => keys.includes(key));
const publicReview = (row) => ({ questionId: row.question_id, status: row.status, proposal: row.proposal, notes: row.notes, subjectReviewer: row.subject_reviewer, languageReviewer: row.language_reviewer, subjectReviewedAt: row.subject_reviewed_at, languageReviewedAt: row.language_reviewed_at, withdrawn: row.withdrawn === 1, revision: row.revision, updatedAt: row.updated_at });
const emptyReview = (questionId) => ({ questionId, status: "draft", proposal: "", notes: "", subjectReviewer: "", languageReviewer: "", subjectReviewedAt: null, languageReviewedAt: null, withdrawn: false, revision: 0, updatedAt: null });
function writeAccess(request, env) {
  sameOrigin(request, env);
  if (request.headers.get("X-CSRF-Token") !== env.CONTENT_ACTOR?.csrf) fail(403, "csrf_rejected");
}
async function withdrawnQuestionIds(env) {
  const rows = await env.DB.prepare("SELECT question_id FROM nafs_content_reviews WHERE withdrawn=1").all();
  return new Set(rows.results.map((row) => row.question_id));
}
async function assertQuestionsAvailable(env, ids) {
  if (!ids.length) return;
  const withdrawn = await withdrawnQuestionIds(env);
  if (ids.some((id) => withdrawn.has(id))) fail(409, "content_withdrawn");
}
async function route(request, env, ctx, { previous, questions, units }) {
  const url = new URL(request.url), path = url.pathname.slice("/api/content-review".length), method = request.method;
  const asset=files[url.pathname];if(asset){if(!['GET','HEAD'].includes(request.method))return json({error:'method_not_allowed'},405);return new Response(request.method==='HEAD'?null:asset.body,{headers:{'Content-Type':asset.type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex,nofollow',...(asset.type.startsWith('text/html')?{'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}:{})}});}
  if (!/^\/api\/content-review(?:\/|$)/.test(url.pathname)) return null;
 const byId = new Map(questions.map((question) => [question.id, question]));
  const questionInfo = (id) => {
    const q = byId.get(id);
    return q ? { id: q.id, question: q.question, skill: q.skill, group: q.group, grade: q.grade, subject: q.subject, gradeName: grades[q.grade], subjectName: subjects[q.subject] } : null;
  };
  function questionId(value) {
    if (typeof value !== "string" || !byId.has(value)) fail(400, "review_question_not_found");
    return value;
  }
  try {
    if(url.origin!==origin(env))fail(403,'canonical_origin_required');
    if (path === "/flags" && method === "GET") return json({ withdrawnIds: [...await withdrawnQuestionIds(env)], checkedAt: Date.now() });
    const member = await identity(request, env, ctx, previous);
    env = { ...env, CONTENT_ACTOR: member };
    if (path === "/issues" && method === "POST") {
      writeAccess(request, env);
      const value = await body(request);
      if (!own(value, ["questionId", "category", "detail", "requestId"])) fail(400, "invalid_content_issue");
      const id = questionId(value.questionId), category = clean(value.category, 20), detail = clean(value.detail, 800), requestId = clean(value.requestId, 64);
      if (!["wording", "answer", "display", "link", "other"].includes(category) || detail.length < 10 || typeof value.detail !== "string" || value.detail.length > 800 || !/^[a-f0-9]{32}$/.test(requestId)) fail(400, "invalid_content_issue");
      if (/[\w.+-]+@[\w.-]+\.[A-Za-z]{2}|(?:[0-9٠-٩][\s()+-]*){8,}/.test(detail)) fail(400, "content_issue_personal_data");
      const receipt = (await hash("content-issue-v1|" + member.id + "|" + requestId)).slice(0, 32);
      const prior = await env.DB.prepare("SELECT question_id,category,detail FROM nafs_content_issues WHERE id=?").bind(receipt).first();
      if (prior) {
        if (prior.question_id !== id || prior.category !== category || prior.detail !== detail) fail(409, "content_issue_changed");
        return json({ ok: true, receipt, reused: true });
      }
      await rate(env, "content-issue:" + member.id, 10, 3600);
      await rate(env, "content-issue:shared", 1e3, 3600);
      await env.DB.prepare("INSERT INTO nafs_content_issues(id,question_id,category,detail,status,created_at) VALUES (?,?,?,?,'open',?) ON CONFLICT(id) DO NOTHING").bind(receipt, id, category, detail, Date.now()).run();
      const saved = await env.DB.prepare("SELECT question_id,category,detail FROM nafs_content_issues WHERE id=?").bind(receipt).first();
      if (!saved || saved.question_id !== id || saved.category !== category || saved.detail !== detail) fail(409, "content_issue_changed");
      return json({ ok: true, receipt }, 201);
    }
    if (member.admin !== true) fail(403, "owner_required");
    if (path === "/issues" && method === "GET") {
      const status = url.searchParams.get("status") || "open";
      if (!["open", "resolved", "all"].includes(status)) fail(400, "invalid_content_issue");
      const rows = await env.DB.prepare("SELECT id,question_id AS questionId,category,detail,status,created_at AS createdAt FROM nafs_content_issues WHERE (?='all' OR status=?) ORDER BY created_at DESC LIMIT 200").bind(status, status).all();
      return json({ issues: rows.results, limit: 200 });
    }
    if (path === "/issues" && method === "PUT") {
      writeAccess(request, env);
      const value = await body(request);
      if (!own(value, ["id", "status"]) || typeof value.id !== "string" || !/^[a-f0-9]{32}$/.test(value.id) || !["open", "resolved"].includes(String(value.status))) fail(400, "invalid_content_issue");
      const row = await env.DB.prepare("UPDATE nafs_content_issues SET status=? WHERE id=? RETURNING id").bind(value.status, value.id).first();
      if (!row) fail(404, "content_issue_not_found");
      return json({ ok: true });
    }
    if (path === "/export" && method === "GET") {
      const rows = await env.DB.prepare("SELECT question_id,status,proposal,notes,subject_reviewer,language_reviewer,subject_reviewed_at,language_reviewed_at,withdrawn,revision,updated_at FROM nafs_content_reviews ORDER BY question_id").all();
      return json({ format: "nafes-public82-content-review-v1", purpose: "\u0627\u0642\u062A\u0631\u0627\u062D\u0627\u062A \u0648\u0645\u0631\u0627\u062C\u0639\u0627\u062A \u0644\u0644\u0625\u0635\u062F\u0627\u0631 \u0627\u0644\u0642\u0627\u062F\u0645\u061B \u0644\u0627 \u062A\u0639\u062F\u0644 \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631\u0627\u062A \u0623\u0648 \u0627\u0644\u062F\u0631\u062C\u0627\u062A \u0627\u0644\u0633\u0627\u0628\u0642\u0629.", generatedAt: Date.now(), reviews: rows.results.map((row) => ({ ...publicReview(row), question: questionInfo(row.question_id) })) });
    }
    if (path === "" && method === "GET") {
      const id = url.searchParams.get("questionId");
      if (id) {
        questionId(id);
        const row = await env.DB.prepare("SELECT * FROM nafs_content_reviews WHERE question_id=?").bind(id).first();
        return json({ question: questionInfo(id), review: row ? publicReview(row) : emptyReview(id), csrf: member.csrf });
      }
      const rows = await env.DB.prepare("SELECT question_id,status,withdrawn,revision,updated_at FROM nafs_content_reviews").all();
      const saved = new Map(rows.results.map((row) => [row.question_id, row]));
      return json({ questions: questions.map((q) => ({ id: q.id, grade: q.grade, subject: q.subject, skill: q.skill, question: q.question, status: saved.get(q.id)?.status || "unreviewed", withdrawn: saved.get(q.id)?.withdrawn === 1, revision: saved.get(q.id)?.revision || 0 })), csrf: member.csrf });
    }
    if (path === "" && method === "PUT") {
      writeAccess(request, env);
      const value = await body(request);
      if (!own(value, ["questionId", "revision", "status", "proposal", "notes", "subjectReviewer", "languageReviewer", "confirmSubjectReview", "confirmLanguageReview", "withdrawn"])) fail(400, "invalid_content_review");
      const id = questionId(value.questionId), status = value.status, proposal = clean(value.proposal, 3e3), notes = clean(value.notes, 1500);
      if (!states.includes(status) || !Number.isSafeInteger(value.revision) || Number(value.revision) < 0 || typeof value.proposal !== "string" || value.proposal.length > 3e3 || typeof value.notes !== "string" || value.notes.length > 1500 || typeof value.withdrawn !== "boolean") fail(400, "invalid_content_review");
      const current = await env.DB.prepare("SELECT * FROM nafs_content_reviews WHERE question_id=?").bind(id).first();
      if ((current?.revision || 0) !== value.revision) fail(409, "content_review_changed");
      const old = current?.status || "draft", position = states.indexOf(old), next = states.indexOf(status), changedProposal = !!current && proposal !== current.proposal;
      if (next !== position && next !== position + 1 && status !== "draft") fail(409, "content_review_transition");
      if (changedProposal && old !== "draft" && status !== "draft") fail(409, "content_review_restart_required");
      if (status !== "draft" && proposal.length < 10) fail(400, "content_review_proposal_required");
      if (typeof value.subjectReviewer !== "string" || value.subjectReviewer.length > 100 || typeof value.languageReviewer !== "string" || value.languageReviewer.length > 100) fail(400, "invalid_content_review");
      const subjectReviewer = clean(value.subjectReviewer, 100), languageReviewer = clean(value.languageReviewer, 100);
      let subjectAt = current?.subject_reviewed_at || null, languageAt = current?.language_reviewed_at || null;
      if (status === "draft") {
        subjectAt = null;
        languageAt = null;
      }
      if (next >= 2 && !subjectAt) {
        if (subjectReviewer.length < 2 || value.confirmSubjectReview !== true) fail(400, "subject_review_required");
        subjectAt = Date.now();
      }
      if (next >= 3 && !languageAt) {
        if (languageReviewer.length < 2 || value.confirmLanguageReview !== true) fail(400, "language_review_required");
        languageAt = Date.now();
      }
      if (subjectAt && current?.subject_reviewer && subjectReviewer !== current.subject_reviewer) fail(409, "content_review_restart_required");
      if (languageAt && current?.language_reviewer && languageReviewer !== current.language_reviewer) fail(409, "content_review_restart_required");
      if (value.withdrawn && notes.length < 10) fail(400, "withdrawal_reason_required");
      const now = Date.now(), revision = Number(value.revision) + 1;
      const statements = [
        env.DB.prepare("INSERT INTO nafs_content_reviews(question_id,status,proposal,notes,subject_reviewer,language_reviewer,subject_reviewed_at,language_reviewed_at,withdrawn,revision,updated_by,updated_at) VALUES (?,?,?,?,?,?,?,?,?,1,?,?) ON CONFLICT(question_id) DO UPDATE SET status=excluded.status,proposal=excluded.proposal,notes=excluded.notes,subject_reviewer=excluded.subject_reviewer,language_reviewer=excluded.language_reviewer,subject_reviewed_at=excluded.subject_reviewed_at,language_reviewed_at=excluded.language_reviewed_at,withdrawn=excluded.withdrawn,revision=nafs_content_reviews.revision+1,updated_by=excluded.updated_by,updated_at=excluded.updated_at WHERE nafs_content_reviews.revision=? RETURNING revision").bind(id, status, proposal, notes, subjectReviewer, languageReviewer, subjectAt, languageAt, value.withdrawn ? 1 : 0, member.id, now, value.revision),
        env.DB.prepare("INSERT OR IGNORE INTO nafs_content_review_events(id,question_id,revision,status,proposal,notes,subject_reviewer,language_reviewer,subject_reviewed_at,language_reviewed_at,withdrawn,actor_id,created_at) SELECT ?,question_id,revision,status,proposal,notes,subject_reviewer,language_reviewer,subject_reviewed_at,language_reviewed_at,withdrawn,?,? FROM nafs_content_reviews WHERE question_id=? AND revision=? AND updated_by=? AND updated_at=?").bind(random(16), member.id, now, id, revision, member.id, now)
      ];
      const result = await env.DB.batch(statements);
      if (!result[0].results.length) fail(409, "content_review_changed");
      return json({ ok: true, revision, status, withdrawn: value.withdrawn });
    }
    return json({ error: "method_not_allowed" }, 405);
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.code }, error.status);
    return json({ error: "content_review_unavailable" }, 503);
  }
}
export {
  assertQuestionsAvailable,
  route,
  withdrawnQuestionIds
};
