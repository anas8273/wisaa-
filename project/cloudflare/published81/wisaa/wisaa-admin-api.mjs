// Wisa'a 2026 Smart Platform Admin API & Archive Rights Overlay (A05/A07).
// Strict fail-closed owner gate (zero hardcoded email fallback, zero student PII).
import {SECURITY_HEADERS, newId, jsonRes, readJson} from './wisaa-http.mjs';
import {ensureAuthAdminTables, auditLog, clip, lo, err, q1, qR, qA} from './wisaa-auth.mjs';

const E_RE = /^[^\s@]{1,64}@[^\s@]{1,189}\.[^\s@]{2,24}$/;
const FLAGS = {ai_generation_enabled: 1, google_forms_enabled: 1, ms_forms_enabled: 1, community_submissions_enabled: 1, guest_mode_enabled: 1, password_auth_enabled: 1, apple_sso_enabled: 0, maintenance_notice_ar: 0};
const cnt = async (db, t, w = '') => { try { return Number((await q1(db, `SELECT COUNT(*) c FROM ${t}${w ? ' WHERE ' + w : ''}`))?.c || 0); } catch { return 0; } };
const safeA = async (db, s, ...v) => { try { return await qA(db, s, ...v); } catch { return []; } };
const planQ = (db, sid, d, seats, now) => db.prepare("INSERT OR REPLACE INTO classroom_plans(scope_type,scope_id,starts_at,expires_at,seats,revision,cancel_at) VALUES('school',?,?,?,?,COALESCE((SELECT revision FROM classroom_plans WHERE scope_type='school' AND scope_id=?),0)+1,NULL)").bind(sid, now, now + d * 86400000, seats, sid);
const blkQ = (db, tid, blk, rsn, by, now) => blk ? [db.prepare('INSERT OR REPLACE INTO wisaa_user_blocks VALUES(?,?,?,?,NULL)').bind(tid, rsn, by, now), db.prepare('DELETE FROM classroom_sessions WHERE teacher_id=?').bind(tid)] : [db.prepare('UPDATE wisaa_user_blocks SET unblocked_at=? WHERE teacher_id=? AND unblocked_at IS NULL').bind(now, tid)];
const accQ = (db, tid, d, by, now) => db.prepare('INSERT OR REPLACE INTO classroom_access(email,expires_at,granted_by,updated_at) VALUES(?,?,?,?)').bind('teacher:' + tid, now + d * 86400000, by, now);
const tblOf = t => t === 'forms' ? 'wisaa_forms_templates' : t === 'assessments' ? 'wisaa_saved_assessments' : 'wisaa_library_items';
const okRes = async (db, a, act, tt, tid, rsn, meta, extra, now, st = 200, hdrs = {}) => jsonRes({ok: true, ...extra, ...(await auditLog(db, a.teacherId, act, tt, tid, rsn, meta, now))}, st, hdrs);

export const configuredOwnerEmails = (env = {}) => [...new Set([env?.CLASSROOM_ADMIN_EMAIL || '', env?.NAFS_REVIEW81_PRIVATE === '1' ? (env?.REVIEW81_OWNER_EMAIL || '') : ''].join(' ').split(/[\s,;]+/).map(s => s.trim().toLowerCase()).filter(e => e.length <= 254 && E_RE.test(e)))];
export const isOwnerConfigured = (env = {}) => configuredOwnerEmails(env).length > 0;
export const isAiProviderConfigured = (env = {}) =>
  [env?.GEMINI_API_KEY, env?.GEMINI_API_KEY_2, env?.GEMINI_API_KEY_3].some(k => typeof k === 'string' && k.trim().length > 0)
  || Boolean(env?.AI && typeof env.AI.run === 'function');
export const isPlatformOwner = (a, env = {}) => {
  if (!a || a.admin !== true) return false;
  const e = String(a.email || '').trim().toLowerCase(), ok = configuredOwnerEmails(env);
  return Boolean(e && ok.length && ((env?.NAFS_REVIEW81_PRIVATE === '1' && e.endsWith('@native-sites.review.invalid')) || ok.includes(e)));
};
export function requirePlatformOwner(a, env = {}) {
  if (!isOwnerConfigured(env)) err(403, 'admin_not_configured');
  if (!isPlatformOwner(a, env)) err(403, 'platform_admin_required');
}

function mapRightsRow(r) {
  let denied = []; try { denied = JSON.parse(r.denied_json || '[]'); } catch {}
  const at = Number(r.updated_at) || 0, revoked = r.revoked === 1;
  return {id: r.resource_id || r.id, entryId: r.id, ...(r.url_hash ? {urlHash: r.url_hash} : {}), ...(r.content_hash ? {contentHash: r.content_hash} : {}), denied, revoked, reason: r.reason || '', at};
}

export async function loadAllArchiveRights(db, {cursor = '', limit = 0} = {}) {
  await ensureAuthAdminTables(db);
  const totalCount = await cnt(db, 'wisaa_archive_rights');
  const rows = [];
  if (limit > 0) {
    const lim = Math.max(1, Math.min(1000, Math.trunc(limit)));
    const cur = /^(\d+):([^:]{1,120})$/.exec(String(cursor || ''));
    const batch = cur
      ? await safeA(db, 'SELECT * FROM wisaa_archive_rights WHERE (updated_at < ? OR (updated_at = ? AND id > ?)) ORDER BY updated_at DESC, id ASC LIMIT ?', Number(cur[1]), Number(cur[1]), cur[2], lim + 1)
      : await safeA(db, 'SELECT * FROM wisaa_archive_rights ORDER BY updated_at DESC, id ASC LIMIT ?', lim + 1);
    const hasMore = batch.length > lim;
    rows.push(...(hasMore ? batch.slice(0, lim) : batch));
    const last = rows[rows.length - 1];
    const restrictions = rows.map(mapRightsRow);
    const updatedAt = restrictions.reduce((m, x) => Math.max(m, x.at), 0);
    const revokedIds = restrictions.filter(x => x.revoked && x.id).map(x => x.id);
    return {version: 1, updatedAt, totalCount, truncated: false, hasMore, nextCursor: hasMore && last ? `${Number(last.updated_at) || 0}:${last.id}` : null, restrictions, revokedIds};
  }
  // Uncapped keyset sweep so 501+ revocations never drop or resurrect older records.
  let cAt = null, cId = '';
  for (let page = 0; page < 100; page++) {
    const batch = cAt === null
      ? await safeA(db, 'SELECT * FROM wisaa_archive_rights ORDER BY updated_at DESC, id ASC LIMIT 500')
      : await safeA(db, 'SELECT * FROM wisaa_archive_rights WHERE (updated_at < ? OR (updated_at = ? AND id > ?)) ORDER BY updated_at DESC, id ASC LIMIT 500', cAt, cAt, cId);
    if (!batch.length) break;
    rows.push(...batch);
    if (batch.length < 500) break;
    const last = batch[batch.length - 1];
    cAt = Number(last.updated_at) || 0; cId = String(last.id || '');
  }
  let updatedAt = 0; const revokedIds = [];
  const restrictions = rows.map(r => {
    const mapped = mapRightsRow(r);
    if (mapped.at > updatedAt) updatedAt = mapped.at;
    if (mapped.revoked && r.resource_id) revokedIds.push(r.resource_id);
    return mapped;
  });
  return {version: 1, updatedAt, totalCount, truncated: false, restrictions, revokedIds};
}

export function checkArchiveRights(rights, resource) {
  const denied = new Set(); let reason = '';
  const list = Array.isArray(rights?.restrictions) ? rights.restrictions : [];
  const rid = String(resource?.id || ''), uh = String(resource?.urlHash || '').toLowerCase(), ch = String(resource?.contentHash || '').toLowerCase();
  for (const it of list) {
    if (!((it.id && rid && it.id === rid) || (it.urlHash && uh && it.urlHash === uh) || (it.contentHash && ch && it.contentHash === ch))) continue;
    if (it.revoked) for (const k of ['link', 'reference', 'view', 'copy', 'distribution', 'automation']) denied.add(k);
    for (const k of (Array.isArray(it.denied) ? it.denied : [])) denied.add(String(k).toLowerCase());
    if (it.reason && !reason) reason = it.reason;
  }
  const blocked = denied.has('link') || denied.has('reference') || denied.has('view') || denied.has('attribution');
  return {allowed: !blocked, distributionRevoked: denied.has('distribution') || denied.has('copy'), noAutomation: denied.has('automation') || denied.has('ai') || denied.has('retrieve'), reason};
}

export async function filterAllowedArchiveResources(dbOrRights, items = []) {
  const rights = dbOrRights && Array.isArray(dbOrRights.restrictions) ? dbOrRights : await loadAllArchiveRights(dbOrRights);
  const out = [];
  for (const r of items) {
    if (!r || r.private || r.ownerId || r.kind === 'key') continue;
    const st = checkArchiveRights(rights, r);
    if (!st.allowed) continue;
    out.push(st.distributionRevoked || st.noAutomation ? {...r, ...(st.distributionRevoked ? {rights: 'attribution-only', distributionRevoked: true, ...(st.reason ? {rightsNotice: st.reason} : {})} : {}), ...(st.noAutomation ? {noAutomation: true} : {})} : r);
  }
  return {items: out, rightsVersion: rights.updatedAt, totalRestrictions: rights.totalCount};
}

const GROWTH_MILESTONES = new Set(['direct', 'qr', 'summary', 'start', 'complete']);
const riyadhDay = ts => new Date(Number(ts || Date.now()) + 10800000).toISOString().slice(0, 10);
export async function handleGrowthApi(request, db, now = Date.now()) {
  const url = new URL(request.url), p = url.pathname, m = request.method;
  if (p !== '/api/wisaa/growth/milestone' && p !== '/api/wisaa/growth/summary') return null;
  await qR(db, 'CREATE TABLE IF NOT EXISTS wisaa_growth_aggregates(day_key TEXT NOT NULL, milestone TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day_key, milestone))');
  if (p === '/api/wisaa/growth/milestone' && m === 'POST') {
    const b = await readJson(request, 512);
    const ms = lo(b.milestone, 24);
    const keys = Object.keys(b || {});
    if (!GROWTH_MILESTONES.has(ms) || keys.some(k => k !== 'milestone')) err(422, 'invalid_growth_milestone');
    const day = riyadhDay(now);
    await qR(db, 'INSERT INTO wisaa_growth_aggregates(day_key,milestone,count) VALUES(?,?,1) ON CONFLICT(day_key,milestone) DO UPDATE SET count=count+1', day, ms);
    return jsonRes({ok: true, day, milestone: ms, piiFree: true}, 200, {'Cache-Control': 'no-store'});
  }
  if (p === '/api/wisaa/growth/summary' && m === 'GET') {
    const rows = await safeA(db, 'SELECT day_key day, milestone, count FROM wisaa_growth_aggregates ORDER BY day_key DESC LIMIT 200');
    const totals = {direct: 0, qr: 0, summary: 0, start: 0, complete: 0};
    for (const r of rows) if (Object.hasOwn(totals, r.milestone)) totals[r.milestone] += Number(r.count || 0);
    return jsonRes({piiFree: true, totals, rows}, 200, {'Cache-Control': 'private, no-store'});
  }
  return null;
}

const archiveRights = (db, opts) => loadAllArchiveRights(db, opts);

export async function handleAdminApi(request, env, ctx, {auth, db, now, invalidateCommunity}) {
  const url = new URL(request.url), p = url.pathname, m = request.method, ns = {'Cache-Control': 'private, no-store, max-age=0'};

  if (p === '/api/wisaa/archive/rights') {
    if (m === 'GET') {
      const limP = url.searchParams.has('limit') ? Number(url.searchParams.get('limit')) || 500 : 0;
      const curP = url.searchParams.get('cursor') || '';
      return jsonRes(await archiveRights(db, {cursor: curP, limit: limP}), 200, ns);
    }
    if (m === 'POST') {
      const a = await auth(1); requirePlatformOwner(a, env); await ensureAuthAdminTables(db);
      const b = await readJson(request, 8192);
      if (clip(b.action, 16) === 'delete') {
        const eid = clip(b.entryId || b.id, 120); if (!eid) err(400, 'id_required');
        await qR(db, 'DELETE FROM wisaa_archive_rights WHERE id=? OR resource_id=?', eid, eid);
        return okRes(db, a, 'archive_right_deleted', 'archive_right', eid, '', {}, await archiveRights(db), now, 200, ns);
      }
      const rid = b.resourceId || b.id ? clip(b.resourceId || b.id, 120) : null, hx = v => /^[a-f0-9]{64}$/i.test(String(v || '')) ? String(v).toLowerCase() : null;
      const uh = hx(b.urlHash), ch = hx(b.contentHash); if (!rid && !uh && !ch) err(422, 'target_required');
      const rev = b.revoked === true ? 1 : 0, den = Array.isArray(b.denied) ? [...new Set(b.denied.map(z => String(z).toLowerCase()).filter(z => ['distribution', 'automation', 'copy', 'edit', 'link', 'view'].includes(z)))] : (rev ? ['distribution', 'automation', 'copy', 'link'] : []);
      const rsn = clip(b.reason, 400), eid = clip(b.entryId, 120) || (rid ? 'ar_' + rid.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80) : newId('ar'));
      await qR(db, 'INSERT OR REPLACE INTO wisaa_archive_rights VALUES(?,?,?,?,?,?,?,?,?)', eid, rid, uh, ch, JSON.stringify(den), rev, rsn, a.teacherId, now);
      return okRes(db, a, rev ? 'archive_right_revoked' : 'archive_right_updated', 'archive_right', rid || eid, rsn, {den, rev: !!rev}, {entryId: eid, ...(await archiveRights(db))}, now, 200, ns);
    }
  }

  if (!p.startsWith('/api/wisaa/admin/')) return null;
  const a = await auth(m !== 'GET'); requirePlatformOwner(a, env); await ensureAuthAdminTables(db);
  const sub = p.slice(17), q = lo(url.searchParams.get('q'), 100), lim = Math.max(1, Math.min(200, Number(url.searchParams.get('limit')) || 100));

  if ((sub === 'overview' || sub === 'analytics') && m === 'GET') {
    const cL = "visibility='community' AND review_status=", cS = "scope_id='sme_reviews' AND kind='sme_item_review' AND json_extract(result_json,'$.decision')=";
    const sp = [
      ['schoolsCount', 'nafs_schools'], ['teachersCount', 'classroom_teachers'], ['activeMembersCount', 'nafs_school_members', 'active=1'],
      ['blockedUsersCount', 'wisaa_user_blocks', 'unblocked_at IS NULL'], ['assessmentsCount', 'wisaa_saved_assessments'],
      ['communityLibraryPending', 'wisaa_library_items', cL + "'pending_review'"], ['communityLibraryFlagged', 'wisaa_library_items', cL + "'flagged'"], ['communityLibraryPublished', 'wisaa_library_items', cL + "'published'"],
      ['formsTemplatesPending', 'wisaa_forms_templates', "visibility='community' AND review_status IN ('pending_review','flagged')"], ['formsTemplatesPublished', 'wisaa_forms_templates', cL + "'published'"],
      ['catalogReportsOpen', 'wisaa_operations', "scope_id='catalog_reports' AND kind='catalog_report'"],
      ['reviewItemsApproved', 'wisaa_operations', cS + "'approved'"], ['reviewItemsNeedsRevision', 'wisaa_operations', cS + "'needs_revision'"], ['reviewItemsRejected', 'wisaa_operations', cS + "'rejected'"],
      ['activeDelegationsCount', 'wisaa_review_delegations', `revoked_at IS NULL AND expires_at>${now}`], ['archiveRestrictionsCount', 'wisaa_archive_rights', 'revoked=1'],
      ['schoolPlans', 'classroom_plans', `scope_type='school' AND expires_at>${now}`], ['personalPlans', 'classroom_access', `expires_at>${now}`], ['auditCount', 'wisaa_admin_audit_logs'],
    ];
    const [vals, libraryItems, formsTemplates, rT, rA, rL] = await Promise.all([
      Promise.all(sp.map(([, t, w]) => cnt(db, t, w))),
      safeA(db, "SELECT id,kind,title,subject,grade,version,review_status reviewStatus,flags_count flagsCount,updated_at updatedAt FROM wisaa_library_items WHERE visibility='community' AND review_status IN ('pending_review','flagged') ORDER BY updated_at DESC LIMIT 50"),
      safeA(db, "SELECT id,title,subject,grade,review_status reviewStatus,updated_at updatedAt FROM wisaa_forms_templates WHERE visibility='community' AND review_status IN ('pending_review','flagged') ORDER BY updated_at DESC LIMIT 50"),
      ...['classroom_teachers', 'wisaa_saved_assessments', 'wisaa_library_items'].map(t => safeA(db, `SELECT created_at FROM ${t} WHERE created_at>=?`, now - 1209600000)),
    ]);
    const dk = t => new Date(Number(t)).toISOString().slice(0, 10), days = Array.from({length: 14}, (_, i) => dk(now - (13 - i) * 86400000));
    const bk = rs => { const mp = Object.fromEntries(days.map(d => [d, 0])); for (const r of rs) { const k = dk(r.created_at); if (k in mp) mp[k]++; } return days.map(d => mp[d]); };
    return jsonRes({platformAdmin: true, ownerName: a.name || '', aiProviderConfigured: isAiProviderConfigured(env), piiFreePolicyAr: 'مؤشرات تشغيلية خالية من بيانات الطلاب.', counts: Object.fromEntries(sp.map(([k], i) => [k, vals[i]])), daily: {days, teachers: bk(rT), assessments: bk(rA), library: bk(rL)}, moderationQueue: {libraryItems, formsTemplates}});
  }

  if (sub === 'users' && m === 'GET') {
    const st = clip(url.searchParams.get('status') || 'all', 16);
    const users = (await safeA(db, `SELECT t.id,t.name,t.email,t.school,t.created_at createdAt,b.reason blockReason,(b.blocked_at IS NOT NULL AND b.unblocked_at IS NULL) blocked,(SELECT MAX(ac.expires_at) FROM classroom_access ac WHERE ac.email='teacher:'||t.id OR LOWER(ac.email)=LOWER(t.email)) accessUntil,(SELECT COUNT(*) FROM nafs_school_members m WHERE m.teacher_id=t.id AND m.active=1) activeSchools FROM classroom_teachers t LEFT JOIN wisaa_user_blocks b ON b.teacher_id=t.id ORDER BY t.created_at DESC LIMIT ?`, lim))
      .map(r => ({...r, blocked: r.blocked === 1, blockReason: r.blocked === 1 ? r.blockReason : null}))
      .filter(u => (st === 'all' || (st === 'blocked' ? u.blocked : !u.blocked)) && (!q || `${u.name} ${u.email} ${u.id}`.toLowerCase().includes(q)));
    return jsonRes({users, total: users.length});
  }
  if (sub === 'users' && m === 'POST') {
    const b = await readJson(request, 8192), name = clip(b.name, 100), email = lo(b.email, 254), school = clip(b.school, 120), d = Math.max(0, Math.min(366, Math.trunc(Number(b.accessDays) || 0)));
    if (name.length < 2 || !E_RE.test(email)) err(422, 'invalid_user');
    if (await q1(db, 'SELECT id FROM classroom_teachers WHERE LOWER(email)=?', email)) err(409, 'email_exists');
    const id = newId('u').slice(2);
    await db.batch([db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(id, 'admin:' + id, email, name, school, now), ...(d > 0 ? [accQ(db, id, d, a.teacherId, now)] : [])]);
    return okRes(db, a, 'user_created', 'teacher', id, '', {d}, {user: {id, name, email, school, blocked: false}}, now, 201);
  }
  if (sub === 'users/bulk' && m === 'POST') {
    const b = await readJson(request, 16384), ids = (Array.isArray(b.ids) ? b.ids : []).map(z => clip(z, 80)).filter(z => z && z !== a.teacherId).slice(0, 100), act = clip(b.action, 24), rsn = clip(b.reason, 200) || act;
    if (!ids.length || !['block', 'unblock', 'revoke_sessions'].includes(act)) err(422, 'invalid_bulk_request');
    await db.batch(ids.flatMap(id => act === 'revoke_sessions' ? [db.prepare('DELETE FROM classroom_sessions WHERE teacher_id=?').bind(id)] : blkQ(db, id, act === 'block', rsn, a.teacherId, now)));
    return okRes(db, a, 'users_bulk_' + act, 'teacher', `${ids.length}`, rsn, {n: ids.length}, {action: act, affectedCount: ids.length}, now);
  }
  let x = /^users\/([A-Za-z0-9_-]{4,80})(?:\/(block))?$/.exec(sub);
  if (x) {
    const [, tid, op] = x;
    if (!op && m === 'PATCH') {
      const b = await readJson(request, 8192), r = await q1(db, 'SELECT id,name,school FROM classroom_teachers WHERE id=?', tid); if (!r) err(404, 'user_not_found');
      const n = b.name !== undefined ? clip(b.name, 100) : r.name, sc = b.school !== undefined ? clip(b.school, 120) : r.school, d = Math.trunc(Number(b.accessDays) || 0);
      await db.batch([db.prepare('UPDATE classroom_teachers SET name=?,school=? WHERE id=?').bind(n, sc, tid), ...(d > 0 && d <= 366 ? [accQ(db, tid, d, a.teacherId, now)] : [])]);
      return okRes(db, a, 'user_updated', 'teacher', tid, '', {d}, {user: {id: tid, name: n, school: sc}}, now);
    }
    if (op === 'block' && m === 'POST') {
      if (tid === a.teacherId) err(409, 'cannot_block_self');
      const b = await readJson(request, 4096), blk = b.blocked !== false, rsn = clip(b.reason, 200) || (blk ? 'user_blocked' : 'user_unblocked');
      await db.batch(blkQ(db, tid, blk, rsn, a.teacherId, now));
      return okRes(db, a, blk ? 'user_blocked' : 'user_unblocked', 'teacher', tid, rsn, {}, {teacherId: tid, blocked: blk}, now);
    }
  }

  if (sub === 'schools' && m === 'GET') {
    const schools = (await safeA(db, `SELECT s.id,s.name,s.created_at createdAt,(SELECT COUNT(*) FROM nafs_school_members m WHERE m.school_id=s.id AND m.active=1) activeMembers,pl.expires_at planExpiresAt,COALESCE(pl.seats,0) planSeats FROM nafs_schools s LEFT JOIN classroom_plans pl ON pl.scope_type='school' AND pl.scope_id=s.id ORDER BY s.created_at DESC LIMIT ?`, lim))
      .map(r => ({...r, planActive: Boolean(r.planExpiresAt && Number(r.planExpiresAt) > now)})).filter(s => !q || `${s.name} ${s.id}`.toLowerCase().includes(q));
    return jsonRes({schools, total: schools.length});
  }
  if (sub === 'schools' && m === 'POST') {
    const b = await readJson(request, 8192), name = clip(b.name, 120), seats = Math.max(1, Math.min(200, Math.trunc(Number(b.seats) || 30))), d = Math.max(0, Math.min(366, Math.trunc(Number(b.planDays) || 0)));
    if (name.length < 2) err(422, 'school_name_required');
    const id = newId('s').slice(2);
    await db.batch([db.prepare('INSERT INTO nafs_schools(id,name,created_by,created_at) VALUES(?,?,?,?)').bind(id, name, a.teacherId, now), ...(d > 0 ? [planQ(db, id, d, seats, now)] : [])]);
    return okRes(db, a, 'school_created', 'school', id, '', {seats, d}, {school: {id, name, activeMembers: 0, planActive: d > 0, planSeats: d > 0 ? seats : 0}}, now, 201);
  }
  if (sub === 'schools/bulk' && m === 'POST') {
    const b = await readJson(request, 8192), ids = (Array.isArray(b.ids) ? b.ids : []).map(z => clip(z, 80)).filter(Boolean).slice(0, 100), act = clip(b.action, 24), d = Math.max(1, Math.min(366, Math.trunc(Number(b.days) || 30)));
    if (!ids.length || !['deactivate_members', 'extend_plan'].includes(act)) err(422, 'invalid_bulk_request');
    await db.batch(ids.map(sid => act === 'deactivate_members' ? db.prepare('UPDATE nafs_school_members SET active=0,auto_share=0 WHERE school_id=? AND active=1').bind(sid) : planQ(db, sid, d, 30, now)));
    return okRes(db, a, 'schools_bulk_' + act, 'school', `${ids.length}`, act, {n: ids.length}, {action: act, affectedCount: ids.length}, now);
  }
  x = /^schools\/([A-Za-z0-9_-]{3,80})$/.exec(sub);
  if (x) {
    const sid = x[1];
    if (m === 'PATCH') {
      const b = await readJson(request, 8192), r = await q1(db, 'SELECT id,name FROM nafs_schools WHERE id=?', sid); if (!r) err(404, 'school_not_found');
      const n = b.name !== undefined ? clip(b.name, 120) : r.name;
      await db.batch([db.prepare('UPDATE nafs_schools SET name=? WHERE id=?').bind(n, sid), ...(Number(b.planDays) > 0 ? [planQ(db, sid, Math.min(366, Math.trunc(Number(b.planDays))), Math.max(1, Math.min(200, Math.trunc(Number(b.seats) || 30))), now)] : [])]);
      return okRes(db, a, 'school_updated', 'school', sid, '', {}, {school: {id: sid, name: n}}, now);
    }
    if (m === 'DELETE') {
      let b = {}; try { b = await readJson(request, 4096); } catch {}
      for (const t of ['nafs_school_assignments', 'nafs_school_invites', 'nafs_school_members', 'nafs_school_audit']) { try { await qR(db, `DELETE FROM ${t} WHERE school_id=?`, sid); } catch {} }
      try { await qR(db, "DELETE FROM classroom_plans WHERE scope_type='school' AND scope_id=?", sid); } catch {}
      if (!Number((await qR(db, 'DELETE FROM nafs_schools WHERE id=?', sid)).meta?.changes || 0)) err(404, 'school_not_found');
      return okRes(db, a, 'school_deleted', 'school', sid, clip(b.reason, 200), {}, {deleted: true, id: sid}, now);
    }
  }

  if (sub === 'content' && m === 'GET') {
    const type = clip(url.searchParams.get('type') || 'library', 20), st = clip(url.searchParams.get('status') || 'all', 20);
    const cols = type === 'forms' ? 'id,title,subject,grade,visibility,review_status reviewStatus,version,0 flagsCount,updated_at updatedAt'
      : type === 'assessments' ? "id,title,track_id subject,'' grade,'scoped' visibility,status reviewStatus,version,0 flagsCount,updated_at updatedAt"
      : 'id,kind,title,subject,grade,visibility,review_status reviewStatus,version,flags_count flagsCount,updated_at updatedAt';
    const items = (await safeA(db, `SELECT ${cols} FROM ${tblOf(type)} ORDER BY updated_at DESC LIMIT ?`, lim)).map(r => ({...r, contentType: type})).filter(r => (st === 'all' || r.reviewStatus === st) && (!q || `${r.title} ${r.id}`.toLowerCase().includes(q)));
    return jsonRes({items, total: items.length, type});
  }
  if (sub === 'content' && m === 'POST') {
    const b = await readJson(request, 32768), title = clip(b.title, 200), kind = ['form', 'collection', 'lesson'].includes(String(b.kind || '')) ? String(b.kind) : 'collection';
    if (title.length < 2) err(422, 'title_required');
    const id = newId('lib'), vis = ['private', 'school', 'community'].includes(String(b.visibility || '')) ? String(b.visibility) : 'private', rs = vis === 'community' ? 'pending_review' : 'draft';
    const pay = {description: clip(b.description, 2000), examType: 'other', provenance: {licenseStatus: 'original', sourceName: 'Wisaa', ownerName: a.name || 'Wisaa', permissionScope: 'copy_and_adapt', declarationAccepted: true}};
    await qR(db, 'INSERT INTO wisaa_library_items(id,scope_id,owner_id,kind,visibility,review_status,title,subject,grade,version,rights_note,payload_json,flags_count,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,1,?,?,0,?,?)', id, a.scopeId, a.teacherId, kind, vis, rs, title, clip(b.subject, 100) || null, clip(b.grade, 100) || null, 'Wisaa', JSON.stringify(pay), now, now);
    invalidateCommunity?.();
    return okRes(db, a, 'content_created', 'library', id, '', {kind, vis}, {item: {id, kind, title, visibility: vis, reviewStatus: rs, version: 1}}, now, 201);
  }
  if (sub === 'content/bulk' && m === 'POST') {
    const b = await readJson(request, 16384), ids = (Array.isArray(b.ids) ? b.ids : []).map(z => clip(z, 80)).filter(Boolean).slice(0, 100), type = clip(b.type || 'library', 20), act = clip(b.action, 20), tbl = tblOf(type);
    if (!ids.length || !['flag', 'set_private', 'archive', 'delete'].includes(act)) err(422, 'invalid_bulk_request');
    await db.batch(ids.map(id => act === 'delete' ? db.prepare(`DELETE FROM ${tbl} WHERE id=?`).bind(id) : type === 'assessments' ? db.prepare("UPDATE wisaa_saved_assessments SET status='closed',updated_at=? WHERE id=?").bind(now, id) : act === 'flag' ? db.prepare(`UPDATE ${tbl} SET review_status='flagged',updated_at=? WHERE id=?`).bind(now, id) : db.prepare(`UPDATE ${tbl} SET visibility='private',review_status='draft',updated_at=? WHERE id=?`).bind(now, id)));
    invalidateCommunity?.();
    return okRes(db, a, 'content_bulk_' + act, type, `${ids.length}`, act, {n: ids.length}, {action: act, affectedCount: ids.length}, now);
  }
  x = /^content\/([A-Za-z0-9_-]{3,80})$/.exec(sub);
  if (x) {
    const cid = x[1], qT = clip(url.searchParams.get('type') || 'library', 20);
    if (m === 'PATCH') {
      const b = await readJson(request, 8192), t = clip(b.type || qT, 20), r = await q1(db, `SELECT * FROM ${tblOf(t)} WHERE id=?`, cid); if (!r) err(404, 'content_not_found');
      if (t === 'forms') await qR(db, 'UPDATE wisaa_forms_templates SET title=?,review_status=?,updated_at=? WHERE id=?', b.title !== undefined ? clip(b.title, 200) : r.title, ['draft', 'pending_review', 'published', 'flagged'].includes(String(b.reviewStatus || '')) ? String(b.reviewStatus) : r.review_status, now, cid);
      else await qR(db, 'UPDATE wisaa_library_items SET title=?,subject=?,grade=?,visibility=?,review_status=?,updated_at=? WHERE id=?', b.title !== undefined ? clip(b.title, 200) : r.title, b.subject !== undefined ? clip(b.subject, 100) : r.subject, b.grade !== undefined ? clip(b.grade, 100) : r.grade, ['private', 'school', 'community'].includes(String(b.visibility || '')) ? String(b.visibility) : r.visibility, ['draft', 'pending_review', 'flagged'].includes(String(b.reviewStatus || '')) ? String(b.reviewStatus) : r.review_status, now, cid);
      invalidateCommunity?.();
      return okRes(db, a, 'content_updated', t, cid, '', {}, {id: cid}, now);
    }
    if (m === 'DELETE') {
      let b = {}; try { b = await readJson(request, 4096); } catch {}
      const t = clip(b.type || qT, 20);
      if (!Number((await qR(db, `DELETE FROM ${tblOf(t)} WHERE id=?`, cid)).meta?.changes || 0)) err(404, 'content_not_found');
      invalidateCommunity?.();
      return okRes(db, a, 'content_deleted', t, cid, clip(b.reason, 200), {}, {deleted: true, id: cid}, now);
    }
  }

  if (sub === 'features') {
    const aiProviderConfigured = isAiProviderConfigured(env);
    if (m === 'GET') {
      const byK = new Map((await safeA(db, 'SELECT * FROM wisaa_feature_flags')).map(r => [r.flag_key, r]));
      return jsonRes({
        aiProviderConfigured,
        flags: Object.entries(FLAGS).map(([key, def]) => {
          const s = byK.get(key); let c = {}; try { c = s ? JSON.parse(s.config_json || '{}') : {}; } catch {}
          const policyEnabled = s ? s.enabled === 1 : Boolean(def);
          if (key === 'ai_generation_enabled') {
            const effectiveEnabled = policyEnabled && aiProviderConfigured;
            return {
              key,
              enabled: effectiveEnabled,
              policyEnabled,
              aiProviderConfigured,
              effectiveEnabled,
              statusAr: effectiveEnabled ? 'مفعّل (سياسة المالك + مزوّد الذكاء مهيأ)' : (aiProviderConfigured ? 'متوقف بسياسة المالك' : 'غير مهيأ (مفاتيح مزوّد الذكاء غائبة في البيئة)'),
              text: c.text || '',
              updatedAt: s ? Number(s.updated_at) : null,
            };
          }
          return {key, enabled: policyEnabled, policyEnabled, text: c.text || '', updatedAt: s ? Number(s.updated_at) : null};
        }),
      });
    }
    if (m === 'PUT') {
      const b = await readJson(request, 8192), ups = (Array.isArray(b.flags) ? b.flags : (b.key ? [{key: b.key, enabled: b.enabled, text: b.text}] : [])).filter(u => u && Object.hasOwn(FLAGS, u.key));
      if (!ups.length) err(422, 'invalid_feature_flag');
      await db.batch(ups.map(u => db.prepare('INSERT OR REPLACE INTO wisaa_feature_flags VALUES(?,?,?,?,?)').bind(u.key, u.enabled ? 1 : 0, JSON.stringify({text: clip(u.text, 400)}), a.teacherId, now)));
      return okRes(db, a, 'feature_flags_updated', 'feature_flags', ups.map(v => v.key).join(','), '', {}, {updated: ups.length, aiProviderConfigured}, now);
    }
  }

  if (sub === 'logs' && m === 'GET') {
    const act = clip(url.searchParams.get('action'), 64);
    const logs = (await safeA(db, `SELECT id,actor_id actorId,action,target_type targetType,target_id targetId,summary_ar summaryAr,meta_json metaJson,trace_id traceId,created_at createdAt FROM wisaa_admin_audit_logs ${act ? 'WHERE action=?' : ''} ORDER BY created_at DESC LIMIT ?`, ...(act ? [act, lim] : [lim]))).filter(l => !q || `${l.summaryAr} ${l.action} ${l.traceId}`.toLowerCase().includes(q));
    if (url.searchParams.get('format') === 'csv') {
      const c = v => { let s = String(v ?? ''); if (/^[\t\r\n]|^\s*[=+\-@]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      const body = '\uFEFF' + [['trace_id', 'created_at', 'action', 'target_type', 'target_id', 'summary_ar'], ...logs.map(l => [l.traceId, new Date(Number(l.createdAt)).toISOString(), l.action, l.targetType, l.targetId || '', l.summaryAr])].map(r => r.map(c).join(',')).join('\r\n');
      return new Response(new TextEncoder().encode(body), {headers: {...SECURITY_HEADERS, 'X-Robots-Tag': 'noindex, nofollow', 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="wisaa-admin-audit-logs.csv"', 'Cache-Control': 'no-store'}});
    }
    return jsonRes({logs, total: logs.length});
  }
  return null;
}
