// A native same-frame form submission returns the locally generated PDF as an
// HTTP attachment. No file is stored, and every submission checks the current
// account, session CSRF token, and review mode again.
const BASE = '/api/review/pdf';
const LIMIT = 24 * 1024 * 1024;
const BODY_LIMIT = LIMIT + 16 * 1024;
const HEADERS = {'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer'};
const error = (code, status) => Response.json({error:code}, {status, headers:HEADERS});

export async function reviewPdfResponse(request, env, account) {
  const url = new URL(request.url);
  if (url.pathname !== BASE && !url.pathname.startsWith(BASE + '/')) return null;
  if (url.pathname !== BASE) return error('not_found',404);
  if (request.method !== 'POST') return error('method_not_allowed',405);
  if (request.headers.get('Origin') !== url.origin) return error('csrf_rejected',403);
  const type = request.headers.get('Content-Type') || '';
  if (!/^multipart\/form-data\s*;/i.test(type)) return error('pdf_form_required',415);
  if (Number(request.headers.get('Content-Length')) > BODY_LIMIT) return error('pdf_too_large',413);
  const reader = request.body?.getReader();
  if (!reader) return error('pdf_required',400);
  let size = 0, overLimit = false;
  // Let the multipart parser consume the bounded stream directly, avoiding
  // extra full-size concatenation/copy buffers near the Worker memory limit.
  const bounded = new ReadableStream({
    async pull(controller) {
      const {done,value} = await reader.read();
      if (done) { controller.close(); return; }
      size += value.byteLength;
      if (size > BODY_LIMIT) {
        overLimit = true;
        await reader.cancel();
        controller.error(Error('pdf_too_large'));
      } else controller.enqueue(value);
    },
    cancel(reason) { return reader.cancel(reason); },
  });
  let form;
  try { form = await new Response(bounded,{headers:{'Content-Type':type}}).formData(); }
  catch { await reader.cancel().catch(()=>{}); return overLimit ? error('pdf_too_large',413) : error('invalid_pdf_form',400); }
  const fields = ['csrf','scope','mode','pdf'];
  if ([...form.keys()].length !== fields.length || fields.some(key=>form.getAll(key).length !== 1)) return error('invalid_pdf_form',400);
  if (form.get('csrf') !== account.csrf || form.get('scope') !== account.scope || form.get('mode') !== (account.reviewMode || 'reviewer')) return error('csrf_rejected',403);
  const file = form.get('pdf');
  if (!(file instanceof Blob) || file.type !== 'application/pdf') return error('pdf_required',415);
  if (file.size > LIMIT) return error('pdf_too_large',413);
  if (!/^%PDF-(?:1\.[0-7]|2\.0)(?:\s|$)/.test(await file.slice(0,16).text())) return error('pdf_required',415);
  // A header alone also matches an interrupted export. Check the final
  // trailer and referenced cross-reference section without allocating or
  // parsing another complete document in the Worker. pdf-lib emits either a
  // traditional xref table or an xref stream object; both are supported.
  const tail = await file.slice(-2048).text();
  const trailer = /(?:^|[\r\n])startxref\s+(\d+)\s+%%EOF[\t\r\n ]*$/.exec(tail);
  const offset = trailer ? Number(trailer[1]) : NaN;
  if (!Number.isSafeInteger(offset) || offset < 9 || offset >= file.size) return error('incomplete_pdf',422);
  const xref = await file.slice(offset,offset+64).text();
  if (!/^(?:xref\b|\d+\s+\d+\s+obj\b)/.test(xref)) return error('incomplete_pdf',422);
  const filename = Array.from(String(file.name || 'document.pdf').normalize('NFKC').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069/\\]/g,'')).slice(0,160).join('') || 'document.pdf';
  const encoded = encodeURIComponent(filename).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16));
  return new Response(file.stream(),{headers:{...HEADERS,
    'X-Nafs-Review-Scope':account.scope,
    'X-Nafs-Review-Mode':account.reviewMode || 'reviewer',
    'Content-Type':'application/pdf','Content-Length':String(file.size),
    'Content-Disposition':"attachment; filename=\"document.pdf\"; filename*=UTF-8''"+encoded,
  }});
}
