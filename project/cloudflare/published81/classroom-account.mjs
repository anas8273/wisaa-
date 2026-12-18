const canonicalOrigin = 'https://upgrade-nafes.top';

export const CLASSROOM_DB_NOW = "CAST(unixepoch('subsec')*1000 AS INTEGER)";
export const isClassroomId = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);

export class ClassroomRequestError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export function requireClassroomOrigin(request, env) {
  const origin = env.CLASSROOM_ORIGIN || canonicalOrigin;
  if (new URL(request.url).origin !== origin) throw new ClassroomRequestError(403, 'origin_rejected');
  return origin;
}

export async function classroomDigest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function readClassroomAccount(request, env, ctx, previous) {
  const origin = requireClassroomOrigin(request, env);
  const tokens = (request.headers.get('Cookie') || '').split(';').map(part => part.trim())
    .filter(part => part.startsWith('__Host-nafs_teacher='));
  const token = tokens.length === 1 ? tokens[0].slice('__Host-nafs_teacher='.length) : '';
  if (!/^[a-f0-9]{64}$/.test(token)) throw new ClassroomRequestError(401, 'login_required');
  const response = await previous.fetch(new Request(origin + '/api/classroom/me', {headers: request.headers}), env, ctx);
  if (!response.ok) {
    const status = [401, 403].includes(response.status) ? response.status : 503;
    throw new ClassroomRequestError(status, status === 401 ? 'login_required' : 'account_unavailable');
  }
  const {teacher, csrf} = await response.json();
  if (!isClassroomId(teacher?.id) || typeof csrf !== 'string') throw new ClassroomRequestError(401, 'login_required');
  return {teacher, csrf, origin, sessionHash: await classroomDigest(token)};
}

export function assertClassroomWrite(request, account) {
  if (request.headers.get('Origin') !== account.origin || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    throw new ClassroomRequestError(403, 'origin_rejected');
  }
  if (request.headers.get('X-CSRF-Token') !== account.csrf) throw new ClassroomRequestError(403, 'csrf_rejected');
}

export function classroomSessionWhere(account) {
  return {
    sql: 'EXISTS(SELECT 1 FROM classroom_sessions authorized_session WHERE authorized_session.token_hash=? AND authorized_session.teacher_id=? AND authorized_session.csrf=? AND authorized_session.expires_at>' + CLASSROOM_DB_NOW + ')',
    values: [account.sessionHash, account.teacher.id, account.csrf],
  };
}

export async function classroomJsonInput(request, maxBytes = 2048) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new ClassroomRequestError(415, 'json_required');
  }
  if (Number(request.headers.get('Content-Length')) > maxBytes) throw new ClassroomRequestError(413, 'request_too_large');
  const reader = request.body?.getReader();
  if (!reader) throw new ClassroomRequestError(400, 'invalid_json');
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new ClassroomRequestError(413, 'request_too_large');
    }
    text += decoder.decode(part.value, {stream: true});
  }
  try {
    const result = JSON.parse(text + decoder.decode());
    if (result && typeof result === 'object' && !Array.isArray(result)) return result;
  } catch {
    // Malformed and non-object input share the same public error.
  }
  throw new ClassroomRequestError(400, 'invalid_json');
}
