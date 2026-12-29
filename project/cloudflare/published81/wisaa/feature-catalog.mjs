// Feature: catalog (app home, curriculum browser, categories, teachers, model detail/print/play, library, my, community).
// Pages are SSR via appLayout; client behaviour lives in catalog-app.js / catalog-play.js / catalog-sheet.js (DOM-only rendering).
// Model routes also serve published community library items (/wisaa/model/lib_<hex>), which need D1, so
// renderPage may return a Promise<string|Response> when the router passes {request, env, ctx, helpers}.
import css from './catalog.css?raw';
import sheetCss from './catalog-sheet.css?raw';
import appJs from './catalog-app.js?raw';
import playJs from './catalog-play.js?raw';
import sheetJs from './catalog-sheet.js?raw';
import {appLayout, esc} from './wisaa-shell.mjs';
import {renderHomeV12} from './start-experience.mjs';
import {modelById, ensureCatalogModel, preloadCatalogScope, LIB_ID_RE} from './catalog-lib.mjs';
import {
  renderHome, renderStudentSpace, renderBrowse, renderStage, renderGrade, renderSubject, renderNafes, renderQiyas, renderQiyasTrack, renderExamHub, renderTeachers,
  renderModel, renderPrint, renderPlay, renderLibrary, renderMy, renderCommunity, renderKeyGate,
} from './catalog-pages.mjs';
import {handleCatalogApi, sheetHtml, keyHtml, loadLibModel} from './catalog-api.mjs';

const CSS = 'text/css; charset=utf-8';
const JS = 'application/javascript; charset=utf-8';
export const assets = {
  '/wisaa/catalog.css': {type: CSS, body: css},
  '/wisaa/catalog-sheet.css': {type: CSS, body: sheetCss},
  '/wisaa/catalog-app.js': {type: JS, body: appJs},
  '/wisaa/catalog-play.js': {type: JS, body: playJs},
  '/wisaa/catalog-sheet.js': {type: JS, body: sheetJs},
};

const STATIC = {
  '/wisaa/home': renderHomeV12,
  '/wisaa/student': renderStudentSpace,
  '/wisaa/browse': renderBrowse,
  '/wisaa/category/nafes': renderNafes,
  '/wisaa/category/qiyas': renderQiyas,
  '/wisaa/category/finals': () => renderExamHub('finals'),
  '/wisaa/category/central': () => renderExamHub('central'),
  '/wisaa/teachers': renderTeachers,
  '/wisaa/library': renderLibrary,
  '/wisaa/my': renderMy,
  '/wisaa/community': renderCommunity,
};

function notFoundHtml(what) {
  return appLayout({active: '', title: 'غير موجود', styles: ['/wisaa/catalog.css'], body: `
<div class="wisaa-empty wc-notfound"><h1>لم نجد ${esc(what)}</h1><p>ربما تغيّر الرابط، أو لم يعد النموذج منشورًا في المجتمع. تصفّح المنهج أو نماذج المعلمين أو ابحث عن النموذج.</p><div class="wc-row wc-center"><a class="wisaa-btn wisaa-btn-primary" href="/wisaa/browse">تصفّح المنهج</a><a class="wisaa-btn wisaa-btn-secondary" href="/wisaa/teachers">نماذج المعلمين</a></div></div>`});
}
// Real HTTP status for SSR HTML when the router gives us helpers (falls back to plain HTML otherwise).
function withStatus(rc, html, status) {
  if (!rc || !rc.helpers || typeof rc.helpers.htmlRes !== 'function') return html;
  return rc.helpers.htmlRes(html, status);
}
const notFound = (rc, what) => withStatus(rc, notFoundHtml(what), 404);

function modelPage(m, sub, url) {
  if (sub === 'print') return renderPrint(m);
  if (sub === 'play') return renderPlay(m);
  if (sub === 'sheet') return sheetHtml(m, url);
  return renderModel(m);
}

async function keyPage(rc, m, url, path) {
  const t = rc && rc.helpers ? await rc.helpers.optionalTeacher() : null;
  if (!t) return withStatus(rc, renderKeyGate(m, path + url.search), 401);
  if (m.offloadedV8) await ensureCatalogModel(rc?.env, m.id);
  return keyHtml(m, url);
}

export function renderPage(path, url, rc) {
  if (STATIC[path]) return STATIC[path](url);
  let mt = /^\/wisaa\/browse\/(primary|middle|secondary)$/.exec(path);
  if (mt) return renderStage(mt[1]) || notFound(rc, 'هذه المرحلة');
  mt = /^\/wisaa\/browse\/grade\/([a-z0-9]{2})$/.exec(path);
  if (mt) return renderGrade(mt[1]) || notFound(rc, 'هذا الصف');
  mt = /^\/wisaa\/browse\/grade\/([a-z0-9]{2})\/([a-z0-9_-]{2,24})$/.exec(path);
  if (mt) {
    const [gradeId, subject] = [mt[1], mt[2]];
    if (rc?.env) return preloadCatalogScope(rc.env, {...Object.fromEntries(url.searchParams), gradeId, subject})
      .then(() => renderSubject(gradeId, subject, url) || notFound(rc, 'هذه المادة'));
    return renderSubject(gradeId, subject, url) || notFound(rc, 'هذه المادة');
  }
  mt = /^\/wisaa\/category\/qiyas\/(qudrat|tahsili|step|professional-license|mawhiba|foundational)$/.exec(path);
  if (mt) return renderQiyasTrack(mt[1]) || notFound(rc, 'هذا المسار');
  if (/^\/wisaa\/(?:browse|category)\//.test(path)) return notFound(rc, 'هذه الصفحة');
  mt = /^\/wisaa\/model\/([^/]{1,120})(?:\/(print|play|sheet|key))?$/.exec(path);
  if (mt) {
    let id = '';
    try { id = decodeURIComponent(mt[1]); } catch { return notFound(rc, 'هذا النموذج'); }
    const sub = mt[2] || '';
    const m = modelById(id);
    if (m) {
      if (sub === 'key') return keyPage(rc, m, url, path);
      if (m.offloadedV8) return ensureCatalogModel(rc?.env, id).then(loaded => modelPage(loaded, sub, url));
      return modelPage(m, sub, url);
    }
    if (!LIB_ID_RE.test(id) || !rc || !rc.env) return notFound(rc, 'هذا النموذج');
    return (async () => {
      const lm = await loadLibModel(rc.env, rc.helpers, id);
      if (!lm) return notFound(rc, 'هذا النموذج');
      if (sub === 'key') {
        const t = rc && rc.helpers && rc.helpers.optionalTeacher ? await rc.helpers.optionalTeacher() : null;
        if (!t) return withStatus(rc, renderKeyGate(lm, path + url.search), 401);
        return lm.items.length ? keyHtml(lm, url) : renderModel(lm);
      }
      // No playable/printable questions: show the model page, which explains why (honest listing).
      if ((sub === 'play' || sub === 'sheet' || sub === 'print') && !lm.items.length) return renderModel(lm);
      return modelPage(lm, sub, url);
    })();
  }
  if (/^\/wisaa\/model(?:\/|$)/.test(path)) return notFound(rc, 'هذا النموذج');
  return null;
}

export async function handleApi(request, env, ctx, helpers) {
  return handleCatalogApi(request, env, ctx, helpers);
}
