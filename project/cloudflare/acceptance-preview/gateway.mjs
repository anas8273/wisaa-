const accessPath = '/__preview/access';
const defaultDestination = '/classroom';
const destinations = new Set(['/activation', '/admin', '/admin/activation']);
const cookieName = '__Host-nafs_preview';
const lifetime = 8 * 60 * 60;
const keyPattern = /^[a-f0-9]{64}$/;
const dnsLabel = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const previewOriginPattern = new RegExp('^https://(' + dnsLabel + ')\\.' + dnsLabel + '\\.workers\\.dev$');
const acceptanceDomain = 'https://acceptance.upgrade-nafes.top';
const publicWorker = 'upgrade-nafes-preview';
const maxFormBytes = 256;
const encoder = new TextEncoder();
const secretBytes = hex => Uint8Array.from(hex.match(/../g), byte => parseInt(byte, 16));
const hexBytes = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
const hmacKey = key => crypto.subtle.importKey('raw', secretBytes(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const credentialMessage = encoder.encode('nafs-private-acceptance-preview-access-v1');
const sessionMessage = (origin, payload) => encoder.encode('nafs-private-acceptance-preview-cookie-v1\n' + origin + '\n' + payload);

function secureHeaders(headers) {
  headers.set('Cache-Control', 'private, no-store');
  headers.set('CDN-Cache-Control', 'no-store');
  headers.set('Cloudflare-CDN-Cache-Control', 'no-store');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  headers.set('X-Content-Type-Options', 'nosniff');
}

function reply(request, body, status, headers = {}) {
  const result = new Response(request.method === 'HEAD' ? null : body, { status, headers });
  secureHeaders(result.headers);
  return result;
}

function gatePath(destination) {
  return destinations.has(destination) ? accessPath + '?continue=' + encodeURIComponent(destination) : accessPath;
}

function accessForm(request, destination, status = 200) {
  const mistake = status === 401 ? '<p role="alert">مفتاح المعاينة غير صحيح.</p>' : '';
  const response = reply(request, '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1"><title>معاينة نافس الخاصة</title>'
    + '<style>body{font:1rem/1.6 system-ui;background:#f4f7fb;color:#142139;margin:0;padding:clamp(1rem,5vw,3rem)}'
    + 'main{max-width:30rem;margin:5vh auto;background:white;border:1px solid #d5dde8;border-radius:1rem;padding:1.5rem}'
    + 'h1{margin:0 0 .4rem}label,input,button{display:block}input,button{font:inherit;margin:.65rem 0;padding:.55rem .8rem;border-radius:.4rem}'
    + 'input{box-sizing:border-box;width:100%;border:1px solid #66768a}button{background:#173b66;color:white;border:1px solid #173b66}'
    + 'input:focus-visible,button:focus-visible{outline:3px solid #3971b4;outline-offset:2px}[role=alert]{color:#9a2424}</style>'
    + '<main><h1>معاينة نافس الخاصة</h1><p>أدخل مفتاح المعاينة لفتح الصفحة، ثم سجّل الدخول بحساب Google عند الطلب.</p>'
    + mistake + '<form method="post" action="' + gatePath(destination) + '"><label for="preview-key">مفتاح المعاينة</label>'
    + '<input id="preview-key" name="key" type="password" dir="ltr" autocomplete="off" autocapitalize="none" spellcheck="false" required maxlength="64">'
    + '<button type="submit">فتح المعاينة</button></form></main></html>', status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    'X-Frame-Options': 'DENY',
  });
  // A same-origin form POST must send its Origin to pass the CSRF check.
  response.headers.set('Referrer-Policy', 'same-origin');
  return response;
}

function readCookies(request) {
  const cookies = (request.headers.get('Cookie') || '').split(';').map(cookie => cookie.trim()).filter(Boolean);
  const preview = cookies.filter(cookie => cookie.split('=', 1)[0].trim() === cookieName);
  const rest = cookies.filter(cookie => !preview.includes(cookie));
  return { token: preview.length === 1 ? preview[0].slice(cookieName.length + 1) : '', rest };
}

async function hasSession(token, secret, origin) {
  const match = token.match(/^(\d{10})\.([a-f0-9]{32})\.([a-f0-9]{64})$/);
  if (!match) return false;
  const now = Math.floor(Date.now() / 1000);
  const expires = Number(match[1]);
  if (expires <= now || expires > now + lifetime) return false;
  return crypto.subtle.verify('HMAC', await hmacKey(secret), secretBytes(match[3]), sessionMessage(origin, match[1] + '.' + match[2]));
}

async function createSession(secret, origin) {
  const expires = Math.floor(Date.now() / 1000) + lifetime;
  const nonce = hexBytes(crypto.getRandomValues(new Uint8Array(16)));
  const payload = expires + '.' + nonce;
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), sessionMessage(origin, payload));
  return cookieName + '=' + payload + '.' + hexBytes(signature)
    + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + lifetime;
}

async function readCredential(request) {
  const mediaType = request.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase();
  const encoding = request.headers.get('Content-Encoding');
  if (mediaType !== 'application/x-www-form-urlencoded' || encoding && encoding !== 'identity') return { status: 415 };
  if (Number(request.headers.get('Content-Length')) > maxFormBytes) return { status: 413 };
  const reader = request.body?.getReader();
  if (!reader) return { status: 400 };
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '';
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxFormBytes) {
        await reader.cancel();
        return { status: 413 };
      }
      text += decoder.decode(value, { stream: true });
    }
    const fields = new URLSearchParams(text + decoder.decode());
    return fields.size === 1 && fields.has('key') ? { key: fields.get('key') } : { status: 400 };
  } catch {
    await reader.cancel().catch(() => {});
    return { status: 400 };
  }
}

function navigation(request) {
  return request.method === 'GET' && (
    request.headers.get('Sec-Fetch-Dest') === 'document'
    || !request.headers.has('Sec-Fetch-Dest') && request.headers.get('Accept')?.includes('text/html')
  );
}

export function createAcceptancePreview(canonical) {
  if (typeof canonical?.fetch !== 'function') throw new TypeError('A canonical Worker is required');
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const origin = env?.PREVIEW_ORIGIN;
      const secret = env?.PREVIEW_ACCESS_KEY;
      const namedHost = typeof origin === 'string' ? origin.match(previewOriginPattern) : null;
      const isolatedOrigin = origin === acceptanceDomain || (namedHost && namedHost[1] !== publicWorker);
      if (!isolatedOrigin || url.origin !== origin || origin !== env.CLASSROOM_ORIGIN) {
        return reply(request, 'Not found', 404);
      }
      // Provision this from 32 CSPRNG bytes. Reject malformed and obvious placeholder values.
      if (typeof secret !== 'string' || !keyPattern.test(secret) || new Set(secret).size < 8) {
        return reply(request, 'Preview unavailable', 503);
      }

      try {
        if (url.pathname === accessPath) {
          let destination = defaultDestination;
          if (url.search) {
            const continued = url.searchParams.get('continue');
            if (url.searchParams.size !== 1 || !destinations.has(continued)) return reply(request, 'Invalid preview request', 400);
            destination = continued;
          }
          if (request.method === 'GET' || request.method === 'HEAD') return accessForm(request, destination);
          if (request.method !== 'POST') return reply(request, 'Method not allowed', 405, { Allow: 'GET, HEAD, POST' });
          const site = request.headers.get('Sec-Fetch-Site');
          if (request.headers.get('Origin') !== origin || (site && site !== 'same-origin')) {
            return reply(request, 'Forbidden', 403);
          }
          const form = await readCredential(request);
          if (form.status) return reply(request, 'Invalid preview request', form.status);
          // HMAC verification uses constant-time comparison without exposing the access key.
          if (!keyPattern.test(form.key)
            || !await crypto.subtle.verify('HMAC', await hmacKey(secret),
              await crypto.subtle.sign('HMAC', await hmacKey(form.key), credentialMessage), credentialMessage)) {
            return accessForm(request, destination, 401);
          }
          return reply(request, null, 303, { Location: destination, 'Set-Cookie': await createSession(secret, origin) });
        }
        if (url.pathname === '/__preview' || url.pathname.startsWith('/__preview/')) return reply(request, 'Not found', 404);

        const { token, rest } = readCookies(request);
        if (!await hasSession(token, secret, origin)) {
          if (!url.pathname.startsWith('/api/') && navigation(request)) {
            return reply(request, null, 303, { Location: gatePath(url.pathname) });
          }
          return reply(request, 'Preview access required', 401);
        }
        const headers = new Headers(request.headers);
        if (rest.length) headers.set('Cookie', rest.join('; '));
        else headers.delete('Cookie');
        // Retain the original request details for the application's OAuth callback and CSRF checks.
        const response = await canonical.fetch(new Request(request, { headers }), env, ctx);
        const privateResponse = new Response(response.body, response);
        secureHeaders(privateResponse.headers);
        if (destinations.has(url.pathname) && response.headers.get('Referrer-Policy') === 'same-origin') {
          privateResponse.headers.set('Referrer-Policy', 'same-origin');
        }
        return privateResponse;
      } catch {
        return reply(request, 'Preview unavailable', 503);
      }
    },
  };
}
