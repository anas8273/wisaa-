import {WisaaError, sha256Hex} from './wisaa-http.mjs';
import {validateExamFontAsset} from './docx-export.mjs';

// Only application-owned, fixed paths are read through the static binding.
// No path, font bytes, or image bytes are accepted from a print request.
const FONT_PATHS = {
  majalla: ['Sakkal Majalla', '/assets/wisaa-visuals/fonts/sakkal-majalla-regular.ttf', '/assets/wisaa-visuals/fonts/sakkal-majalla-bold.ttf'],
  sans: ['Noto Sans Arabic', '/fonts/noto-arabic-400.ttf', '/fonts/noto-arabic-700.ttf'],
  naskh: ['Noto Naskh Arabic', '/assets/wisaa-visuals/fonts/noto-naskh-arabic-400.ttf', '/assets/wisaa-visuals/fonts/noto-naskh-arabic-700.ttf'],
};
const MAJALLA_MANIFEST = '/assets/wisaa-visuals/fonts/sakkal-majalla-license.json';
const bindingCaches = new WeakMap();
async function staticBytes(path, request, env) {
  const binding = env?.ASSETS;
  if (!binding?.fetch || !request?.url) throw new WisaaError(503, 'print_asset_unavailable', 'تعذّر تحميل أصل الخط أو الترويسة. أعد التصدير من الموقع.');
  let cache = bindingCaches.get(binding);
  if (!cache) { cache = new Map(); bindingCaches.set(binding, cache); }
  // Subrequest I/O belongs to one Worker request. If a sibling (e.g. a
  // missing licence) fails early, its unfinished fetches can be cancelled.
  // Never return their pending promises to another export.
  if (cache.has(path)) return cache.get(path);
  try {
    const response = await binding.fetch(new Request(new URL(path, request.url)));
    if (!response?.ok) throw new Error('asset response');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length < 32 || bytes.length > 2 * 1024 * 1024) throw new Error('asset size');
    cache.set(path, bytes);
    return bytes;
  } catch {
    throw new WisaaError(503, 'print_asset_unavailable', 'تعذّر تحميل أصل الخط أو الترويسة. لم يُصدر ملف بخط أو شعار بديل. أعد المحاولة.');
  }
}

// A family name in CSS is not evidence that the font bytes were loaded. This
// checks the application-owned font package and its explicit distribution grant.
// The declaration contains hashes and permission flags, never purchase details.
async function licensedMajalla(request, env) {
  const missing = () => new WisaaError(503, 'missing_exam_font', 'خط سكال مجلة الافتراضي غير مهيأ للتضمين بعد. يلزم ملفا الخط المرخصان؛ يمكنك اختيار خط آخر صراحةً من إعدادات الورقة. لم نستبدل الخط تلقائيًا.', {font: 'majalla'});
  try {
    const response = await env?.ASSETS?.fetch(new Request(new URL(MAJALLA_MANIFEST, request.url)));
    if (!response?.ok) throw missing();
    const text = await response.text();
    if (text.length > 4096) throw missing();
    const grant = JSON.parse(text);
    if (grant?.family !== 'Sakkal Majalla' || grant.webEmbedding !== true || grant.documentEmbedding !== true || !/^[a-f0-9]{64}$/i.test(grant.regularSha256 || '') || !/^[a-f0-9]{64}$/i.test(grant.boldSha256 || '')) throw missing();
    const font = FONT_PATHS.majalla;
    const [regular, bold] = await Promise.all([staticBytes(font[1], request, env), staticBytes(font[2], request, env)]);
    const [regularHash, boldHash] = await Promise.all([sha256Hex(regular), sha256Hex(bold)]);
    if (regularHash !== grant.regularSha256.toLowerCase() || boldHash !== grant.boldSha256.toLowerCase()) throw missing();
    validateExamFontAsset(regular,'Sakkal Majalla','regular');
    validateExamFontAsset(bold,'Sakkal Majalla','bold');
    return {regular, bold};
  } catch (error) { if (error?.code === 'missing_exam_font') throw error; throw missing(); }
}

const SYSTEM_ONLY_FONTS = Object.freeze([
  ['traditional', 'Traditional Arabic'],
  ['arial', 'Arial'],
]);

export async function examPrintFontStatus(request, env) {
  const embedded = await Promise.all(Object.entries(FONT_PATHS).map(async ([key, font]) => {
    try {
      if (key === 'majalla') await licensedMajalla(request, env);
      else {
        const [regular,bold]=await Promise.all([staticBytes(font[1], request, env), staticBytes(font[2], request, env)]);
        validateExamFontAsset(regular,font[0],'regular');validateExamFontAsset(bold,font[0],'bold');
      }
      return {key, family: font[0], available: true, portable: true, embedded: true};
    } catch (error) { return {key, family: font[0], available: false, portable: false, embedded: false, reason: error?.code || 'print_asset_unavailable'}; }
  }));
  const system = SYSTEM_ONLY_FONTS.map(([key, family]) => ({
    key, family, available: false, portable: false, embedded: false, systemOnly: true,
    reason: 'system_font_not_embedded',
    noticeAr: 'خط نظام غير مضمّن في المستند؛ يعتمد عرضه الدقيق على توفره المثبّت في جهاز المستلم.',
  }));
  const fonts = [...embedded, ...system];
  return {defaultFont: 'majalla', portableDefault: ['majalla', 'naskh', 'sans'].find(key => embedded.some(f => f.key === key && f.portable)) || null, fonts};
}

export async function fetchReportPrintAssets(request, env) {
  const status = await examPrintFontStatus(request, env);
  const key = status.portableDefault || 'naskh';
  return fetchExamPrintAssets({font: key}, request, env);
}

export async function fetchExamPrintAssets(opts, request, env) {
  const assets = {};
  const fontKey = !opts?.font || opts.font === 'default' ? 'majalla' : opts.font;
  const font = FONT_PATHS[fontKey];
  const national = opts?.headerLayout === 'yamal' || opts?.headerLayout === 'yamal_alt';
  await Promise.all([
    ...(font ? [(async () => {
      const [pair, latinRegular, latinBold] = await Promise.all([
        fontKey === 'majalla' ? licensedMajalla(request, env) : Promise.all([staticBytes(font[1], request, env), staticBytes(font[2], request, env)]).then(([regular, bold]) => ({regular, bold})),
        staticBytes('/assets/wisaa-visuals/fonts/noto-sans-latin-400.ttf', request, env),
        staticBytes('/assets/wisaa-visuals/fonts/noto-sans-latin-700.ttf', request, env),
      ]);
      assets.fontAssets = {[font[0]]: pair, 'Noto Sans': {regular:latinRegular, bold:latinBold}};
      assets.requireEmbeddedFonts = true;
    })()] : []),
    ...(national ? [(async () => { assets.yamalMarkBytes = await staticBytes('/assets/wisaa-visuals/yamal-mark.png', request, env); })()] : []),
  ]);
  return assets;
}
