// Wisa'a Auth (PBKDF2-SHA256, verified linking, single-use recovery), Block Guard, DDL/Audit, T04 Delegations.
import {WisaaError, newId, randomToken, sha256Hex, cookieHeader, jsonRes, readJson} from './wisaa-http.mjs';

export const RETURN_COOKIE = '__Host-wisaa_return';
const U_RE = /^[a-z0-9][a-z0-9_.-]{2,31}$/, E_RE = /^[^\s@]{1,64}@[^\s@]{1,189}\.[^\s@]{2,24}$/, enc = new TextEncoder(), ready = new WeakSet();
export const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
export const lo = (v, n) => clip(v, n).toLowerCase();
export const err = (s, c, m = '') => { throw new WisaaError(s, c, m); };
export const q1 = (db, s, ...v) => db.prepare(s).bind(...v).first();
export const qR = (db, s, ...v) => db.prepare(s).bind(...v).run();
export const qA = async (db, s, ...v) => (await db.prepare(s).bind(...v).all()).results || [];

const ctEq = (a, b) => { let x = String(a || ''), y = String(b || ''), d = x.length ^ y.length; for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ (y.charCodeAt(i) || 0); return x.length > 0 && d === 0; };
const localMailSink = [];
export const getLocalMailSink = () => localMailSink.map(m => ({...m}));
export const clearLocalMailSink = () => { localMailSink.length = 0; };
const b64uEnc = s => btoa(String.fromCharCode(...enc.encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uDec = s => { const pad = s.replace(/-/g, '+').replace(/_/g, '/'); return new TextDecoder().decode(Uint8Array.from(atob(pad + '='.repeat((4 - pad.length % 4) % 4)), c => c.charCodeAt(0))); };
async function hmacHex(secret, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)))].map(b => b.toString(16).padStart(2, '0')).join('');
}
const oauthLinkSecret = env => String(env?.OAUTH_LINK_SIGNING_SECRET || env?.GOOGLE_CLIENT_SECRET || env?.SESSION_SECRET || '').trim();
export async function createOAuthLinkProof(env, {challengeToken, teacherId, provider, providerSub, email = '', nonce = randomToken(16), expiresAt}) {
  const sec = oauthLinkSecret(env); if (!sec || sec === 'native-private-review-no-oauth') err(503, 'oauth_link_unconfigured');
  const body = b64uEnc(JSON.stringify({c: await sha256Hex(lo(challengeToken, 128)), t: String(teacherId || ''), p: lo(provider, 24), s: clip(providerSub, 160), e: email ? lo(email, 254) : '', n: clip(nonce, 64), x: Number(expiresAt) || 0}));
  return body + '.' + await hmacHex(sec, 'wisaa-link-v1|' + body);
}
export async function verifyOAuthLinkProof(env, proof, {challengeHash, teacherId, provider, now = Date.now()}) {
  const sec = oauthLinkSecret(env); if (!sec || sec === 'native-private-review-no-oauth') err(503, 'oauth_link_unconfigured');
  const parts = typeof proof === 'string' ? proof.split('.') : [];
  if (parts.length !== 2 || !parts[0] || !/^[a-f0-9]{64}$/.test(parts[1])) err(403, 'oauth_proof_required', 'يلزم إثبات تفويض OAuth موقّع لربط الهوية الخارجية.');
  if (!ctEq(await hmacHex(sec, 'wisaa-link-v1|' + parts[0]), parts[1])) err(403, 'oauth_proof_invalid');
  let p; try { p = JSON.parse(b64uDec(parts[0])); } catch { err(403, 'oauth_proof_invalid'); }
  if (!p || !ctEq(p.c, challengeHash) || p.t !== teacherId || p.p !== provider || !clip(p.s, 160) || !clip(p.n, 64) || Number(p.x) <= now) err(403, 'oauth_proof_mismatch');
  return {providerSub: clip(p.s, 160), email: p.e ? lo(p.e, 254) : '', nonce: clip(p.n, 64)};
}
export function resolveRecoveryMail(request, env) {
  if (env?.NAFS_REVIEW81_PRIVATE === '1' || env?.GOOGLE_CLIENT_ID === 'native-private-review-no-oauth') return null;
  if (typeof env?.WISAA_RECOVERY_MAIL?.sendVerifiedRecovery === 'function') return env.WISAA_RECOVERY_MAIL;
  if (typeof env?.WISAA_MAIL_ENDPOINT === 'string' && /^https:\/\//.test(env.WISAA_MAIL_ENDPOINT) && typeof env?.WISAA_MAIL_API_KEY === 'string' && env.WISAA_MAIL_API_KEY.trim()) {
    return {async sendVerifiedRecovery(m) {
      const r = await fetch(env.WISAA_MAIL_ENDPOINT, {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + env.WISAA_MAIL_API_KEY.trim()}, body: JSON.stringify({to: m.to, purpose: 'password_reset', token: m.token, expiresAt: m.expiresAt})});
      return r.ok;
    }};
  }
  let host = ''; try { host = new URL(request.url).hostname; } catch {}
  if (env?.WISAA_LOCAL_MAIL_SINK === '1' && ['localhost', '127.0.0.1', '[::1]'].includes(host)) {
    return {async sendVerifiedRecovery(m) {
      localMailSink.push({teacherId: m.teacherId, to: m.to, token: m.token, expiresAt: m.expiresAt, receivedAt: Date.now()});
      if (localMailSink.length > 50) localMailSink.shift();
      return true;
    }};
  }
  return null;
}
export function safeWisaaNext(r) {
  const s = String(r || '').trim();
  if (!s.startsWith('/') || s.startsWith('//') || /[\u0000-\u001f\\\s]/.test(s)) return '';
  try { const u = new URL(s, 'https://w.local'); return u.origin === 'https://w.local' && !u.username && !u.password && /^\/wisaa(?:\/|$)/.test(u.pathname) && !/^\/wisaa\/login(?:\/|$)/.test(u.pathname) ? u.pathname + u.search + u.hash : ''; } catch { return ''; }
}
async function pbkdf2(pw, salt) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const s = new Uint8Array((String(salt || '').match(/.{1,2}/g) || []).map(x => parseInt(x, 16)));
  return [...new Uint8Array(await crypto.subtle.deriveBits({name: 'PBKDF2', salt: s, iterations: 100000, hash: 'SHA-256'}, k, 256))].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function ensureAuthAdminTables(db) {
  if (!db || ready.has(db)) return;
  await db.batch('auth_credentials(teacher_id PRIMARY KEY,username_norm UNIQUE,email_norm UNIQUE,password_salt,password_hash,password_algo,failed_attempts,locked_until,created_at,updated_at)|auth_identities(id PRIMARY KEY,teacher_id,provider,provider_sub,email_norm,verified_at,linked_at,UNIQUE(provider,provider_sub))|account_recovery_tokens(token_hash PRIMARY KEY,teacher_id,purpose,challenge_meta,created_at,expires_at,consumed_at,requester_hash)|review_delegations(id PRIMARY KEY,assessment_id,scope_id,owner_id,delegate_teacher_id,token_hash UNIQUE,role,expires_at,revoked_at,decision_json,created_at,updated_at)|feature_flags(flag_key PRIMARY KEY,enabled,config_json,updated_by,updated_at)|user_blocks(teacher_id PRIMARY KEY,reason,blocked_by,blocked_at,unblocked_at)|admin_audit_logs(id PRIMARY KEY,actor_id,action,target_type,target_id,summary_ar,meta_json,trace_id,created_at)|archive_rights(id PRIMARY KEY,resource_id,url_hash,content_hash,denied_json,revoked,reason,actor_id,updated_at)'.split('|').map(t => db.prepare('CREATE TABLE IF NOT EXISTS wisaa_' + t)));
  ready.add(db);
}

export async function auditLog(db, aid, act, tt, tid, sum, meta = {}, now = Date.now()) {
  const sf = {}, auditId = newId('aud'), traceId = newId('trc');
  for (const [k, v] of Object.entries(meta || {})) if (!/pass|secret|token|cookie|student/i.test(k)) sf[k] = typeof v === 'string' ? clip(v, 120) : v;
  try { await qR(db, 'INSERT INTO wisaa_admin_audit_logs VALUES(?,?,?,?,?,?,?,?,?)', auditId, String(aid || 'sys'), act, tt, tid ? String(tid) : null, clip(sum || act, 200), JSON.stringify(sf), traceId, now); } catch {}
  return {auditId, traceId};
}

export async function assertNotBlocked(db, tid) {
  if (!db || !tid) return;
  try { if (await q1(db, 'SELECT 1 ok FROM wisaa_user_blocks WHERE teacher_id=? AND unblocked_at IS NULL', String(tid))) err(403, 'account_suspended'); }
  catch (e) { if (e instanceof WisaaError) throw e; }
}

const chkPw = p => { const s = String(p || ''); if (s.length < 8 || s.length > 128 || /^\s+$/.test(s)) err(422, 'weak_password'); return s; };
const flagOn = async (db, k, fb = true) => { try { const r = await q1(db, 'SELECT enabled FROM wisaa_feature_flags WHERE flag_key=?', k); return r ? r.enabled === 1 : fb; } catch { return fb; } };
async function mkSess(db, tid, now) {
  const tok = randomToken(32), csrf = randomToken(32);
  await qR(db, 'INSERT INTO classroom_sessions VALUES(?,?,?,?)', await sha256Hex(tok), tid, csrf, now + 604800000);
  return {csrf, setCookie: cookieHeader('__Host-nafs_teacher', tok, 604800)};
}
async function chkCol(db, e, u, self = '') {
  if (e && (await q1(db, 'SELECT id FROM classroom_teachers WHERE LOWER(email)=? AND id<>?', e, self) || await q1(db, 'SELECT teacher_id FROM wisaa_auth_credentials WHERE email_norm=? AND teacher_id<>?', e, self))) err(409, self ? 'identity_belongs_to_other_account' : 'identity_conflict');
  if (u && await q1(db, 'SELECT teacher_id FROM wisaa_auth_credentials WHERE username_norm=? AND teacher_id<>?', u, self)) err(409, 'username_taken');
}
async function putTok(db, tid, purp, meta, ttl, reqH, now) {
  const tok = randomToken(32), exp = now + ttl;
  await qR(db, 'INSERT INTO wisaa_account_recovery_tokens VALUES(?,?,?,?,?,?,NULL,?)', await sha256Hex(tok), tid, purp, meta, now, exp, reqH);
  return {tok, exp};
}
async function credStmts(db, tid, u, e, pw, now) {
  const salt = randomToken(16), hash = await pbkdf2(pw, salt);
  return [
    db.prepare("INSERT OR REPLACE INTO wisaa_auth_credentials VALUES(?,?,?,?,?,'pbkdf2_sha256_100k',0,NULL,?,?)").bind(tid, u || null, e || null, salt, hash, now, now),
    db.prepare("INSERT OR REPLACE INTO wisaa_auth_identities VALUES(?,?,'password',?,?,?,?)").bind(newId('aid'), tid, u || e || tid, e || null, now, now),
  ];
}

export async function handleAuthApi(request, env, ctx, {auth, db, now, sameOriginCookieWrite}) {
  const p = new URL(request.url).pathname, m = request.method;
  if (!p.startsWith('/api/wisaa/auth/')) return null;
  const sub = p.slice(16);

  if (sub === 'providers' && m === 'GET') {
    const pw = db ? await flagOn(db, 'password_auth_enabled', true) : true;
    return jsonRes({providers: {
      google: {enabled: Boolean(env?.GOOGLE_CLIENT_ID && env?.GOOGLE_CLIENT_SECRET && env.GOOGLE_CLIENT_ID !== 'native-private-review-no-oauth')},
      password: {enabled: pw},
      apple: {enabled: Boolean((db ? await flagOn(db, 'apple_sso_enabled', false) : false) && env?.APPLE_CLIENT_ID && env?.APPLE_TEAM_ID), readyForConfig: true},
      microsoft: {enabled: Boolean(env?.MICROSOFT_SSO_CLIENT_ID && env?.MICROSOFT_SSO_TENANT), readyForConfig: true},
      guest: {enabled: true},
    }});
  }
  if (sub === 'return' && m === 'POST') {
    sameOriginCookieWrite(request);
    const next = safeWisaaNext((await readJson(request, 2048)).next);
    return jsonRes({ok: true, next: next || null}, 200, {'Set-Cookie': cookieHeader(RETURN_COOKIE, next ? encodeURIComponent(next) : '', next ? 600 : 0)});
  }
  if (sub === 'identities' && m === 'GET') {
    const a = await auth(0); await ensureAuthAdminTables(db);
    const list = await qA(db, 'SELECT id,provider,email_norm email,verified_at verifiedAt,linked_at linkedAt FROM wisaa_auth_identities WHERE teacher_id=?', a.teacherId);
    const c = await q1(db, 'SELECT username_norm username FROM wisaa_auth_credentials WHERE teacher_id=?', a.teacherId);
    const t = await q1(db, 'SELECT google_sub,email FROM classroom_teachers WHERE id=?', a.teacherId);
    if (t?.google_sub && !t.google_sub.startsWith('local:') && !list.some(x => x.provider === 'google')) list.unshift({id: 'google_primary', provider: 'google', email: t.email});
    return jsonRes({identities: list, username: c?.username || null});
  }
  if (m !== 'POST') return null;
  await ensureAuthAdminTables(db);
  if (sub === 'register' || sub === 'login') {
    sameOriginCookieWrite(request);
    if (!await flagOn(db, 'password_auth_enabled', true)) err(403, 'password_auth_disabled');
    const b = await readJson(request, 8192);
    if (sub === 'register') {
      const e = b.email ? lo(b.email, 254) : '', u = b.username ? lo(b.username, 40) : '', name = clip(b.name, 100), pw = chkPw(b.password);
      if ((!e && !u) || (e && !E_RE.test(e)) || (u && !U_RE.test(u)) || name.length < 2) err(422, 'invalid_registration');
      await chkCol(db, e, u);
      const tid = randomToken(16);
      await db.batch([db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(tid, 'local:' + tid, e || `${u}@local.wisaa.invalid`, name, '', now), ...(await credStmts(db, tid, u, e, pw, now))]);
      const s = await mkSess(db, tid, now);
      await auditLog(db, tid, 'auth_register', 'teacher', tid, '', {}, now);
      return jsonRes({ok: true, teacher: {id: tid, name, username: u || null}, csrf: s.csrf}, 201, {'Set-Cookie': s.setCookie});
    }
    const idn = lo(b.identifier || b.email || b.username, 254), pw = String(b.password || '');
    if (!idn || !pw) err(400, 'credentials_required');
    const c = await q1(db, 'SELECT c.*,t.name FROM wisaa_auth_credentials c JOIN classroom_teachers t ON t.id=c.teacher_id WHERE c.email_norm=? OR c.username_norm=?', idn, idn);
    if (!c) { await pbkdf2(pw, '0'.repeat(32)); err(401, 'invalid_credentials'); }
    if (c.locked_until && Number(c.locked_until) > now) err(429, 'account_temporarily_locked');
    await assertNotBlocked(db, c.teacher_id);
    if (!ctEq(await pbkdf2(pw, c.password_salt), c.password_hash)) {
      const f = Number(c.failed_attempts || 0) + 1;
      await qR(db, 'UPDATE wisaa_auth_credentials SET failed_attempts=?,locked_until=?,updated_at=? WHERE teacher_id=?', f, f >= 5 ? now + 900000 : null, now, c.teacher_id);
      err(401, 'invalid_credentials');
    }
    await qR(db, 'UPDATE wisaa_auth_credentials SET failed_attempts=0,locked_until=NULL,updated_at=? WHERE teacher_id=?', now, c.teacher_id);
    const s = await mkSess(db, c.teacher_id, now);
    return jsonRes({ok: true, teacher: {id: c.teacher_id, name: c.name, username: c.username_norm}, csrf: s.csrf}, 200, {'Set-Cookie': s.setCookie});
  }
  let recoveryMail = null;
  if (sub === 'recovery/request' || sub === 'recovery/redeem') {
    sameOriginCookieWrite(request);
    // A private review uses only its gateway identity. No mail and no inline code,
    // even for test-clock or legacy preview configurations.
    recoveryMail = resolveRecoveryMail(request, env);
    if (!recoveryMail) {
      err(503, 'recovery_unavailable', 'خدمة إرسال رمز الاسترداد غير متاحة في هذه البيئة.');
    }
  }
  if (sub === 'recovery/request') {
    const mail = recoveryMail;
    const idn = lo((await readJson(request, 4096)).identifier, 254); if (!idn) err(400, 'identifier_required');
    const ipH = await sha256Hex('rec|' + (request.headers.get('CF-Connecting-IP') || 'local').split(',')[0].trim());
    if (Number((await q1(db, 'SELECT COUNT(*) c FROM wisaa_account_recovery_tokens WHERE requester_hash=? AND created_at>?', ipH, now - 900000))?.c || 0) >= 10) err(429, 'recovery_rate_limited');
    const c = await q1(db, 'SELECT teacher_id,email_norm FROM wisaa_auth_credentials WHERE email_norm=? OR username_norm=?', idn, idn);
    if (c?.email_norm && E_RE.test(c.email_norm) && !c.email_norm.endsWith('.invalid')) {
      const deliver = async () => {
        const {tok, exp} = await putTok(db, c.teacher_id, 'password_reset', null, 900000, ipH, now);
        // Internal binding must match the verified address to the teacher before dispatch.
        let sent = false;
        try {
          sent = await mail.sendVerifiedRecovery({teacherId:c.teacher_id, to:c.email_norm, token:tok, expiresAt:exp}) === true;
        } catch { /* Never log the message, address or provider error. */ }
        if (!sent) await qR(db, 'UPDATE wisaa_account_recovery_tokens SET consumed_at=? WHERE token_hash=? AND consumed_at IS NULL', now, await sha256Hex(tok));
        await auditLog(db, c.teacher_id, sent ? 'auth_recovery_requested' : 'auth_recovery_delivery_failed', 'teacher', c.teacher_id, '', {}, now);
      };
      if (ctx?.waitUntil) ctx.waitUntil(deliver());
      else await deliver();
    }
    return jsonRes({ok: true, singleUse: true, expiresInMinutes: 15});
  }
  if (sub === 'recovery/redeem') {
    const b = await readJson(request, 4096), tok = lo(b.token, 128), pw = chkPw(b.newPassword);
    if (!/^[a-f0-9]{64}$/.test(tok)) err(410, 'recovery_token_invalid_or_used');
    const cl = await q1(db, "UPDATE wisaa_account_recovery_tokens SET consumed_at=? WHERE token_hash=? AND purpose='password_reset' AND consumed_at IS NULL AND expires_at>? RETURNING teacher_id", now, await sha256Hex(tok), now);
    if (!cl?.teacher_id) err(410, 'recovery_token_invalid_or_used');
    await assertNotBlocked(db, cl.teacher_id);
    const salt = randomToken(16), hash = await pbkdf2(pw, salt);
    await db.batch([
      db.prepare('UPDATE wisaa_auth_credentials SET password_salt=?,password_hash=?,failed_attempts=0,locked_until=NULL,updated_at=? WHERE teacher_id=?').bind(salt, hash, now, cl.teacher_id),
      db.prepare('DELETE FROM classroom_sessions WHERE teacher_id=?').bind(cl.teacher_id),
      db.prepare("UPDATE wisaa_account_recovery_tokens SET consumed_at=COALESCE(consumed_at,?) WHERE teacher_id=? AND purpose='password_reset' AND consumed_at IS NULL").bind(now, cl.teacher_id),
    ]);
    await auditLog(db, cl.teacher_id, 'auth_recovery_redeemed', 'teacher', cl.teacher_id, '', {}, now);
    return jsonRes({ok: true, singleUseConsumed: true, sessionsRevoked: true});
  }
  if (sub === 'link/start') {
    const a = await auth(1), prov = lo((await readJson(request, 2048)).provider || 'password', 24);
    if (!['password', 'google', 'apple', 'microsoft', 'sso'].includes(prov)) err(422, 'invalid_provider');
    const {tok, exp} = await putTok(db, a.teacherId, 'link_verify', prov, 600000, a.teacherId, now);
    return jsonRes({ok: true, challengeToken: tok, provider: prov, expiresAt: exp}, 201);
  }
  if (sub === 'link/confirm') {
    const a = await auth(1), b = await readJson(request, 4096), tok = lo(b.challengeToken, 128);
    if (!/^[a-f0-9]{64}$/.test(tok)) err(410, 'link_challenge_invalid');
    const tH = await sha256Hex(tok), rec = await q1(db, "SELECT teacher_id,challenge_meta FROM wisaa_account_recovery_tokens WHERE token_hash=? AND purpose='link_verify' AND consumed_at IS NULL AND expires_at>?", tH, now);
    if (!rec || rec.teacher_id !== a.teacherId) err(403, 'ownership_verification_failed');
    const prov = rec.challenge_meta || 'password', e = b.email ? lo(b.email, 254) : lo(a.email, 254);
    let st;
    if (prov === 'password') {
      const pw = chkPw(b.password), u = b.username ? lo(b.username, 40) : '';
      if ((u && !U_RE.test(u)) || (e && !E_RE.test(e))) err(422, 'invalid_identifier');
      await chkCol(db, e, u, a.teacherId);
      st = await credStmts(db, a.teacherId, u, e, pw, now);
    } else {
      // Never trust client-supplied providerSub: require cryptographic server-signed OAuth proof bound to this challenge & teacher.
      const verified = await verifyOAuthLinkProof(env, b.oauthProof, {challengeHash: tH, teacherId: a.teacherId, provider: prov, now});
      const s = verified.providerSub, ve = verified.email || e;
      if (ve && !E_RE.test(ve)) err(422, 'invalid_identifier');
      const ex = await q1(db, 'SELECT teacher_id FROM wisaa_auth_identities WHERE provider=? AND provider_sub=?', prov, s);
      if (ex && ex.teacher_id !== a.teacherId) err(409, 'identity_belongs_to_other_account');
      if (prov === 'google' && await q1(db, 'SELECT id FROM classroom_teachers WHERE google_sub=? AND id<>?', s, a.teacherId)) err(409, 'identity_belongs_to_other_account');
      if (ve) await chkCol(db, ve, '', a.teacherId);
      st = [db.prepare('INSERT OR REPLACE INTO wisaa_auth_identities VALUES(?,?,?,?,?,?,?)').bind(newId('aid'), a.teacherId, prov, s, ve || null, now, now)];
    }
    if (!Number((await qR(db, 'UPDATE wisaa_account_recovery_tokens SET consumed_at=? WHERE token_hash=? AND teacher_id=? AND consumed_at IS NULL AND expires_at>?', now, tH, a.teacherId, now)).meta?.changes || 0)) err(410, 'link_challenge_invalid');
    await db.batch(st);
    await auditLog(db, a.teacherId, 'auth_identity_linked', 'teacher', a.teacherId, '', {prov}, now);
    return jsonRes({ok: true, linked: true, provider: prov});
  }
  return null;
}

export async function handleDelegationApi(request, env, ctx, {auth, db, now}) {
  const p = new URL(request.url).pathname, m = request.method;
  let x = /^\/api\/wisaa\/assessments\/([A-Za-z0-9_]+)\/delegations(?:\/([A-Za-z0-9_]+)\/revoke)?$/.exec(p);
  if (x) {
    const [, asmId, delId] = x; await ensureAuthAdminTables(db);
    if (delId && m === 'POST') {
      const a = await auth(1); try { await readJson(request, 4096); } catch {}
      if (!Number((await qR(db, 'UPDATE wisaa_review_delegations SET revoked_at=?,updated_at=? WHERE id=? AND assessment_id=? AND scope_id=? AND (owner_id=? OR ?=1) AND revoked_at IS NULL', now, now, delId, asmId, a.scopeId, a.teacherId, a.role === 'director' ? 1 : 0)).meta?.changes || 0)) err(404, 'delegation_not_found');
      await auditLog(db, a.teacherId, 'delegation_revoked', 'assessment', asmId, '', {delId}, now);
      return jsonRes({ok: true, revoked: true, delegationId: delId, revokedAt: now});
    }
    const a = await auth(m === 'POST'), asm = await q1(db, 'SELECT id,owner_id FROM wisaa_saved_assessments WHERE id=? AND scope_id=?', asmId, a.scopeId);
    if (!asm || (asm.owner_id !== a.teacherId && a.role !== 'director')) err(404, 'assessment_not_found');
    if (m === 'GET') {
      const rs = await qA(db, 'SELECT d.id,d.delegate_teacher_id delegateTeacherId,t.name delegateName,d.role,d.expires_at expiresAt,d.revoked_at revokedAt,d.decision_json decisionJson,d.created_at createdAt FROM wisaa_review_delegations d LEFT JOIN classroom_teachers t ON t.id=d.delegate_teacher_id WHERE d.assessment_id=? AND d.scope_id=? ORDER BY d.created_at DESC LIMIT 50', asmId, a.scopeId);
      return jsonRes({delegations: rs.map(r => ({...r, state: r.revokedAt ? 'revoked' : Number(r.expiresAt) <= now ? 'expired' : 'active', decision: r.decisionJson ? JSON.parse(r.decisionJson) : null, decisionJson: undefined}))});
    }
    if (m === 'POST') {
      const b = await readJson(request, 8192);
      let did = clip(b.delegateTeacherId, 80);
      if (!did && b.delegateEmail) did = (await q1(db, 'SELECT id FROM classroom_teachers WHERE LOWER(email)=?', lo(b.delegateEmail, 254)))?.id || '';
      if (!did && b.delegateUsername) did = (await q1(db, 'SELECT teacher_id FROM wisaa_auth_credentials WHERE username_norm=?', lo(b.delegateUsername, 40)))?.teacher_id || '';
      const t = did ? await q1(db, 'SELECT id,name FROM classroom_teachers WHERE id=?', did) : null;
      if (!t) err(404, 'delegate_not_found');
      if (did === asm.owner_id) err(422, 'cannot_delegate_to_owner');
      const exp = Number.isFinite(Number(b.expiresAt)) && Number(b.expiresAt) > now ? Math.min(now + 2592000000, Math.trunc(Number(b.expiresAt))) : now + Math.max(1, Math.min(168, Number(b.expiresHours) || 24)) * 3600000;
      const role = ['sme_reviewer', 'subject_supervisor', 'curriculum_specialist', 'senior_teacher', 'department_head'].includes(String(b.role || '')) ? String(b.role) : 'sme_reviewer';
      const id = newId('del'), tok = randomToken(32);
      await qR(db, 'INSERT INTO wisaa_review_delegations VALUES(?,?,?,?,?,?,?,?,NULL,NULL,?,?)', id, asm.id, a.scopeId, a.teacherId, did, await sha256Hex(tok), role, exp, now, now);
      await auditLog(db, a.teacherId, 'delegation_created', 'assessment', asm.id, '', {id, did, exp}, now);
      return jsonRes({delegation: {id, assessmentId: asm.id, delegateTeacherId: did, delegateName: t.name || '', role, expiresAt: exp, state: 'active'}, token: tok, reviewPath: '/wisaa/review?delegation=' + encodeURIComponent(tok)}, 201);
    }
  }
  x = /^\/api\/wisaa\/assessments\/delegated\/([a-f0-9]{64})(?:\/(decision))?$/.exec(p);
  if (x) {
    const [, tok, sub] = x; await ensureAuthAdminTables(db);
    const a = await auth(sub === 'decision'), d = await q1(db, 'SELECT * FROM wisaa_review_delegations WHERE token_hash=?', await sha256Hex(tok));
    if (!d) err(404, 'delegation_not_found');
    if (d.revoked_at !== null || Number(d.expires_at) <= now) err(410, 'delegation_expired_or_revoked');
    if (d.delegate_teacher_id !== a.teacherId) err(403, 'delegation_wrong_reviewer');
    const asm = await q1(db, 'SELECT id,title,track_id,version,status,forms_json FROM wisaa_saved_assessments WHERE id=? AND scope_id=?', d.assessment_id, d.scope_id);
    if (!asm) err(404, 'assessment_not_found');
    if (!sub && m === 'GET') {
      let fd = {}; try { fd = JSON.parse(asm.forms_json || '{}'); } catch {}
      return jsonRes({delegation: {id: d.id, assessmentId: asm.id, role: d.role, expiresAt: Number(d.expires_at), state: 'active', decision: d.decision_json ? JSON.parse(d.decision_json) : null}, assessment: {id: asm.id, title: asm.title, trackId: asm.track_id, version: Number(asm.version), status: asm.status, forms: Array.isArray(fd.forms) ? fd.forms : []}});
    }
    if (sub === 'decision' && m === 'POST') {
      const b = await readJson(request, 8192), dec = lo(b.decision, 32), note = clip(b.note, 1000);
      if (!['approved', 'needs_revision', 'rejected'].includes(dec) || (dec !== 'approved' && note.length < 8)) err(422, 'invalid_decision');
      const rec = {decision: dec, note, reviewerId: a.teacherId, reviewerRole: d.role, assessmentVersion: Number(asm.version), reviewedAt: new Date(now).toISOString()};
      if (!Number((await qR(db, 'UPDATE wisaa_review_delegations SET decision_json=?,updated_at=? WHERE id=? AND delegate_teacher_id=? AND revoked_at IS NULL AND expires_at>?', JSON.stringify(rec), now, d.id, a.teacherId, now)).meta?.changes || 0)) err(410, 'delegation_expired_or_revoked');
      await auditLog(db, a.teacherId, 'delegation_decision', 'assessment', asm.id, '', {delId: d.id, dec}, now);
      return jsonRes({ok: true, delegationId: d.id, assessmentId: asm.id, decision: rec});
    }
  }
  return null;
}
