import {readFile} from 'node:fs/promises';

// Test-only ASSETS service: the built assets directory is the binding root,
// not the project root. Serve real print assets without enabling arbitrary
// local-file reads, network requests, or successful responses for missing files.
const assetsRoot = new URL('../dist/public-draft/assets/', import.meta.url);
const allowedAssets = new Map([
  ['/fonts/noto-arabic-400.ttf', ['fonts/noto-arabic-400.ttf', 'font/ttf']],
  ['/fonts/noto-arabic-700.ttf', ['fonts/noto-arabic-700.ttf', 'font/ttf']],
  ['/assets/wisaa-visuals/fonts/noto-sans-latin-400.ttf', ['assets/wisaa-visuals/fonts/noto-sans-latin-400.ttf', 'font/ttf']],
  ['/assets/wisaa-visuals/fonts/noto-sans-latin-700.ttf', ['assets/wisaa-visuals/fonts/noto-sans-latin-700.ttf', 'font/ttf']],
  ['/assets/wisaa-visuals/fonts/noto-naskh-arabic-400.ttf', ['assets/wisaa-visuals/fonts/noto-naskh-arabic-400.ttf', 'font/ttf']],
  ['/assets/wisaa-visuals/fonts/noto-naskh-arabic-700.ttf', ['assets/wisaa-visuals/fonts/noto-naskh-arabic-700.ttf', 'font/ttf']],
  ['/assets/wisaa-visuals/yamal-mark.png', ['assets/wisaa-visuals/yamal-mark.png', 'image/png']],
]);

/** Miniflare serviceBindings.ASSETS callback for one synthetic same-origin host. */
export function createLocalPrintAssetsBinding(origin) {
  const base = new URL(origin);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) {
    throw new TypeError('The print-assets test binding requires an HTTP(S) origin without credentials.');
  }
  const missing = () => new Response('missing', {status: 404});
  return async function localPrintAsset(request) {
    let url;
    try {
      url = new URL(typeof request === 'string' || request instanceof URL ? String(request) : request.url);
    } catch {
      return missing();
    }
    const method = String(request?.method || 'GET').toUpperCase();
    if (url.origin !== base.origin || url.username || url.password || !['GET', 'HEAD'].includes(method)) return missing();
    const asset = allowedAssets.get(url.pathname);
    if (!asset) return missing();
    let bytes;
    try {
      // The relative path comes only from the fixed allowlist above.
      bytes = await readFile(new URL(asset[0], assetsRoot));
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return missing();
      throw error;
    }
    return new Response(method === 'HEAD' ? null : bytes, {
      status: 200,
      headers: {'Content-Type': asset[1], 'Content-Length': String(bytes.byteLength), 'Cache-Control': 'no-store'},
    });
  };
}
