// Pure-ESM ZIP writer/reader for Wisa'a (وِساع). Runs in Cloudflare Workers and Node 22+.
// - buildZip(files, {compress}) : stored entries by default (sync, returns Uint8Array);
//   with {compress:true} entries are deflated via CompressionStream('deflate-raw') and a Promise is returned.
// - buildZipStored(files)        : always sync, stored.
// - readZip(bytes, opts)         : async, methods 0 (store) and 8 (deflate), central-directory validated,
//   rejects encrypted entries, zip64, path traversal and zip bombs with ZipError codes.
// - readZipStoredSync(bytes)     : sync reader for stored-only archives (used by legacy helpers).

const encoder = new TextEncoder();
const utf8 = new TextDecoder('utf-8');

export class ZipError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'ZipError';
    this.code = code;
  }
}

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function toBytes(content) {
  if (content instanceof Uint8Array) return content;
  if (content instanceof ArrayBuffer) return new Uint8Array(content);
  if (ArrayBuffer.isView(content)) return new Uint8Array(content.buffer, content.byteOffset, content.byteLength);
  return encoder.encode(String(content ?? ''));
}

async function streamTransform(bytes, stream) {
  const writer = stream.writable.getWriter();
  const done = (async () => {
    const chunks = [];
    let total = 0;
    const reader = stream.readable.getReader();
    for (;;) {
      const { value, done: end } = await reader.read();
      if (end) break;
      chunks.push(value);
      total += value.length;
    }
    const out = new Uint8Array(total);
    let o = 0;
    for (const c of chunks) { out.set(c, o); o += c.length; }
    return out;
  })();
  await writer.write(bytes);
  await writer.close();
  return done;
}

export async function deflateRaw(bytes) {
  return streamTransform(bytes, new CompressionStream('deflate-raw'));
}

// Inflate with an output cap so a bomb is detected while streaming, not after exhausting memory.
export async function inflateRaw(bytes, maxOut = Infinity) {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();
  const writing = writer.write(bytes).then(() => writer.close()).catch(() => {});
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxOut) {
        try { await reader.cancel(); } catch { /* ignore */ }
        throw new ZipError('zip_bomb', 'حجم المحتوى بعد فك الضغط يتجاوز الحد المسموح.');
      }
      chunks.push(value);
    }
  } catch (err) {
    if (err instanceof ZipError) throw err;
    throw new ZipError('zip_corrupt', 'تعذّر فك ضغط أحد مكونات الملف: ' + (err?.message || err));
  }
  await writing;
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

function assemble(entries) {
  let localSize = 0;
  let centralSize = 0;
  for (const e of entries) {
    localSize += 30 + e.nameBytes.length + e.data.length;
    centralSize += 46 + e.nameBytes.length;
  }
  if (entries.length > 0xffff || localSize + centralSize > 0xfffffffe) {
    throw new ZipError('zip_too_large', 'الأرشيف أكبر من الحد المدعوم (zip64 غير مدعوم).');
  }
  const out = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(out.buffer);
  // Fixed DOS timestamp 1980-01-01 00:00 keeps output deterministic (byte-identical regeneration).
  const DOS_DATE = (0 << 9) | (1 << 5) | 1;
  let offset = 0;
  const offsets = [];
  for (const e of entries) {
    offsets.push(offset);
    view.setUint32(offset, 0x04034b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 0x0800, true);
    view.setUint16(offset + 8, e.method, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint16(offset + 12, DOS_DATE, true);
    view.setUint32(offset + 14, e.crc, true);
    view.setUint32(offset + 18, e.data.length, true);
    view.setUint32(offset + 22, e.size, true);
    view.setUint16(offset + 26, e.nameBytes.length, true);
    view.setUint16(offset + 28, 0, true);
    out.set(e.nameBytes, offset + 30);
    out.set(e.data, offset + 30 + e.nameBytes.length);
    offset += 30 + e.nameBytes.length + e.data.length;
  }
  const centralStart = offset;
  entries.forEach((e, i) => {
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 20, true);
    view.setUint16(offset + 8, 0x0800, true);
    view.setUint16(offset + 10, e.method, true);
    view.setUint16(offset + 12, 0, true);
    view.setUint16(offset + 14, DOS_DATE, true);
    view.setUint32(offset + 16, e.crc, true);
    view.setUint32(offset + 20, e.data.length, true);
    view.setUint32(offset + 24, e.size, true);
    view.setUint16(offset + 28, e.nameBytes.length, true);
    // extra len, comment len, disk start, internal attrs = 0
    view.setUint32(offset + 38, 0, true);
    view.setUint32(offset + 42, offsets[i], true);
    out.set(e.nameBytes, offset + 46);
    offset += 46 + e.nameBytes.length;
  });
  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 8, entries.length, true);
  view.setUint16(offset + 10, entries.length, true);
  view.setUint32(offset + 12, centralSize, true);
  view.setUint32(offset + 16, centralStart, true);
  return out;
}

function prepare(files) {
  if (!Array.isArray(files)) throw new ZipError('zip_bad_input', 'files must be an array');
  const seen = new Set();
  return files.map(({ name, content }) => {
    const n = String(name || '').replace(/\\/g, '/');
    if (!n || n.startsWith('/') || n.split('/').includes('..')) throw new ZipError('zip_bad_name', `اسم ملف غير صالح: ${n}`);
    if (seen.has(n)) throw new ZipError('zip_duplicate_name', `اسم ملف مكرر: ${n}`);
    seen.add(n);
    const raw = toBytes(content);
    return { nameBytes: encoder.encode(n), raw, crc: crc32(raw) };
  });
}

/** Sync stored ZIP. */
export function buildZipStored(files) {
  return assemble(prepare(files).map(e => ({ ...e, method: 0, data: e.raw, size: e.raw.length })));
}

/**
 * buildZip(files, {compress=false})
 *  - compress false → Uint8Array (sync)
 *  - compress true  → Promise<Uint8Array> (deflate-raw; falls back to store when deflate is not smaller)
 */
export function buildZip(files, { compress = false } = {}) {
  if (!compress) return buildZipStored(files);
  const prepared = prepare(files);
  return (async () => {
    const entries = [];
    for (const e of prepared) {
      let data = e.raw;
      let method = 0;
      if (e.raw.length > 64) {
        const d = await deflateRaw(e.raw);
        if (d.length < e.raw.length) { data = d; method = 8; }
      }
      entries.push({ ...e, method, data, size: e.raw.length });
    }
    return assemble(entries);
  })();
}

function findEocd(bytes, view) {
  const min = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= min; i--) {
    if (view.getUint32(i, true) === 0x06054b50) return i;
  }
  return -1;
}

function parseCentral(bytes, { maxEntries, maxTotalBytes }) {
  if (!(bytes instanceof Uint8Array)) bytes = toBytes(bytes);
  if (bytes.length < 22) throw new ZipError('zip_not_zip', 'الملف ليس أرشيف ZIP صالحًا.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x04034b50 && view.getUint32(0, true) !== 0x06054b50) {
    throw new ZipError('zip_not_zip', 'الملف ليس أرشيف ZIP صالحًا.');
  }
  const eocd = findEocd(bytes, view);
  if (eocd < 0) throw new ZipError('zip_not_zip', 'لم يُعثر على الفهرس المركزي للأرشيف.');
  const disk = view.getUint16(eocd + 4, true);
  const cdDisk = view.getUint16(eocd + 6, true);
  const count = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (disk !== 0 || cdDisk !== 0) throw new ZipError('zip_multidisk', 'الأرشيفات متعددة الأجزاء غير مدعومة.');
  if (count === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) throw new ZipError('zip64_unsupported', 'صيغة zip64 غير مدعومة.');
  if (count > maxEntries) throw new ZipError('zip_too_many_entries', `عدد مكونات الأرشيف (${count}) يتجاوز الحد (${maxEntries}).`);
  if (cdOffset + cdSize > eocd) throw new ZipError('zip_corrupt', 'الفهرس المركزي للأرشيف تالف.');
  const entries = [];
  let p = cdOffset;
  let declaredTotal = 0;
  const names = new Set();
  for (let i = 0; i < count; i++) {
    if (p + 46 > eocd || view.getUint32(p, true) !== 0x02014b50) throw new ZipError('zip_corrupt', 'سجل في الفهرس المركزي تالف.');
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const crc = view.getUint32(p + 16, true);
    const csize = view.getUint32(p + 20, true);
    const usize = view.getUint32(p + 24, true);
    const nlen = view.getUint16(p + 28, true);
    const xlen = view.getUint16(p + 30, true);
    const clen = view.getUint16(p + 32, true);
    const lho = view.getUint32(p + 42, true);
    const name = utf8.decode(bytes.subarray(p + 46, p + 46 + nlen)).replace(/\\/g, '/');
    p += 46 + nlen + xlen + clen;
    if (flags & 0x1 || flags & 0x40) throw new ZipError('zip_encrypted', 'الملف محمي بكلمة مرور أو مشفّر ولا يمكن قراءته.');
    if (method !== 0 && method !== 8) throw new ZipError('zip_unsupported_method', `طريقة ضغط غير مدعومة (${method}).`);
    if (name.startsWith('/') || name.split('/').includes('..')) throw new ZipError('zip_bad_name', `مسار غير آمن داخل الأرشيف: ${name}`);
    if (csize === 0xffffffff || usize === 0xffffffff) throw new ZipError('zip64_unsupported', 'صيغة zip64 غير مدعومة.');
    declaredTotal += usize;
    if (declaredTotal > maxTotalBytes) throw new ZipError('zip_bomb', 'حجم المحتوى بعد فك الضغط يتجاوز الحد المسموح.');
    if (method === 8 && csize > 0 && usize / csize > 1000 && usize > 1024 * 1024) {
      throw new ZipError('zip_bomb', 'نسبة ضغط مريبة في أحد مكونات الأرشيف.');
    }
    if (lho + 30 > cdOffset || view.getUint32(lho, true) !== 0x04034b50) throw new ZipError('zip_corrupt', 'ترويسة ملف محلية تالفة.');
    const lnlen = view.getUint16(lho + 26, true);
    const lxlen = view.getUint16(lho + 28, true);
    const dataStart = lho + 30 + lnlen + lxlen;
    if (dataStart + csize > cdOffset) throw new ZipError('zip_corrupt', 'بيانات أحد المكونات تتجاوز حدود الأرشيف.');
    if (names.has(name)) throw new ZipError('zip_duplicate_name', `اسم مكرر داخل الأرشيف: ${name}`);
    names.add(name);
    entries.push({ name, method, crc, csize, usize, data: bytes.subarray(dataStart, dataStart + csize), isDir: name.endsWith('/') });
  }
  return entries;
}

/** async readZip(bytes, {maxEntries=2000, maxTotalBytes=50MB, verifyCrc=true}) → Map<name, Uint8Array> */
export async function readZip(bytes, { maxEntries = 2000, maxTotalBytes = 50 * 1024 * 1024, verifyCrc = true } = {}) {
  const entries = parseCentral(toBytes(bytes), { maxEntries, maxTotalBytes });
  const out = new Map();
  let total = 0;
  for (const e of entries) {
    if (e.isDir) continue;
    const remaining = maxTotalBytes - total;
    const data = e.method === 0 ? e.data : await inflateRaw(e.data, Math.min(remaining, e.usize));
    if (data.length !== e.usize) throw new ZipError('zip_corrupt', `حجم غير مطابق للمكوّن ${e.name}.`);
    if (verifyCrc && crc32(data) !== e.crc) throw new ZipError('zip_crc_mismatch', `فشل التحقق من سلامة المكوّن ${e.name}.`);
    total += data.length;
    out.set(e.name, data);
  }
  return out;
}

/** Sync reader for stored-only archives. Throws zip_requires_async if a deflated entry is met. */
export function readZipStoredSync(bytes, { maxEntries = 2000, maxTotalBytes = 50 * 1024 * 1024 } = {}) {
  const entries = parseCentral(toBytes(bytes), { maxEntries, maxTotalBytes });
  const out = new Map();
  for (const e of entries) {
    if (e.isDir) continue;
    if (e.method !== 0) throw new ZipError('zip_requires_async', 'يحتوي الأرشيف على مكونات مضغوطة؛ استخدم readZip.');
    out.set(e.name, e.data);
  }
  return out;
}

export function decodeUtf8(bytes) {
  return utf8.decode(bytes);
}
