// Self-contained for
// toString injection: native zlib + PNG RGBA8 with filter None on every row.
// The original canvas/DOM are caller-owned and remain untouched.
export async function encodePortfolioPng(canvas, current) {
  const started = Date.now(), deadline = 20000;
  const check = () => {
    let active = false; try {active = typeof current === 'function' && current() === true;} catch {}
    if (!active) {const error = Error('تغيّر المستند؛ أعد فتح المعاينة.'); error.code = 'portfolio_cancelled'; throw error;}
  };
  check();
  const width = canvas?.width, height = canvas?.height;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width * height > 16777216) throw Error('أبعاد صفحة PNG غير صالحة أو أكبر من الحد المسموح.');
  if (typeof CompressionStream !== 'function') {
    check();
    const result = canvas.toDataURL('image/png');
    check();
    if (typeof result !== 'string' || !result.startsWith('data:image/png;base64,')) throw Error('تعذّر ترميز صفحة PNG صالحة.');
    return result;
  }
  const context = canvas.getContext('2d'); if (!context) throw Error('تعذّرت قراءة ألوان صفحة المستند.');
  const rgba = context.getImageData(0, 0, width, height).data, stride = width * 4;
  if (rgba.length !== stride * height) throw Error('بيانات ألوان صفحة المستند غير مكتملة.');
  // Typed row copies avoid per-pixel JS work. Zero initialization writes the
  // PNG filter-None byte before each exact, unchanged RGBA scanline.
  const rows = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    if (y % 128 === 0) {check(); if (Date.now() - started > deadline) throw Error('انتهت مهلة ترميز صفحة PNG.');}
    rows.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  check();
  let reader, writer, timer, watcher, complete = false;
  const timeoutError = () => {const error = Error('تعذّر ضغط صفحة PNG خلال المهلة.'); error.code = 'portfolio_png_timeout'; return error;};
  try {
    const stream = new CompressionStream('deflate'); reader = stream.readable.getReader(); writer = stream.writable.getWriter();
    const interruption = new Promise((_, reject) => {
      timer = setTimeout(() => reject(timeoutError()), Math.max(1, deadline - (Date.now() - started)));
      watcher = setInterval(() => {try {check();} catch (error) {reject(error);}}, 100);
    });
    const reading = (async () => {
      const chunks = []; let length = 0;
      for (;;) {const chunk = await reader.read(); check(); if (chunk.done) break; chunks.push(chunk.value); length += chunk.value.length;}
      const result = new Uint8Array(length); let offset = 0; for (const chunk of chunks) {result.set(chunk, offset); offset += chunk.length;} return result;
    })();
    const writing = (async () => {await writer.write(rows); await writer.close();})();
    const [compressed] = await Promise.race([Promise.all([reading, writing]), interruption]); check();
    const table = new Uint32Array(256);
    for (let value = 0; value < 256; value++) {let crc = value; for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1; table[value] = crc >>> 0;}
    const chunk = (type, data) => {
      const result = new Uint8Array(data.length + 12), view = new DataView(result.buffer); view.setUint32(0, data.length);
      for (let index = 0; index < 4; index++) result[4 + index] = type.charCodeAt(index); result.set(data, 8);
      let crc = 0xffffffff; for (const value of result.subarray(4, 8 + data.length)) crc = table[(crc ^ value) & 255] ^ (crc >>> 8);
      view.setUint32(8 + data.length, (crc ^ 0xffffffff) >>> 0); return result;
    };
    const header = new Uint8Array(13), headerView = new DataView(header.buffer); headerView.setUint32(0, width); headerView.setUint32(4, height); header[8] = 8; header[9] = 6;
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', compressed), chunk('IEND', new Uint8Array())];
    const png = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0)); let offset = 0; for (const part of parts) {png.set(part, offset); offset += part.length;}
    check(); let binary = ''; for (let at = 0; at < png.length; at += 8192) binary += String.fromCharCode(...png.subarray(at, at + 8192));
    const result = 'data:image/png;base64,' + btoa(binary); check(); complete = true; return result;
  } finally {
    clearTimeout(timer); clearInterval(watcher);
    if (!complete) {try {Promise.resolve(reader?.cancel()).catch(() => {});} catch {} try {Promise.resolve(writer?.abort()).catch(() => {});} catch {}}
    try {reader?.releaseLock();} catch {} try {writer?.releaseLock();} catch {}
  }
}
