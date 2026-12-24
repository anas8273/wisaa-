// Wisa'a (وِساع) router: /wisaa/* pages and /api/wisaa/* endpoints.
// Authority comes ONLY from the kernel teacher session + D1 memberships (wisaa-http.resolveActor),
// the learner cookie (guest learning), or the live-participant cookie. D1 is the sole store.
import {WISAA_MARK_SVG, WISAA_LOGO_MONO_PRINT_SVG, renderDocumentIdentityHeader} from './brand-assets.mjs';
import {analyzeCohortScores, analyzePrePostMatched, analyzeItemsAndSkills, parseNoorTable, normalizeArabicName, normalizeArabicDigits} from './analytics-engine.mjs';
import {buildArabicDocx, buildExamSheetDocx, buildExamKeyDocx, normalizeSaudiPrintOpts, fetchLocalSvgAssets} from './docx-export.mjs';
import {isEnglishModel, renderMathHtml} from './doc-math-qr.mjs';
import {MODELS as CATALOG_MODELS, STAGES as CATALOG_STAGES, GRADES as CATALOG_GRADES, modelById, fullItem} from './catalog-lib.mjs';
import {validateMapEntry} from './catalog-semester.mjs';
import {
  WISAA_TRACKS, QUESTION_TYPES, WISAA_EXAM_FAMILIES, WISAA_AUTHOR_SOURCES, WISAA_SECONDARY_TRACKS,
  buildExternalAiPrompt, parseExternalAiResponse, buildMultiFormAssessment, validateQuestionRecord,
} from './content-engine.mjs';
import {applyRubricGrade, processOmrStrip} from './grading-engine.mjs';
import {decodePng, readOmrSheet, toStripInput} from './omr-image.mjs';
import {renderOmrSheetSvg, renderOmrPrintHtml, toArabicDigits} from './omr-sheet.mjs';
import {validateCertificateBatch, renderCertificatesHtml, buildCertificatesDocx, buildCertificateBundle, regenerateCertificates} from './certificates.mjs';
import {buildZip} from './zip.mjs';
import {
  SECURITY_HEADERS, WisaaError, jsonRes, errorRes, readJson, base64ToBytes, sha256Hex, requireDb, nowMs, resolveActor, escHtml,
} from './wisaa-http.mjs';
import * as reports from './wisaa-reports.mjs';
import {
  runWorkflow, cancelWorkflow, getEntity, listEntities, generateWisaaQuestions,
  consumeContentGenerateQuota, refundContentGenerateQuota, compareExamVariants,
  applyNaturalLanguageEdit, previewAuthorizedReference, normalizeGenerationSpec,
  validateSpecBeforeProvider, evaluateAssessmentReadiness, collectAssessmentQuestions, approveQuestionDraft,
  explainQuestionOnDemand, SUPPORTED_TYPES_BY_CHANNEL,
} from './wisaa-workflow.mjs';
import {createLive, listTeacherLiveSessions, teacherView, controlLive, joinLive, studentState, answerLive, displayView} from './wisaa-live.mjs';
import * as learning from './wisaa-learning.mjs';
import {previewWorkbook, analyzeNoorWorkbook, analyzeFormsWorkbook, rosterDiff, persistImport, previousImport, guessColumns} from './wisaa-imports.mjs';
import {readXlsx} from './xlsx-reader.mjs';
import {parseMadrasatiSchedule} from './teacher-tools.mjs';
import * as library from './wisaa-library.mjs';
import * as teacherTools from './wisaa-teacher-tools-service.mjs';
import {resolveEntitlements} from './wisaa-entitlements.mjs';
import * as assessments from './wisaa-assessments.mjs';
import {
  buildFormsInterchangePackage, validateFormsExportApproval, buildSupplementaryPaperDocx,
  listFormsTemplates, saveFormsTemplate, moderateFormsTemplate, detectFormsMapDrift,
} from './wisaa-forms-bridge.mjs';
import * as langWriting from './wisaa-lang-writing.mjs';
import * as offlineSync from './wisaa-offline-sync.mjs';
import * as classroomCards from './classroom-cards.mjs';
import * as family from './wisaa-family.mjs';
import * as schoolLifecycle from './wisaa-school-lifecycle.mjs';
import {
  renderWisaaStudioPage, renderWisaaExamPage, renderWisaaGradingPage, renderWisaaAnalyticsPage, renderWisaaReportsPage,
  renderWisaaTeacherToolsPage, renderWisaaLearnPage, renderWisaaFamilyPage, renderWisaaLiveHostPage,
  renderWisaaLiveJoinPage, renderWisaaLiveDisplayPage, renderWisaaSchoolPage, renderWisaaAdminPage,
} from './wisaa-pages.mjs';
import {routeWisaaApp} from './wisaa-app-router.mjs';
import {invalidateCommunityCache} from './catalog-api.mjs';
import {renderNotFoundPage} from './site-pages.mjs';
import {unifiedSearchHub, parseTeacherIntent} from './wisaa-search-engine.mjs';

const WISAA_HTML_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; media-src 'self' blob:; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
const FILE_JSON_LIMIT = 8 * 1024 * 1024;   // base64 JSON envelope for ~6 MB files
const FILE_BYTES_LIMIT = 6 * 1024 * 1024;
const CERT_JSON_LIMIT = 1024 * 1024;

const PRIVATE_WISAA_HTML_RE = /^\/wisaa\/(?:login|school|admin|reports|teacher-tools|library|my|exam|family|live(?:\/|$)|review|studio|analytics|grading|create\/print|model\/[^/]+\/(?:print|sheet|key))(?:\/|$)/;

function isPrivateWisaaHtml(path, status) {
  return status >= 400 || PRIVATE_WISAA_HTML_RE.test(String(path || ''));
}

function decorateHtmlSeo(html, url) {
  if (!html || !url) return html;
  const origin = url.origin;
  let out = String(html);
  // Upgrade relative <link rel="canonical" href="/wisaa..."> to absolute URL and ensure matching og:url
  out = out.replace(/<link\s+rel="canonical"\s+href="(\/[^"]*)"\s*>/i, (full, relPath) => {
    const abs = escHtml(origin + relPath);
    const ogUrl = /property="og:url"/i.test(out) ? '' : `\n<meta property="og:url" content="${abs}">`;
    return `<link rel="canonical" href="${abs}">${ogUrl}`;
  });
  // On public HTTPS origins, make og:image & twitter:image absolute for social crawlers (keeping relative path on localhost/127.0.0.1 for local E2E).
  if (url.protocol === 'https:' && !/^(?:127\.0\.0\.1|localhost)$/i.test(url.hostname)) {
    const absImg = escHtml(origin + '/assets/wisaa-visuals/wisaa-og-card.png');
    out = out
      .replace(/<meta\s+property="og:image"\s+content="\/assets\/wisaa-visuals\/wisaa-og-card\.png"\s*>/i, `<meta property="og:image" content="${absImg}">`)
      .replace(/<meta\s+name="twitter:image"\s+content="\/assets\/wisaa-visuals\/wisaa-og-card\.png"\s*>/i, `<meta name="twitter:image" content="${absImg}">`);
  }
  return out;
}

function buildWisaaSitemapXml(origin) {
  const staticPublic = [
    '', '/home', '/browse', '/create', '/blueprint', '/builder', '/student', '/learn',
    '/language-lab', '/initiatives', '/teachers', '/community', '/tools', '/pro',
    '/about', '/privacy', '/terms', '/contact',
    '/category/nafes', '/category/qiyas', '/category/finals', '/category/central',
  ].map(p => '/wisaa' + p);
  const all = [
    ...staticPublic,
    ...CATALOG_STAGES.map(s => `/wisaa/browse/${encodeURIComponent(s.id)}`),
    ...CATALOG_GRADES.map(g => `/wisaa/browse/grade/${encodeURIComponent(g.id)}`),
    ...CATALOG_MODELS.map(m => `/wisaa/model/${encodeURIComponent(m.id)}`),
  ];
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + all.map(p => `  <url><loc>${escHtml(origin + p)}</loc></url>`).join('\n')
    + '\n</urlset>\n';
}

function htmlRes(html, status = 200, ctx = null) {
  const path = ctx?.path || '';
  const url = ctx?.url || null;
  const headers = {
    ...SECURITY_HEADERS,
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': WISAA_HTML_CSP,
    'Cache-Control': 'no-store',
  };
  if (isPrivateWisaaHtml(path, status)) headers['X-Robots-Tag'] = 'noindex, nofollow';
  const body = url && html ? decorateHtmlSeo(html, url) : html;
  return new Response(body, {status, headers});
}
function binaryRes(bytes, type, filename) {
  return new Response(bytes, {headers: {...SECURITY_HEADERS, 'X-Robots-Tag': 'noindex, nofollow', 'Content-Type': type, 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'no-store'}});
}
function bytesToBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < arr.length; i += chunk) {
    bin += String.fromCharCode(...arr.subarray(i, i + chunk));
  }
  return btoa(bin);
}
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function sameOriginCookieWrite(request) {
  const origin = request.headers.get('Origin');
  if (!origin || origin !== new URL(request.url).origin) throw new WisaaError(403, 'origin_rejected', 'رُفض الطلب لأن مصدره غير مطابق.');
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site') throw new WisaaError(403, 'origin_rejected', 'رُفض الطلب لأن مصدره غير مطابق.');
}

export function parseArabicSearchQuery(query, opts) { return unifiedSearchHub(query, opts); }

const parseOptBool = v => (v === false || v === 'false' || v === '0' || v === 0 ? false : (v === true || v === 'true' || v === '1' || v === 1 ? true : undefined));
const normEd = v => { const s = v == null || v === '' ? '' : normalizeArabicDigits(String(v).trim()); return (/\b(14\d{2}|20\d{2})\b/.exec(s)?.[1] || s).slice(0, 16); };
const KEY_STRIP = 'answerKey,correctIndex,correctIndices,correctOptionId,correctOptionIds,correctOptionText,correctSlotLetter,acceptedAnswers,explanation,modelAnswer,e,c,key'.split(',');
function stripQKeys(q) {
  if (!q || typeof q !== 'object') return q;
  const o = {...q};
  for (const k of KEY_STRIP) delete o[k];
  if (Array.isArray(o.subQuestions)) o.subQuestions = o.subQuestions.map(stripQKeys);
  if (o.nodes && typeof o.nodes === 'object' && !Array.isArray(o.nodes)) {
    o.nodes = Object.fromEntries(Object.entries(o.nodes).map(([k, v]) => [k, v && typeof v === 'object' ? (({outcome: _, ...r}) => r)(v) : v]));
  }
  return o;
}
const stripListKeys = a => (Array.isArray(a) ? a.map(stripQKeys) : a);

function resolveReqPrefs(raw) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const saved = b.savedPreferences || b.preferences || b.restored || {};
  const pt = String(b.prompt || b.query || '').trim(), parsed = pt ? parseTeacherIntent(pt, {restored: saved}) : null;
  const expK = parseOptBool(b.includeKey), includeKey = expK ?? (typeof parsed?.includeKey === 'boolean' ? parsed.includeKey : parseOptBool(saved.includeKey)) ?? true;
  const edition = normEd(b.edition) || normEd(parsed?.edition) || normEd(saved.edition) || '';
  const merged = {...saved, ...b, includeKey};
  delete merged.savedPreferences; delete merged.preferences; delete merged.restored;
  if (parsed) for (const [k, pk, alt] of [['gradeId', 'grade', 'grade'], ['subjectId', 'subject', 'subject'], ['semester', 'semester'], ['period', 'period'], ['examType', 'examType'], ['count', 'questionCount'], ['totalPoints', 'totalPoints'], ['formCount', 'variants', 'variants']]) {
    if (b[k] === undefined && (!alt || !b[alt]) && parsed[pk] != null) merged[k] = parsed[pk];
  }
  if (edition) merged.edition = edition;
  const cf = parsed?.conflict?.field;
  const resolved = (cf === 'includeKey' && expK !== undefined) || (cf === 'subject' && (b.subjectId || b.subject)) || (cf === 'grade' && (b.gradeId || b.grade)) || (cf === 'semester' && b.semester != null && b.semester !== '');
  return {effectiveBody: merged, parsed, includeKey, edition: edition || null, conflict: cf && !resolved ? parsed.conflict : null};
}

const API_RIGHTS_OK = new Set(['authorised', 'original_authored_1447h']);
const API_RIGHTS_BAD = new Set('pending,rejected,review_only,quarantined'.split(','));
function assertAuthorizedRights(items, container = null) {
  const blocked = [];
  const low = v => String(v ?? '').trim().toLowerCase();
  const scan = (o, lbl) => {
    if (!o || typeof o !== 'object') return;
    if (o.productionEnabled === false) blocked.push({target: lbl, code: 'not_production_enabled'});
    if (Object.hasOwn(o, 'rights') && o.rights !== undefined && low(o.rights) !== 'authorised') blocked.push({target: lbl, code: 'rights_' + (low(o.rights) || 'empty')});
    if (Object.hasOwn(o, 'rightsStatus') && o.rightsStatus !== undefined && !API_RIGHTS_OK.has(low(o.rightsStatus))) blocked.push({target: lbl, code: 'rights_status_' + (low(o.rightsStatus) || 'empty')});
    if ((Object.hasOwn(o, 'reviewStatus') && API_RIGHTS_BAD.has(low(o.reviewStatus))) || (Object.hasOwn(o, 'status') && API_RIGHTS_BAD.has(low(o.status)))) blocked.push({target: lbl, code: 'status_quarantined'});
    const cm = o.curriculumMeta;
    if (cm && typeof cm === 'object') {
      scan(cm, lbl + '.cm');
      const v = validateMapEntry({...cm, gradeId: cm.gradeId || o.gradeId || container?.gradeId || 'p5', subject: cm.subject || o.subject || container?.subject || 'general', _inline: true});
      const rErrs = v.errors.filter(e => /^(?:rights|not_production_enabled|draft_quarantined|status_quarantined|review_status)$/.test(e));
      if (rErrs.length) blocked.push({target: lbl + '.cm', code: rErrs.join(',')});
    }
  };
  if (container) scan(container, 'container');
  for (const [i, q] of (Array.isArray(items) ? items : []).entries()) scan(q, q?.id || q?.questionId || `q_${i + 1}`);
  if (blocked.length) throw new WisaaError(422, 'rights_unlicensed_or_pending', 'مُنع النشر أو التصدير لمحتوى بحقوق معلّقة أو غير مرخّص.', {blockedRights: blocked});
}

function evalReadiness(qs, s1 = {}, s2 = {}) {
  return evaluateAssessmentReadiness(qs, {
    subject: s1.subject || s2.subject || '', subjectId: s1.subjectId || s2.subjectId || '',
    grade: s1.grade || s2.grade || '', gradeId: s1.gradeId || s2.gradeId || '',
    sourceText: s1.sourceText || s2.sourceText || '', passages: s1.passages || s2.passages || [],
    language: s1.language || s2.language || '',
  });
}
function assertReady(qs, s1, s2, msg) {
  if (!qs.length) return null;
  const vr = evalReadiness(qs, s1, s2);
  if (vr.hasCriticalErrors) throw new WisaaError(422, 'critical_question_errors', msg, {exportReady: false, criticalErrors: vr.criticalErrors});
  return vr;
}

async function teacher(request, env, ctx, previous, write) {
  return resolveActor(request, env, ctx, previous, {write});
}

const OFFLOADED_WISAA_ASSETS = Object.fromEntries(
  'wisaa-shell,wordlab-client,create-wizard,catalog-play,wisaa-client,catalog-app,initiatives-client,review-client,create-paper,builder-client,blueprint-client,site-client,create-print,catalog-sheet'
    .split(',').map(f => [`/wisaa/${f}.js`, `${f}.js`])
    .concat(
      'wisaa-ui,catalog,create-wizard,wordlab,site-pages,wisaa-app,review,initiatives,create-print,catalog-sheet,blueprint,site-landing'
        .split(',').map(f => [`/wisaa/${f}.css`, `${f}.css`])
    )
);

async function serveWisaaVisualAsset(request, env, assetFile, extraHeaders = {}) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', {status: 405, headers: {...SECURITY_HEADERS, Allow: 'GET, HEAD'}});
  }
  if (!env?.ASSETS || typeof env.ASSETS.fetch !== 'function') {
    return new Response('Not found', {status: 404, headers: {...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store'}});
  }
  const assetRes = await env.ASSETS.fetch(new Request(new URL('/assets/wisaa-visuals/' + assetFile, request.url), {method: request.method}));
  const rawCt = String(assetRes.headers.get('Content-Type') || '').toLowerCase();
  if (!assetRes.ok || rawCt.includes('text/html')) {
    await assetRes.body?.cancel?.();
    return new Response('Not found', {status: 404, headers: {...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store'}});
  }
  const contentType = assetFile.toLowerCase().endsWith('.css')
    ? 'text/css; charset=utf-8'
    : 'application/javascript; charset=utf-8';
  const outHeaders = {
    ...SECURITY_HEADERS,
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=3600',
    ...extraHeaders,
  };
  const etag = assetRes.headers.get('ETag');
  if (etag) {
    outHeaders.ETag = etag;
    const inm = request.headers.get('If-None-Match');
    if (inm && (inm.trim() === '*' || inm.split(',').some(p => p.trim() === etag))) {
      await assetRes.body?.cancel?.();
      return new Response(null, {status: 304, headers: outHeaders});
    }
  }
  if (request.method === 'HEAD') {
    await assetRes.body?.cancel?.();
    return new Response(null, {status: assetRes.status, headers: outHeaders});
  }
  return new Response(assetRes.body, {status: assetRes.status, headers: outHeaders});
}

export async function routeWisaa(request, env, ctx, {previous} = {}) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!path.startsWith('/wisaa') && !path.startsWith('/api/wisaa')) return null;
  const method = request.method;
  const auth = w => teacher(request, env, ctx, previous, Boolean(w));
  const RDB = () => requireDb(env);
  const NOW = () => nowMs(request, env);
  try {
    if (path === '/wisaa/brand-mark.svg') return new Response(WISAA_MARK_SVG, {headers: {...SECURITY_HEADERS, 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600'}});
    if (path === '/wisaa/sitemap.xml' && (method === 'GET' || method === 'HEAD')) {
      return new Response(method === 'HEAD' ? null : buildWisaaSitemapXml(url.origin), {
        headers: {...SECURITY_HEADERS, 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600'},
      });
    }
    if (env?.ASSETS && Object.hasOwn(OFFLOADED_WISAA_ASSETS, path)) return await serveWisaaVisualAsset(request, env, OFFLOADED_WISAA_ASSETS[path]);
    if (path === '/wisaa/sw.js') return await serveWisaaVisualAsset(request, env, 'wisaa-sw.js', {'Service-Worker-Allowed': '/wisaa/', 'Cache-Control': 'no-cache'});

    const boundHtmlRes = (html, status = 200) => htmlRes(html, status, {url, path});
    const featureRes = await routeWisaaApp(request, env, ctx, {
      SECURITY_HEADERS, WisaaError, jsonRes, errorRes, readJson, requireDb, nowMs, htmlRes: boundHtmlRes, binaryRes, buildArabicDocx, DOCX,
      teacher: auth,
      optionalTeacher: async () => { try { return await auth(0); } catch { return null; } },
      assessments: {createSavedAssessment: assessments.createSavedAssessment},
    });
    if (featureRes) return featureRes;

    if (method === 'GET' || method === 'HEAD') {
      const pages = {
        studio: renderWisaaStudioPage, exam: renderWisaaExamPage, family: renderWisaaFamilyPage,
        grading: renderWisaaGradingPage, analytics: renderWisaaAnalyticsPage, reports: renderWisaaReportsPage,
        'teacher-tools': renderWisaaTeacherToolsPage, learn: renderWisaaLearnPage,
        'live/host': renderWisaaLiveHostPage, 'live/join': renderWisaaLiveJoinPage, 'live/display': renderWisaaLiveDisplayPage,
        school: renderWisaaSchoolPage, admin: renderWisaaAdminPage,
      };
      const pageFn = path.startsWith('/wisaa/') ? pages[path.slice(7)] : null;
      if (pageFn) return boundHtmlRes(pageFn());
      if (!path.startsWith('/api/wisaa')) return boundHtmlRes(method === 'HEAD' ? '' : renderNotFoundPage(path), 404);
    }
    if (!path.startsWith('/api/wisaa')) return jsonRes({error: 'not_found'}, 404);

    // ---------- Public, stateless computation (no stored data is read or written) ----------
    if (path === '/api/wisaa/tracks' && method === 'GET') return jsonRes({tracks: WISAA_TRACKS, questionTypes: QUESTION_TYPES, supportedTypesByChannel: SUPPORTED_TYPES_BY_CHANNEL});
    if (path === '/api/wisaa/coverage' && method === 'GET') {
      const byType = {}, byGrade = {}, periods = {}, pairs = {}, pairDetails = {};
      let expertVerified = 0;
      for (const m of CATALOG_MODELS) {
        const et = m.examType || 'unknown', gk = m.gradeId || 'unscoped', pk = Number(m.term) ? `period_${Number(m.term)}` : 'unassigned';
        byType[et] = (byType[et] || 0) + 1;
        (byGrade[gk] ||= {})[et] = (byGrade[gk][et] || 0) + 1;
        periods[pk] = (periods[pk] || 0) + 1;
        if (m.verifiedVariantPairId) {
          pairs[m.verifiedVariantPairId] = (pairs[m.verifiedVariantPairId] || 0) + 1;
          const pd = (pairDetails[m.verifiedVariantPairId] ||= {
            pairId: m.verifiedVariantPairId,
            gradeId: m.gradeId || '',
            gradeAr: m.gradeAr || '',
            subject: m.subject || '',
            subjectAr: m.subjectAr || '',
            examType: m.examType || '',
            secondaryTrack: m.secondaryTrack || null,
            models: [],
          });
          pd.models.push({id: m.id, variantCode: m.variantCode || (pd.models.length ? 'B' : 'A'), itemCount: m.count || (m.items || []).length});
        }
        if (m.humanExpertVerified === true) expertVerified += 1;
      }
      const verifiedVariantPairs = Object.values(pairDetails).filter(p => p.models.length >= 2);
      return jsonRes({
        fullCoverageClaimed: false,
        coverageStatusAr: 'التغطية الكاملة غير مثبتة — تُعرض التغطية الفعلية المثبتة فقط',
        totalCatalogModels: CATALOG_MODELS.length,
        constructibleFamilies: WISAA_EXAM_FAMILIES,
        secondaryTracks: WISAA_SECONDARY_TRACKS,
        authorSources: WISAA_AUTHOR_SOURCES,
        catalogModelsByExamType: byType,
        catalogModelsByGradeAndType: byGrade,
        catalogPeriodDistribution: {field: 'term', semantics: 'period', isSemester: false, counts: periods},
        twoIndependentVariantsReadyCount: verifiedVariantPairs.length,
        verifiedVariantPairs,
        humanExpertVerifiedCount: expertVerified,
        smeAccreditationWorkflow: {
          supported: true,
          workbenchPath: '/wisaa/review',
          catalogDecisionEndpoint: '/api/wisaa/review/decision',
          assessmentAccreditationEndpoints: ['/api/wisaa/assessments/:id/accreditation', '/api/wisaa/assessments/:id/accredit'],
          requiredFields: ['reviewerRole', 'reviewedAt', 'contentVersionId'],
          invalidatesOnEdit: true,
          honestNoticeAr: 'مسار التحكيم والاعتماد البشري جاهز ومرتبط بإصدار المحتوى ويُلغى تلقائيًا عند أي تعديل؛ رصيد الاعتماد البشري للبنك العام يبدأ بـ (٠) دون أي اعتماد اصطناعي.',
        },
        questionTypeMatrix: QUESTION_TYPES,
      });
    }
    if (path === '/api/wisaa/search' && (method === 'POST' || method === 'GET')) {
      if (method === 'GET') {
        const res = parseArabicSearchQuery(url.searchParams.get('q') || url.searchParams.get('query') || '');
        const ed = normEd(url.searchParams.get('edition')), ik = parseOptBool(url.searchParams.get('includeKey'));
        return jsonRes(ed || ik !== undefined ? {...res, effectiveOverrides: {...(ed ? {edition: ed} : {}), ...(ik !== undefined ? {includeKey: ik} : {})}} : res);
      }
      const b = await readJson(request, 8192), base = parseArabicSearchQuery(String(b.query ?? b.prompt ?? ''));
      if (!(b.savedPreferences || b.preferences || b.restored || b.edition || b.includeKey !== undefined)) return jsonRes(base);
      const r = resolveReqPrefs(b);
      return jsonRes({...base, resolvedIntent: r.parsed, effectiveEdition: r.edition, effectiveIncludeKey: r.includeKey, ...(r.conflict ? {conflict: r.conflict, needsClarification: true} : {})});
    }
    if (path === '/api/wisaa/analyze/cohort' && method === 'POST') { const b = await readJson(request); return jsonRes(analyzeCohortScores(b.records || [], b.policy || {})); }
    if (path === '/api/wisaa/analyze/prepost' && method === 'POST') { const b = await readJson(request); return jsonRes(analyzePrePostMatched(b.preRecords || [], b.postRecords || [], b.options || {})); }
    if (path === '/api/wisaa/analyze/items' && method === 'POST') { const b = await readJson(request); return jsonRes(analyzeItemsAndSkills(b.items || [], b.responses || [], b.options || {})); }
    if (path === '/api/wisaa/analyze/noor-text' && method === 'POST') { const b = await readJson(request); return jsonRes(parseNoorTable(b.rawText || '', b)); }
    if (path === '/api/wisaa/content/prompt' && method === 'POST') return jsonRes({prompt: buildExternalAiPrompt(await readJson(request, 16384))});
    if (path === '/api/wisaa/content/generate' && method === 'POST') {
      sameOriginCookieWrite(request);
      const rawB = await readJson(request, 128 * 1024);
      const resolvedReq = resolveReqPrefs(rawB);
      if (resolvedReq.conflict) {
        return jsonRes({ok: true, questions: [], source: 'clarification', needsClarification: true, conflict: resolvedReq.conflict, clarificationQuestion: resolvedReq.conflict.questionAr || resolvedReq.conflict.messageAr, note: resolvedReq.conflict.messageAr, includeKey: resolvedReq.includeKey, edition: resolvedReq.edition, studentKeyVisible: false});
      }
      const b = resolvedReq.effectiveBody;
      let actor = null;
      try { actor = await teacher(request, env, ctx, previous, false); } catch { actor = null; }
      const preSpec = normalizeGenerationSpec(b);
      const preCheck = validateSpecBeforeProvider(preSpec);
      if (!preCheck.ok) {
        return jsonRes(await generateWisaaQuestions(env, actor ? {...b, teacherId: actor.teacherId, scopeId: actor.scopeId} : b, {signal: request.signal}));
      }
      const mode = preSpec.sourceMode;
      let quotaScope = '';
      let quotaDb = null;
      let quotaCharged = false;
      let quotaNow = 0;
      if (mode !== 'bank') {
        quotaNow = nowMs(request, env);
        if (actor && env?.DB) {
          const ent = await resolveEntitlements(env.DB, actor, env, quotaNow);
          if (ent.tier === 'expired' || ent.aiDailyLimit <= 0) {
            throw new WisaaError(403, 'plan_expired_generation_locked', 'انتهت صلاحية باقتك الحالية؛ جدّد اشتراكك لتفعيل التوليد بالذكاء الاصطناعي (التجميع من البنك يبقى متاحًا).');
          }
          const rawCap = String(env?.WISAA_AI_DAILY_LIMIT ?? '').trim();
          const envCap = rawCap !== '' ? Number(rawCap) : null;
          const effectiveLimit = Number.isFinite(envCap) && envCap >= 0 ? Math.min(ent.aiDailyLimit, Math.trunc(envCap)) : ent.aiDailyLimit;
          quotaScope = actor.scopeId;
          quotaDb = env.DB;
          const qr = await consumeContentGenerateQuota(env.DB, quotaScope, effectiveLimit, quotaNow, {isGuest: false, operationId: preSpec.operationId});
          quotaCharged = qr.charged;
        } else {
          const rawIp = (request.headers.get('CF-Connecting-IP') || 'local').split(',')[0].trim();
          const ipHash = await sha256Hex('wisaa-guest-gen|' + rawIp);
          quotaScope = 'guest_ip:' + ipHash.slice(0, 24);
          quotaDb = env?.DB || null;
          const qr = await consumeContentGenerateQuota(quotaDb, quotaScope, 3, quotaNow, {isGuest: true, operationId: preSpec.operationId});
          quotaCharged = qr.charged;
        }
      }
      const result = await generateWisaaQuestions(env, actor ? {...b, teacherId: actor.teacherId, scopeId: actor.scopeId} : b, {signal: request.signal});
      if (quotaCharged && ['timeout', 'provider_error', 'quota_exhausted', 'aborted', 'error'].includes(result?.source)) {
        await refundContentGenerateQuota(quotaDb, quotaScope, quotaNow, {operationId: preSpec.operationId});
      }
      if (result && typeof result === 'object') {
        if (!resolvedReq.includeKey) {
          result.questions = stripListKeys(result.questions);
          if (result.draft && typeof result.draft === 'object') result.draft = {...result.draft, accepted: stripListKeys(result.draft.accepted), quarantined: stripListKeys(result.draft.quarantined)};
        }
        result.includeKey = resolvedReq.includeKey; result.teacherKeyAttached = resolvedReq.includeKey; result.studentKeyVisible = false;
        if (resolvedReq.edition) result.edition = resolvedReq.edition;
      }
      return jsonRes(result);
    }
    if (path === '/api/wisaa/content/parse' && method === 'POST') return jsonRes(parseExternalAiResponse((await readJson(request)).rawText || ''));
    if (path === '/api/wisaa/content/multi-form' && method === 'POST') {
      const b = await readJson(request);
      if (!Array.isArray(b.questionPool) || !b.questionPool.length) throw new WisaaError(422, 'question_pool_required', 'أضف أسئلة أولًا (من الاستيراد أو الإنشاء)؛ لا تُبنى نماذج من بنك فارغ.');
      return jsonRes(buildMultiFormAssessment(b.blueprint || {title: b.title, totalQuestions: b.questionPool.length}, b.questionPool.slice(0, 200), b.formCount || 4));
    }
    const stage3b = {
      '/api/wisaa/content/compare-variants': b => compareExamVariants(b.formA ?? b.a, b.formB ?? b.b),
      '/api/wisaa/content/nl-edit': async b => {
        const o = b.opts && typeof b.opts === 'object' ? {...b.opts} : {};
        if (o.useAi) {
          const a = await teacher(request, env, ctx, previous, true);
          const now = nowMs(request, env);
          if (env?.DB) {
            const ent = await resolveEntitlements(env.DB, a, env, now);
            if (ent.tier === 'expired' || ent.aiDailyLimit <= 0) throw new WisaaError(403, 'plan_expired_generation_locked', 'جدّد اشتراكك لتفعيل التعديل بالذكاء الاصطناعي.');
            await consumeContentGenerateQuota(env.DB, a.scopeId, ent.aiDailyLimit, now, {isGuest: false});
          }
          o.env = env;
        } else {
          o.useAi = false;
          delete o.env;
        }
        return applyNaturalLanguageEdit(b.draft, b.command, o);
      },
      '/api/wisaa/references/preview': b => previewAuthorizedReference(b),
      '/api/wisaa/content/validate': b => evaluateAssessmentReadiness(b.questions || b.items || [], b),
      '/api/wisaa/content/approve-draft': b => approveQuestionDraft(b, {role: b.reviewerRole || 'teacher'}),
      '/api/wisaa/content/explain': b => explainQuestionOnDemand(b.question || b),
    }[path];
    if (stage3b && method === 'POST') {
      sameOriginCookieWrite(request);
      const out = await stage3b(await readJson(request, 512 * 1024));
      return jsonRes(out, out && out.ok === false && !out.needsClarification ? 422 : 200);
    }
    if (path === '/api/wisaa/grading/rubric' && method === 'POST') { const b = await readJson(request, 65536); return jsonRes(applyRubricGrade(b.submission, b.rubricScores, 'teacher', b.reason)); }
    if ((path === '/api/wisaa/omr/sheet.svg' || path === '/api/wisaa/omr/print') && method === 'GET') {
      const questionCount = Math.min(60, Math.max(1, Number(url.searchParams.get('questions')) || 20));
      const writtenCount = Math.min(5, Math.max(0, Number(url.searchParams.get('written')) || 0));
      const clipQ = (k, d, n) => String(url.searchParams.get(k) || d).trim().slice(0, n);
      const omrOpts = {
        title: clipQ('title', 'ورقة إجابة', 120),
        formCode: clipQ('form', 'أ', 8),
        formId: clipQ('formId', '', 40),
        questionCount,
        writtenItems: Array.from({length: writtenCount}, (_, i) => ({id: 'w' + (i + 1), label: 'سؤال مقالي ' + toArabicDigits(i + 1), maxPoints: 10})),
        schoolName: clipQ('school', clipQ('schoolName', '', 120), 120),
        perPage: Number(url.searchParams.get('perPage')) === 2 ? 2 : 1,
        origin: url.origin,
      };
      if (path === '/api/wisaa/omr/print') {
        return new Response(renderOmrPrintHtml(omrOpts), {
          headers: {...SECURITY_HEADERS, 'X-Robots-Tag': 'noindex, nofollow', 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': WISAA_HTML_CSP, 'Cache-Control': 'no-store'},
        });
      }
      const svg = renderOmrSheetSvg(omrOpts);
      return new Response(svg, {headers: {...SECURITY_HEADERS, 'X-Robots-Tag': 'noindex, nofollow', 'Content-Type': 'image/svg+xml; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'no-store'}});
    }
    if (path === '/api/wisaa/import/preview' && method === 'POST') {
      const b = await readJson(request, FILE_JSON_LIMIT);
      return jsonRes(await previewWorkbook(base64ToBytes(b.fileBase64, FILE_BYTES_LIMIT)));
    }
    if (path === '/api/wisaa/import/forms' && method === 'POST') {
      const b = await readJson(request, FILE_JSON_LIMIT);
      const isCsv = typeof b.csvText === 'string' && b.csvText.trim().length > 0;
      const bytes = isCsv ? new TextEncoder().encode(b.csvText) : base64ToBytes(b.fileBase64, FILE_BYTES_LIMIT);
      const result = await analyzeFormsWorkbook(bytes, b.roster, {sheetIndex: Number(b.sheetIndex) || 0, mapping: b.mapping || {}, maxScore: b.maxScore, provider: b.provider || (isCsv ? 'google_forms' : ''), previousResponseIds: b.previousResponseIds, previousLatestTimestamp: b.previousLatestTimestamp});
      if (b.persist !== true) return jsonRes({...result, persisted: null});
      const actor = await teacher(request, env, ctx, previous, true);
      const db = requireDb(env);
      const sha = await sha256Hex(bytes);
      const saved = await persistImport(
        db, actor, 'forms_results', sha,
        {sheetIndex: Number(b.sheetIndex) || 0, mapping: result.mapping, maxScore: result.maxScore},
        {matchedCount: result.matchedCount, notSubmittedCount: result.notSubmittedCount, analysis: result.analysis, groups: result.groups},
        nowMs(request, env),
      );
      return jsonRes({...result, persisted: saved});
    }
    if (path.startsWith('/api/wisaa/certificates/') && method === 'POST') {
      const b = await readJson(request, CERT_JSON_LIMIT);
      let maxAllowed = 200;
      let tierName = null;
      let certActor = null;
      try { certActor = await teacher(request, env, ctx, previous, false); } catch { certActor = null; }
      if (certActor && env?.DB) {
        const ent = await resolveEntitlements(env.DB, certActor, env, nowMs(request, env));
        maxAllowed = Math.min(500, Math.max(1, Number(ent.maxCertBatch) || 30));
        tierName = ent.tier;
      } else if (env?.WISAA_ENFORCE_GUEST_CERT_LIMIT === '1') {
        maxAllowed = 30;
        tierName = 'free';
      }
      if (Array.isArray(b.rows) && b.rows.length > 500) {
        throw new WisaaError(422, 'batch_too_large', `عدد الشهادات (${b.rows.length}) يتجاوز الحد الأقصى للمنصة (500).`);
      }
      if (Array.isArray(b.rows) && b.rows.length > maxAllowed) {
        throw new WisaaError(403, 'cert_batch_limit_exceeded', `عدد الشهادات (${b.rows.length}) يتجاوز حد باقتك الحالية (${maxAllowed} شهادة لكل دفعة).`, {maxCertBatch: maxAllowed, tier: tierName});
      }
      const readableFilenames = (path === '/api/wisaa/certificates/bundle' || path === '/api/wisaa/certificates/regenerate') ? b.readableFilenames !== false : Boolean(b.readableFilenames);
      const v = validateCertificateBatch(b.rows || [], {maxBatch: maxAllowed, readableFilenames});
      if (!v.ok || !v.items.some(i => i.valid)) {
        const msg = v.issues.find(i => i.level === 'error')?.message || 'لا توجد أسماء صالحة لإصدار الشهادات.';
        throw new WisaaError(422, v.issues.find(i => i.level === 'error')?.code || 'no_valid_names', msg, {issues: v.issues});
      }
      if (path === '/api/wisaa/certificates/preview') return jsonRes({count: v.items.length, issues: v.issues, html: renderCertificatesHtml(v.items.slice(0, 3), b.template || {}, {origin: url.origin})});
      if (path === '/api/wisaa/certificates/print') return new Response(renderCertificatesHtml(v.items, b.template || {}, {origin: url.origin}), {headers: {...SECURITY_HEADERS, 'X-Robots-Tag': 'noindex, nofollow', 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self' data:; img-src data:", 'Cache-Control': 'no-store'}});
      if (path === '/api/wisaa/certificates/bundle') return binaryRes(await buildCertificateBundle(v.items, b.template || {}, {origin: url.origin}), 'application/zip', 'wisaa-certificates.zip');
      if (path === '/api/wisaa/certificates/docx') return binaryRes(await buildCertificatesDocx(v.items, b.template || {}), DOCX, 'wisaa-certificates.docx');
      if (path === '/api/wisaa/certificates/regenerate') {
        const {files, missing} = await regenerateCertificates(v.items, b.template || {}, (b.indexes || []).map(Number).slice(0, maxAllowed));
        if (!files.length) throw new WisaaError(422, 'nothing_to_regenerate', 'لا توجد شهادات مطابقة للأرقام المطلوبة.', {missing});
        return binaryRes(buildZip(files.map(f => ({name: f.fileName, content: f.bytes}))), 'application/zip', 'wisaa-certificates-retry.zip');
      }
    }
    if (path === '/api/wisaa/studio/export.docx' && method === 'POST') {
      sameOriginCookieWrite(request);
      const b = await readJson(request, 2 * 1024 * 1024);
      const safeMediaSrc = raw => {
        if (typeof raw !== 'string') return '';
        const s = raw.trim();
        if (!s || s.includes('..')) return '';
        if (/^\/assets\/[A-Za-z0-9_./-]+\.svg$/i.test(s)) return s;
        if (s.length <= 400 * 1024 && /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s)) return s;
        return '';
      };
      const qs = (Array.isArray(b.questions) ? b.questions.slice(0, 80) : []).filter(q => q && typeof q === 'object').map(rawQ => {
        const q = {...rawQ};
        if ('img' in q) {
          const safeImg = safeMediaSrc(q.img);
          if (safeImg) q.img = safeImg;
          else delete q.img;
        }
        if (q.media && typeof q.media === 'object') {
          const nextMedia = {...q.media};
          delete nextMedia.svg;
          if ('src' in nextMedia) {
            const safeSrc = safeMediaSrc(nextMedia.src);
            if (safeSrc) nextMedia.src = safeSrc;
            else delete nextMedia.src;
          }
          q.media = nextMedia;
        }
        return q;
      });
      if (!qs.length) throw new WisaaError(422, 'questions_required', 'أضف أسئلة أولًا قبل تصدير ملف Word.');
      const rawPrintOpts = b.opts && typeof b.opts === 'object' ? {...b.opts, ...b} : b;
      const reqResolved = (b.prompt || b.query) ? resolveReqPrefs(b) : null;
      const expPrintKey = parseOptBool(rawPrintOpts.includeKey);
      const reqIncludeKey = expPrintKey !== undefined ? expPrintKey : (reqResolved ? reqResolved.includeKey : undefined);
      if (reqIncludeKey === false && b.mode === 'key') throw new WisaaError(422, 'key_excluded_by_request', 'تم طلب الاختبار بدون نموذج الإجابة (includeKey: false).');
      const opts = normalizeSaudiPrintOpts({...rawPrintOpts, hdr: rawPrintOpts.hdr || 'saudi', publicOrigin: rawPrintOpts.publicOrigin || url.origin}, {defaultHdr: 'saudi', duration: '٤٥ دقيقة'});
      const isLtr = b.isLtr !== undefined ? Boolean(b.isLtr) : isEnglishModel({id: b.modelId || '', subject: b.subject || '', title: b.title || '', subjectAr: opts.subject || b.subject || '', questions: qs});
      const isKeyExport = b.mode === 'key' && reqIncludeKey !== false;
      const formObj = {label: String(b.formLabel || 'أ').slice(0, 4), formId: String(b.formId || '').slice(0, 48), questions: isKeyExport ? qs : stripListKeys(qs)};
      const svgByPath = await fetchLocalSvgAssets([formObj], request, env);
      const mergedOpts = {...opts, isLtr, explain: isKeyExport ? b.includeExplain !== false : false, inPlaceKey: isKeyExport ? opts.inPlaceKey : false};
      const metaLine = [opts.grade, opts.subject, formObj.formId ? `معرّف المطابقة: ${formObj.formId}` : ''].filter(Boolean).join(' · ');
      const docTitle = String(b.title || 'اختبار — منصة وِساع').slice(0, 160);
      const isDraftPreview = b.preview === true || b.draftPreview === true || b.allowDraftPreview === true;
      if (!isDraftPreview) {
        assertAuthorizedRights(qs, b);
        assertReady(qs, {...b, language: b.language || (isLtr ? 'en' : '')}, opts, 'لا يمكن التصدير النهائي لوجود أخطاء حرجة في الأسئلة أو مفاتيح الإجابة؛ صحّح البنود المرفوضة أو استخدم المعاينة الخاصة للمسودة.');
      }
      if (b.mode === 'key' && !isDraftPreview) {
        const bad = qs.filter(q => {
          const r = validateQuestionRecord({type: q.type || 'mcq', stem: q.q || q.stem || 'سؤال', options: q.o || q.options || [], answerKey: q.answerKey ?? (Number.isInteger(q.key) ? `opt_${q.key + 1}` : null)});
          return !r.valid && r.errors.some(e => e.includes('answer_key'));
        });
        if (bad.length) throw new WisaaError(422, 'incomplete_answer_key', 'أكمل مفاتيح الإجابة الموضوعية قبل تصدير نموذج الإجابة.');
      }
      const docArgs = {title: docTitle, metaLine, modelId: String(b.modelId || formObj.formId || 'STUDIO').slice(0, 48), forms: [formObj], opts: mergedOpts, brandLogoSvg: WISAA_LOGO_MONO_PRINT_SVG, svgByPath};
      const bytes = (b.mode === 'key' ? buildExamKeyDocx : buildExamSheetDocx)(docArgs);
      return binaryRes(bytes, DOCX, b.mode === 'key' ? 'wisaa-studio-key.docx' : 'wisaa-studio-exam.docx');
    }
    if (path === '/api/wisaa/teacher/schedule-parse' && method === 'POST') {
      const b = await readJson(request, 65536);
      return jsonRes(parseMadrasatiSchedule(b.text || '', b.existingClasses || []));
    }
    if (path === '/api/wisaa/export/docx' && method === 'POST') {
      sameOriginCookieWrite(request);
      const b = await readJson(request, 256 * 1024);
      // Strict allowlist: ad-hoc export can NEVER hide provenance, inject raw pages, or forge official approval/footer.
      const safeSections = Array.isArray(b.sections) ? b.sections.map(s => (s && typeof s === 'object' ? {...s, svg: undefined} : s)) : [];
      const bytes = await buildArabicDocx({
        title: String(b.title || 'مسودة مستند — وِساع').slice(0, 200),
        subtitle: String(b.subtitle || '').slice(0, 240),
        sections: safeSections,
        tables: Array.isArray(b.tables) ? b.tables : [],
        orientation: b.orientation === 'landscape' ? 'landscape' : 'portrait',
        brandLogoSvg: WISAA_LOGO_MONO_PRINT_SVG,
        showProvenance: true,
        pages: null,
        footerNote: '',
        documentIdentity: 'مسودة غير معتمدة — منصة وِساع',
        contentStatus: 'مسودة غير مراجعة',
        approvalStatus: 'لم يقدم',
        templateOrigin: b.templateOrigin === 'مقدم من المدرسة' ? 'مقدم من المدرسة' : 'مصمم للمنصة',
      });
      return binaryRes(bytes, DOCX, 'wisaa-draft.docx');
    }

    // ---------- OMR: compute for anyone; persistence (idempotent) for authenticated teachers ----------
    if (path === '/api/wisaa/omr/read' && method === 'POST') {
      const b = await readJson(request, FILE_JSON_LIMIT);
      const png = base64ToBytes(b.pngBase64, FILE_BYTES_LIMIT);
      const pageHash = await sha256Hex(png);
      const image = await decodePng(png);
      const questionCount = Math.min(60, Math.max(1, Number(b.questionCount) || 20));
      const writtenItems = (Array.isArray(b.writtenItems) ? b.writtenItems : []).slice(0, 5);
      const questionMeta = Array.isArray(b.questionMeta) ? b.questionMeta : (Array.isArray(b.answerKey?.answerKey) ? b.answerKey.answerKey : []);
      const read = readOmrSheet(image, {questionCount, writtenItems, questionMeta});
      if (!read.ok) return jsonRes({ok: false, error: read.error, messageAr: 'تعذر تحديد علامات الزوايا الأربع؛ أعد التصوير بحيث تظهر الورقة كاملة. لم تُسجل أي إجابة.'}, 422);
      const strip = toStripInput(read, {formIdByCode: b.formIdByCode || {}, pageHash});
      const studentIssues = strip?.omr?.studentNumberIssues || [];
      // Unreadable student number: grading may proceed, but approval is blocked until the teacher links the sheet.
      const enforceStudentReview = g => {
        if (!g || g.blockedReason || !studentIssues.length) return g;
        return {...g, status: 'pending_teacher_review', totalEarned: null,
          needsReview: [...(g.needsReview || []), {issue: 'student_number_unclear', messageAr: 'رقم الطالب غير مقروء بالكامل؛ اربط الورقة بالطالب قبل الاعتماد.'}]};
      };
      let graded = null;
      if (b.answerKey) {
        if (b.persist === true) {
          const actor = await teacher(request, env, ctx, previous, true);
          const db = requireDb(env);
          graded = enforceStudentReview(processOmrStrip(strip, b.answerKey, {existingFingerprints: new Set()}));
          // Never poison wisaa_operations with blocked sheets (wrong form, answer-key sheet, etc.)
          if (!graded?.ok) {
            return jsonRes({ok: false, error: graded?.blockedReason || 'omr_blocked', messageAr: graded?.messageAr || 'رُفض حفظ الورقة لتعارض النموذج أو المفتاح.', graded}, 422);
          }
          const fingerprint = strip?.sheetFingerprint || 'nofp:' + pageHash;
          const opId = 'omr_' + (await sha256Hex(actor.scopeId + '|' + fingerprint)).slice(0, 48);
          const keyHash = await sha256Hex(JSON.stringify({q: questionCount, w: writtenItems, k: b.answerKey}));
          const combinedHash = pageHash + ':' + keyHash.slice(0, 24);
          const now = nowMs(request, env);
          const result = {fingerprint, pageHash, keyHash, read: {...read, marks: read.marks.map(x => ({slot: x.slot, selected: x.selected, confidence: x.confidence}))}, graded};
          const serialized = JSON.stringify(result);
          if (serialized.length > 180000) throw new WisaaError(413, 'record_too_large', 'حجم نتيجة القراءة يتجاوز الحد المسموح للحفظ.');
          const prior = await db.prepare('SELECT input_hash, result_json FROM wisaa_operations WHERE scope_id=? AND operation_id=?').bind(actor.scopeId, opId).first();
          if (prior && prior.input_hash === combinedHash) {
            return jsonRes({ok: true, duplicate: true, messageAr: 'رُفعت هذه الصورة سابقًا بنفس المفتاح؛ أُعيدت النتيجة المحفوظة دون إنشاء نتيجة مكررة.', ...JSON.parse(prior.result_json)});
          }
          if (prior && b.supersede !== true) {
            return jsonRes({ok: false, error: 'rescan_exists', messageAr: 'توجد قراءة محفوظة لنفس الطالب والنموذج (صورة أخرى أو مفتاح معدّل). راجع القراءتين ثم اختر اعتماد الجديدة؛ لن تُستبدل تلقائيًا.', previous: JSON.parse(prior.result_json), current: result}, 409);
          }
          if (prior) {
            const prev = JSON.parse(prior.result_json);
            const supPayload = JSON.stringify({...result, supersedes: {pageHash: prev.pageHash, graded: prev.graded, supersededAt: now, by: actor.teacherId}});
            if (supPayload.length > 180000) throw new WisaaError(413, 'record_too_large', 'حجم سجل إعادة التصحيح يتجاوز الحد المسموح.');
            await db.prepare("UPDATE wisaa_operations SET input_hash=?, result_json=?, updated_at=? WHERE scope_id=? AND operation_id=?")
              .bind(combinedHash, supPayload, now, actor.scopeId, opId).run();
            return jsonRes({ok: true, duplicate: false, superseded: true, persisted: {saved: true, operationId: opId}, ...result});
          }
          const ins = await db.prepare(`INSERT INTO wisaa_operations (scope_id, operation_id, owner_id, kind, input_hash, status, provider, result_json, last_error, created_at, updated_at)
            VALUES (?,?,?,'omr_sheet',?,'completed','omr-v1',?,NULL,?,?) ON CONFLICT DO NOTHING`).bind(actor.scopeId, opId, actor.teacherId, combinedHash, serialized, now, now).run();
          return jsonRes({ok: true, duplicate: !ins.meta?.changes, persisted: {saved: Boolean(ins.meta?.changes), operationId: opId}, ...result});
        }
        graded = enforceStudentReview(processOmrStrip(strip, b.answerKey, {existingFingerprints: new Set()}));
      }
      return jsonRes({ok: true, persisted: null, read, strip, graded});
    }

    // ---------- Imports needing persistence ----------
    if (path === '/api/wisaa/import/noor' && method === 'POST') {
      const b = await readJson(request, FILE_JSON_LIMIT);
      const bytes = base64ToBytes(b.fileBase64, FILE_BYTES_LIMIT);
      const analysis = await analyzeNoorWorkbook(bytes, {mappingBySheet: b.mappingBySheet || {}, maxScore: b.maxScore, sheets: b.sheets || 'all'});
      if (b.persist !== true) return jsonRes({...analysis, persisted: null});
      const actor = await teacher(request, env, ctx, previous, true);
      const db = requireDb(env);
      const sha = await sha256Hex(bytes);
      const previousSummary = await previousImport(db, actor, 'noor', sha);
      const diff = previousSummary ? rosterDiff(previousSummary.students || [], analysis.students) : null;
      const saved = await persistImport(db, actor, 'noor', sha, {mappingBySheet: b.mappingBySheet || {}, maxScore: analysis.maxScore}, {students: analysis.students, combined: analysis.combined}, nowMs(request, env));
      return jsonRes({...analysis, persisted: saved, changesSincePrevious: diff});
    }
    if (path === '/api/wisaa/import/roster' && method === 'POST') {
      const b = await readJson(request, FILE_JSON_LIMIT);
      const bytes = base64ToBytes(b.fileBase64, FILE_BYTES_LIMIT);
      const actor = await teacher(request, env, ctx, previous, true);
      const db = requireDb(env);
      const book = await readXlsx(bytes);
      const sheet = book.sheets[Number(b.sheetIndex) || 0];
      if (!sheet) throw new WisaaError(422, 'sheet_not_found', 'الورقة غير موجودة.');
      const rawMap = b.mapping && typeof b.mapping === 'object' ? b.mapping : {};
      const validMap = Object.fromEntries(Object.entries(rawMap).filter(([, v]) => Number.isInteger(v) && v >= -1));
      const m = {...guessColumns(sheet.rows), ...validMap};
      if (m.nameCol < 0) throw new WisaaError(422, 'name_column_required', 'حدد عمود الاسم.');
      const incoming = [];
      for (let r = m.headerRow + 1; r < sheet.rows.length; r++) {
        const row = sheet.rows[r] || [];
        const name = String(row[m.nameCol] ?? '').trim();
        if (!name) continue;
        const ext = m.idCol >= 0 && row[m.idCol] !== null && row[m.idCol] !== undefined ? normalizeArabicDigits(String(row[m.idCol]).trim()) || null : null;
        incoming.push({name, externalId: ext, className: m.classCol >= 0 ? String(row[m.classCol] ?? '').trim() : sheet.name});
      }
      const sha = await sha256Hex(bytes);
      const prev = await previousImport(db, actor, 'roster', sha);
      const diff = rosterDiff(prev?.students || [], incoming);
      if (b.commit !== true) return jsonRes({preview: true, fileSha256: sha, diff});
      // Committed roster = previous roster + additions/updates; absent rows are kept (no silent delete).
      const rKey = s => s.externalId ? 'ext:' + normalizeArabicDigits(s.externalId) : 'name:' + normalizeArabicName(s.name);
      const merged = new Map((prev?.students || []).map(s => [rKey(s), s]));
      for (const s of [...diff.added, ...diff.updated, ...diff.unchanged]) merged.set(rKey(s), {name: s.name, externalId: s.externalId, className: s.className});
      const saved = await persistImport(db, actor, 'roster', sha, m, {students: [...merged.values()]}, nowMs(request, env));
      return jsonRes({preview: false, persisted: saved, diff, rosterSize: merged.size});
    }

    // ---------- Authenticated teacher endpoints ----------
    if (path === '/api/wisaa/me' && method === 'GET') {
      const a = await auth(0), entitlements = await resolveEntitlements(RDB(), a, env, NOW());
      return jsonRes({teacherId: a.teacherId, name: a.name, scopeId: a.scopeId, schoolId: a.schoolId, role: a.role, admin: Boolean(a.admin), platformAdmin: Boolean(a.admin), memberships: a.memberships, entitlements});
    }
    if (path === '/api/wisaa/entitlements' && method === 'GET') return jsonRes({entitlements: await resolveEntitlements(RDB(), await auth(0), env, NOW())});
    if (path === '/api/wisaa/admin/overview' && method === 'GET') {
      const a = await auth(0);
      if (!a.admin) throw new WisaaError(403, 'platform_admin_required', 'لوحة إشراف المنصة محصورة بمشرف المنصة فقط.');
      const db = RDB();
      const qCnt = async (t, w) => { try { return Number((await db.prepare(`SELECT COUNT(*) AS c FROM ${t}${w ? ' WHERE ' + w : ''}`).first())?.c || 0); } catch { return 0; } };
      const safeList = async sql => { try { return (await db.prepare(sql).all()).results || []; } catch { return []; } };
      const cLib = "visibility='community' AND review_status=", cSme = "scope_id='sme_reviews' AND kind='sme_item_review' AND json_extract(result_json,'$.decision')=";
      const [
        schoolsCount, activeMembersCount, communityLibraryPending, communityLibraryFlagged, communityLibraryPublished,
        formsTemplatesPending, formsTemplatesPublished, catalogReportsOpen,
        reviewItemsApproved, reviewItemsNeedsRevision, reviewItemsRejected, pendingLibraryItems, pendingFormsTemplates,
      ] = await Promise.all([
        qCnt('nafs_schools'), qCnt('nafs_school_members', 'active=1'),
        qCnt('wisaa_library_items', cLib + "'pending_review'"), qCnt('wisaa_library_items', cLib + "'flagged'"), qCnt('wisaa_library_items', cLib + "'published'"),
        qCnt('wisaa_forms_templates', "visibility='community' AND review_status IN ('pending_review','flagged')"), qCnt('wisaa_forms_templates', cLib + "'published'"),
        qCnt('wisaa_operations', "scope_id='catalog_reports' AND kind='catalog_report'"),
        qCnt('wisaa_operations', cSme + "'approved'"), qCnt('wisaa_operations', cSme + "'needs_revision'"), qCnt('wisaa_operations', cSme + "'rejected'"),
        safeList("SELECT id, kind, title, subject, grade, review_status AS reviewStatus, flags_count AS flagsCount, updated_at AS updatedAt FROM wisaa_library_items WHERE visibility='community' AND review_status IN ('pending_review','flagged') ORDER BY updated_at DESC LIMIT 50"),
        safeList("SELECT id, title, subject, grade, review_status AS reviewStatus, updated_at AS updatedAt FROM wisaa_forms_templates WHERE visibility='community' AND review_status IN ('pending_review','flagged') ORDER BY updated_at DESC LIMIT 50"),
      ]);
      return jsonRes({
        platformAdmin: true,
        piiFreePolicyAr: 'تعرض لوحة مشرف المنصة مؤشرات التشغيل وطابور مراجعة محتوى المجتمع فقط دون أي بيانات طلاب أو درجات أو سجلات سلوكية.',
        counts: {schoolsCount, activeMembersCount, communityLibraryPending, communityLibraryFlagged, communityLibraryPublished, formsTemplatesPending, formsTemplatesPublished, catalogReportsOpen, reviewItemsApproved, reviewItemsNeedsRevision, reviewItemsRejected},
        moderationQueue: {libraryItems: pendingLibraryItems, formsTemplates: pendingFormsTemplates},
      });
    }
    if (path === '/api/wisaa/reports' && method === 'GET') return jsonRes({reports: await reports.listReports(RDB(), await auth(0), Object.fromEntries(url.searchParams))});
    if (path === '/api/wisaa/reports' && method === 'POST') return jsonRes({report: await reports.createReport(RDB(), await auth(1), await readJson(request, 256 * 1024), NOW())}, 201);
    if (path === '/api/wisaa/reports/parse-upload' && method === 'POST') {
      await auth(1);
      const b = await readJson(request, FILE_JSON_LIMIT);
      return jsonRes(await reports.parseUploadedReportStructure({docxBytes: b.docxBase64 ? base64ToBytes(b.docxBase64, FILE_BYTES_LIMIT) : null, rawText: b.rawText || ''}));
    }
    if (path === '/api/wisaa/reports/from-initiative' && method === 'POST') return jsonRes(await reports.createInitiativeEvidenceReport(RDB(), await auth(1), await readJson(request, 256 * 1024), NOW()), 201);
    let m = /^\/api\/wisaa\/reports\/([A-Za-z0-9_]+)(?:\/(transition|evidence|events|versions|restore|refresh-computed|export\.docx|print))?$/.exec(path);
    if (m) {
      const [, id, sub] = m, db = RDB();
      if (!sub && method === 'GET') { const a = await auth(0); return jsonRes({report: await reports.getReport(db, a, id), evidence: await reports.listEvidence(db, a, id)}); }
      if (!sub && method === 'PATCH') return jsonRes({report: await reports.editReport(db, await auth(1), id, await readJson(request, 256 * 1024), NOW())});
      if (sub === 'transition' && method === 'POST') {
        const a = await auth(1), now = NOW();
        return jsonRes({report: await reports.transitionReport(db, a, id, await readJson(request, 16384), now, {allowSelfApproval: env.WISAA_ALLOW_SELF_APPROVAL === '1', entitlements: await resolveEntitlements(db, a, env, now)})});
      }
      if (sub === 'evidence' && method === 'POST') return jsonRes({evidence: await reports.addEvidence(db, await auth(1), id, await readJson(request, 16384), NOW())}, 201);
      if (sub === 'events' && method === 'GET') return jsonRes({events: await reports.listEvents(db, await auth(0), id)});
      if (sub === 'versions' && method === 'GET') return jsonRes(await reports.listReportVersions(db, await auth(0), id));
      if (sub === 'restore' && method === 'POST') return jsonRes({report: await reports.restoreReportVersion(db, await auth(1), id, await readJson(request, 8192), NOW())});
      if (sub === 'refresh-computed' && method === 'POST') {
        const a = await auth(1), b = await readJson(request, 8192);
        return jsonRes(await assessments.refreshAssessmentReportMetrics(db, a, id, b.assessmentId, NOW(), {expectedVersion: b.expectedVersion}));
      }
      if ((sub === 'export.docx' || sub === 'print') && method === 'GET') {
        const a = await auth(0), {report, snapshot} = await reports.getSnapshot(db, a, id, url.searchParams.get('version'));
        const model = reports.exportModel(report, snapshot, await reports.listEvidence(db, a, id));
        if (sub === 'export.docx') return binaryRes(await buildArabicDocx({...model, brandLogoSvg: WISAA_LOGO_MONO_PRINT_SVG}), DOCX, `wisaa-report-${report.id.slice(-8)}-v${snapshot ? snapshot.version : report.version}.docx`);
        return htmlRes(renderPrintView(model), 200, {path: '/wisaa/reports', url});
      }
    }
    if (path === '/api/wisaa/assistant/workflow' && method === 'POST') {
      const result = await runWorkflow(RDB(), env, await auth(1), await readJson(request, 16384), NOW(), {signal: request.signal});
      return jsonRes(result, result.replayed ? 200 : 201);
    }
    m = /^\/api\/wisaa\/assistant\/workflow\/([A-Za-z0-9_-]{8,80})\/cancel$/.exec(path);
    if (m && method === 'POST') return jsonRes(await cancelWorkflow(RDB(), await auth(1), m[1], NOW()));
    if (path === '/api/wisaa/entities' && method === 'GET') return jsonRes({entities: await listEntities(RDB(), await auth(0))});
    m = /^\/api\/wisaa\/entities\/([A-Za-z0-9_]+)$/.exec(path);
    if (m && method === 'GET') return jsonRes({entity: await getEntity(RDB(), await auth(0), m[1])});

    if ((path === '/api/wisaa/live/cards.svg' || path === '/api/wisaa/live/cards.print') && (method === 'GET' || method === 'POST')) {
      let roster = [];
      let count = Number(url.searchParams.get('count')) || (path.endsWith('.print') ? 20 : 8);
      let title = String(url.searchParams.get('title') || 'بطاقات الإجابة الصفية بالكاميرا — وِساع').trim().slice(0, 120);
      if (method === 'POST') {
        const b = await readJson(request, 65536);
        roster = Array.isArray(b.roster) ? b.roster : [];
        if (b.count) count = Number(b.count);
        if (b.title) title = String(b.title).trim().slice(0, 120);
      } else if (url.searchParams.get('names')) {
        roster = url.searchParams.get('names').split(/[,،]/).map(s => s.trim()).filter(Boolean);
      }
      if (path === '/api/wisaa/live/cards.print') {
        const html = classroomCards.renderClassroomCardsPrintHtml(roster, {title, count, origin: url.origin});
        return new Response(html, {headers: {...SECURITY_HEADERS, 'X-Robots-Tag': 'noindex, nofollow', 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': WISAA_HTML_CSP, 'Cache-Control': 'no-store'}});
      }
      const svg = classroomCards.renderClassroomCardDeckSvg(roster, {title, count});
      return new Response(svg, {headers: {...SECURITY_HEADERS, 'X-Robots-Tag': 'noindex, nofollow', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store'}});
    }
    if (path === '/api/wisaa/live' && method === 'GET') return jsonRes({sessions: await listTeacherLiveSessions(RDB(), await auth(0))});
    if (path === '/api/wisaa/live' && method === 'POST') {
      const a = await auth(1);
      const b = await readJson(request, 65536);
      let payload = b;
      if (b.modelId && (!Array.isArray(b.questions) || !b.questions.length)) {
        const mObj = modelById(String(b.modelId));
        if (!mObj) throw new WisaaError(404, 'model_not_found', 'النموذج المحدد غير موجود في البنك.');
        const qs = (mObj.items || []).map(id => fullItem(id)).filter(it => it && it.q && Array.isArray(it.o) && it.o.length >= 2 && Number.isInteger(it.c) && it.c >= 0 && it.c < it.o.length).slice(0, 20)
          .map(it => ({stem: String(it.q).slice(0, 400), options: it.o.slice(0, 6).map(x => String(x).slice(0, 200)), answer: it.c}));
        if (!qs.length) throw new WisaaError(422, 'model_empty', 'لا توجد أسئلة اختيار من متعدد قابلة للإطلاق في هذا النموذج.');
        payload = {title: String(b.title || mObj.title || 'جلسة صفية حية').slice(0, 120), questions: qs};
      } else if (b.assessmentId && (!Array.isArray(b.questions) || !b.questions.length)) {
        payload = await assessments.extractAssessmentLivePayload(RDB(), a, String(b.assessmentId), {title: b.title || '', maxQuestions: 20});
      }
      if (Array.isArray(payload?.questions) && payload.questions.length) {
        const liveCheck = evaluateAssessmentReadiness(
          payload.questions.map(q => {
            const idx = Number.isInteger(q.answer) ? q.answer : q.correctIndex;
            const {answer: _a, ...rest} = q;
            const optVal = Number.isInteger(idx) && Array.isArray(q.options) ? q.options[idx] : undefined;
            return {...rest, type: q.type || 'mcq', correctIndex: idx, ...(optVal !== undefined ? {answerKey: typeof optVal === 'object' && optVal ? optVal.text : optVal} : {})};
          }),
          {subject: b.subject || '', grade: b.grade || ''}
        );
        if (liveCheck.hasCriticalErrors) throw new WisaaError(422, 'critical_question_errors', 'لا يمكن إطلاق جلسة حية للطلاب لوجود أخطاء حرجة في الأسئلة.', {exportReady: false, criticalErrors: liveCheck.criticalErrors});
      }
      return jsonRes(await createLive(RDB(), a, payload, NOW()), 201);
    }
    m = /^\/api\/wisaa\/live\/(live_[a-f0-9]{32})(?:\/(control|card-scan))?$/.exec(path);
    if (m) {
      if (!m[2] && method === 'GET') return jsonRes(await teacherView(RDB(), await auth(0), m[1]));
      if (m[2] === 'control' && method === 'POST') return jsonRes(await controlLive(RDB(), await auth(1), m[1], await readJson(request, 4096), NOW()));
      if (m[2] === 'card-scan' && method === 'POST') return jsonRes(await classroomCards.ingestClassroomCardScans(RDB(), await auth(1), m[1], await readJson(request, FILE_JSON_LIMIT), base64ToBytes, NOW()));
    }
    if (path === '/api/wisaa/live/join' && method === 'POST') {
      sameOriginCookieWrite(request);
      const r = await joinLive(RDB(), await readJson(request, 4096), NOW());
      return jsonRes({sessionId: r.sessionId, title: r.title}, 201, {'Set-Cookie': r.setCookie});
    }
    if (path === '/api/wisaa/live/state' && method === 'GET') {
      if (url.searchParams.get('probe') === '1') {
        try { return jsonRes(await studentState(RDB(), request, NOW())); }
        catch (e) { if (e?.status === 401 || e?.status === 404) return jsonRes({joined: false}); throw e; }
      }
      return jsonRes(await studentState(RDB(), request, NOW()));
    }
    if (path === '/api/wisaa/live/answer' && method === 'POST') { sameOriginCookieWrite(request); return jsonRes(await answerLive(RDB(), request, await readJson(request, 4096), NOW())); }
    if (path === '/api/wisaa/live/display' && method === 'GET') return jsonRes(await displayView(RDB(), url.searchParams.get('code'), NOW()));

    if (path === '/api/wisaa/library' && method === 'GET') return jsonRes({items: await library.listLibraryItems(RDB(), await auth(0), Object.fromEntries(url.searchParams))});
    if (path === '/api/wisaa/library' && method === 'POST') return jsonRes({item: await library.createLibraryItem(RDB(), await auth(1), await readJson(request, 256 * 1024), NOW())}, 201);
    m = /^\/api\/wisaa\/library\/([A-Za-z0-9_]+)\/(publish|copy|upstream-diff|flag)$/.exec(path);
    if (m) {
      const [, id, sub] = m, db = RDB(), now = NOW();
      if (sub === 'publish' && method === 'POST') {
        const a = await auth(1), pubBody = await readJson(request, 8192);
        const libRow = await db.prepare('SELECT payload_json FROM wisaa_library_items WHERE id=?').bind(id).first().catch(() => null);
        if (libRow?.payload_json) {
          let lp = null;
          try { lp = JSON.parse(libRow.payload_json); } catch {}
          if (lp) assertAuthorizedRights(collectAssessmentQuestions(lp), lp);
        }
        const item = await library.publishLibraryItem(db, a, id, pubBody, now);
        invalidateCommunityCache(db);
        return jsonRes({item});
      }
      if (sub === 'copy' && method === 'POST') { const a = await auth(1); await readJson(request, 4096); return jsonRes({item: await library.copyLibraryItem(db, a, id, now)}, 201); }
      if (sub === 'upstream-diff' && method === 'GET') return jsonRes(await library.compareUpstreamUpdate(db, await auth(0), id));
      if (sub === 'flag' && method === 'POST') { const item = await library.flagLibraryItem(db, await auth(1), id, (await readJson(request, 8192)).reason, now); invalidateCommunityCache(db); return jsonRes({item}); }
    }

    if (path === '/api/wisaa/teacher/records' && method === 'GET') return jsonRes({records: await teacherTools.listTeacherRecords(RDB(), await auth(0), Object.fromEntries(url.searchParams))});
    if (path === '/api/wisaa/teacher/records' && method === 'POST') return jsonRes({record: await teacherTools.createTeacherRecord(RDB(), await auth(1), await readJson(request, 128 * 1024), NOW())}, 201);
    if (path === '/api/wisaa/teacher/portfolio.docx' && method === 'GET') {
      const bytes = await teacherTools.exportPerformancePortfolioDocx(RDB(), await auth(0), {recordId: url.searchParams.get('recordId') || undefined, schoolName: url.searchParams.get('schoolName') || undefined});
      return binaryRes(bytes, DOCX, url.searchParams.get('recordId') ? 'wisaa-performance-evidence.docx' : 'wisaa-performance-portfolio.docx');
    }

    if (path === '/api/wisaa/bank/questions' && method === 'GET') return jsonRes({questions: await assessments.listBankQuestions(RDB(), await auth(0), Object.fromEntries(url.searchParams))});
    if (path === '/api/wisaa/bank/questions' && method === 'POST') return jsonRes({question: await assessments.saveBankQuestion(RDB(), await auth(1), await readJson(request, 128 * 1024), NOW())}, 201);
    m = /^\/api\/wisaa\/bank\/questions\/([A-Za-z0-9_]+)\/version$/.exec(path);
    if (m && method === 'POST') return jsonRes(await assessments.versionBankQuestion(RDB(), await auth(1), m[1], await readJson(request, 128 * 1024), NOW()), 201);
    if (path === '/api/wisaa/assessments' && method === 'GET') return jsonRes({assessments: await assessments.listSavedAssessments(RDB(), await auth(0), {...Object.fromEntries(url.searchParams), now: NOW()})});
    if (path === '/api/wisaa/assessments' && method === 'POST') {
      const a = await auth(1), rawB = await readJson(request, 512 * 1024), db = RDB();
      const b = (rawB?.prompt || rawB?.query)
        ? (() => {
            const rr = resolveReqPrefs(rawB);
            const expPolKey = parseOptBool(rawB?.policy?.includeKey);
            const effKey = expPolKey !== undefined ? expPolKey : rr.includeKey;
            return {...rawB, includeKey: effKey, policy: {...(rawB.policy || {}), includeKey: effKey}};
          })()
        : rawB;
      const inspectPool = collectAssessmentQuestions(b).slice(0, 200);
      if (b?.status === 'assigned' && Array.isArray(b?.questionIds) && b.questionIds.length) {
        const ids = [...new Set(b.questionIds.slice(0, 200).map(String).filter(Boolean))];
        if (ids.length) {
          const {results} = await db.prepare(`SELECT payload_json FROM wisaa_bank_questions WHERE scope_id=? AND id IN (${ids.map(() => '?').join(',')})`).bind(a.scopeId, ...ids).all().catch(() => ({results: []}));
          for (const row of results || []) { try { inspectPool.push(JSON.parse(row.payload_json)); } catch {} }
        }
      }
      if (b?.status === 'assigned') assertAuthorizedRights(inspectPool, b);
      const readiness = inspectPool.length ? evalReadiness(inspectPool, b, b?.blueprint) : null;
      if (b?.status === 'assigned' && readiness?.hasCriticalErrors) throw new WisaaError(422, 'critical_question_errors', 'لا يمكن إسناد الاختبار للطلاب لوجود أخطاء حرجة في الأسئلة؛ احفظه كمسودة وصحّح الأخطاء أولًا.', {exportReady: false, criticalErrors: readiness.criticalErrors});
      const created = await assessments.createSavedAssessment(db, a, b, NOW());
      return jsonRes({assessment: created, ...(readiness ? {readiness, exportReady: readiness.exportReady && b?.status !== 'draft'} : {})}, 201);
    }
    m = /^\/api\/wisaa\/assessments\/join\/([A-Za-z0-9_-]{4,40})(?:\/(start|draft|submit))?$/.exec(path);
    if (m) {
      const [, code, sub] = m, db = RDB();
      if (!sub && method === 'GET') return jsonRes(await assessments.getAssessmentByShareCode(db, code, {formCode: url.searchParams.get('form') || undefined, now: NOW()}));
      if (sub === 'start' && method === 'POST') { sameOriginCookieWrite(request); return jsonRes(await assessments.startAssessmentSession(db, code, await readJson(request, 16384), NOW())); }
      if (sub === 'draft' && method === 'POST') { sameOriginCookieWrite(request); return jsonRes(await assessments.saveAssessmentDraft(db, code, await readJson(request, 128 * 1024), NOW())); }
      if (sub === 'submit' && method === 'POST') { sameOriginCookieWrite(request); return jsonRes(await assessments.submitAssessmentAttempt(db, code, await readJson(request, 128 * 1024), NOW(), {shareCodeOnly: true}), 201); }
    }
    m = /^\/api\/wisaa\/assessments\/([A-Za-z0-9_]+)\/submissions(?:\/([A-Za-z0-9_]+)\/grade)?$/.exec(path);
    if (m) {
      const [, asmId, subId] = m, db = RDB();
      if (!subId && method === 'GET') {
        const a = await auth(0), now = NOW();
        if (url.searchParams.get('format') === 'csv') {
          return binaryRes(new TextEncoder().encode(assessments.formatAssessmentSubmissionsCsv(await assessments.listAssessmentSubmissions(db, a, asmId, {now}))), 'text/csv; charset=utf-8', `wisaa-submissions-${asmId.slice(-8)}.csv`);
        }
        return jsonRes(await assessments.listAssessmentSubmissions(db, a, asmId, {limit: url.searchParams.get('limit'), cursor: url.searchParams.get('cursor'), now}));
      }
      if (subId && method === 'POST') return jsonRes(await assessments.gradeAssessmentSubmissionManual(db, await auth(1), asmId, subId, await readJson(request, 32768), NOW()));
    }
    const checkRowReadiness = (row, errMsg, form = '') => {
      let fd = {}, pol = {};
      try { fd = row?.forms_json ? JSON.parse(row.forms_json) : {}; } catch {}
      try { pol = row?.policy_json ? JSON.parse(row.policy_json) : {}; } catch {}
      const qs = collectAssessmentQuestions(fd, form ? {form} : undefined);
      assertAuthorizedRights(qs, pol);
      assertReady(qs, {...pol, subject: pol?.subject || fd?.subject || row?.title || ''}, fd, errMsg);
      return {fd, pol};
    };
    const handleExternalIngest = async (asmIdOverride = '') => {
      const a = await auth(1), b = await readJson(request, 256 * 1024);
      const driftCheck = (Array.isArray(b.questionMap) && Array.isArray(b.headers))
        ? detectFormsMapDrift(b.questionMap, b.headers, {expectedVersion: b.expectedVersion, importedVersion: b.importedVersion, importedQuestionIds: b.importedQuestionIds, importedOptions: b.importedOptions})
        : null;
      if (driftCheck && b.enforceDriftGuard === true && driftCheck.hasDrift) {
        throw new WisaaError(409, 'forms_map_drift_blocked', driftCheck.summaryAr || 'تم رصد انحراف في خريطة أسئلة Forms.', {driftCheck});
      }
      const res = await assessments.ingestExternalResults(RDB(), a, asmIdOverride ? {...b, assessmentId: asmIdOverride} : b, NOW());
      return jsonRes(driftCheck ? {...res, driftCheck} : res);
    };
    m = /^\/api\/wisaa\/assessments\/([A-Za-z0-9_]+)\/external-results$/.exec(path);
    if (m && method === 'POST') return await handleExternalIngest(m[1]);
    if (path === '/api/wisaa/external-results/ingest' && method === 'POST') return await handleExternalIngest('');
    if (path === '/api/wisaa/render-jobs' && method === 'GET') return jsonRes({renderJobs: await assessments.listRenderJobs(RDB(), await auth(0), Object.fromEntries(url.searchParams))});
    if (path === '/api/wisaa/render-jobs' && method === 'POST') return jsonRes({renderJob: await assessments.recordRenderJob(RDB(), await auth(1), await readJson(request, 65536), NOW())}, 201);
    m = /^\/api\/wisaa\/assessments\/([A-Za-z0-9_]+)\/rekey(?:\/(preview|rollback|history))?$/.exec(path);
    if (m) {
      const [, asmId, sub] = m, db = RDB();
      if (sub === 'history' && method === 'GET') return jsonRes(await assessments.getAssessmentRekeyHistory(db, await auth(0), asmId));
      if (method === 'POST') {
        const a = await auth(1), now = NOW(), b = await readJson(request, 16384);
        if (sub === 'rollback') return jsonRes(await assessments.rollbackAssessmentRekey(db, a, asmId, b, now));
        return jsonRes(await assessments.rekeyAssessmentQuestion(db, a, asmId, sub === 'preview' ? {...b, preview: true} : b, now));
      }
    }
    m = /^\/api\/wisaa\/assessments\/([A-Za-z0-9_]+)\/(accreditation|accredit)$/.exec(path);
    if (m) {
      if (m[2] === 'accreditation' && method === 'GET') return jsonRes(await assessments.getAssessmentAccreditation(RDB(), await auth(0), m[1]));
      if (m[2] === 'accredit' && method === 'POST') {
        const a = await auth(1), db = RDB();
        const row = await db.prepare('SELECT title, forms_json, policy_json FROM wisaa_saved_assessments WHERE id=? AND scope_id=?').bind(m[1], a.scopeId).first().catch(() => null);
        if (row?.forms_json) checkRowReadiness(row, 'لا يمكن اعتماد نسخة نهائية تحتوي أخطاء حرجة في الأسئلة.');
        return jsonRes(await assessments.accreditSavedAssessment(db, a, m[1], await readJson(request, 16384), NOW()));
      }
    }
    m = /^\/api\/wisaa\/assessments\/([A-Za-z0-9_]+)\/paper-submission$/.exec(path);
    if (m && method === 'POST') return jsonRes(await assessments.recordPaperOrRosterSubmission(RDB(), await auth(1), m[1], await readJson(request, 128 * 1024), NOW()), 201);
    m = /^\/api\/wisaa\/assessments\/([A-Za-z0-9_]+)\/variant-pack$/.exec(path);
    if (m && method === 'GET') {
      const a = await auth(0), part = url.searchParams.get('part') || 'meta', db = RDB();
      if (part !== 'meta' && url.searchParams.get('preview') !== '1') {
        const row = await db.prepare('SELECT title, forms_json, policy_json FROM wisaa_saved_assessments WHERE id=? AND scope_id=?').bind(m[1], a.scopeId).first().catch(() => null);
        if (row?.forms_json) checkRowReadiness(row, 'لا يمكن تصدير حزمة النماذج النهائية لوجود أخطاء حرجة في الأسئلة؛ استخدم المعاينة الخاصة أو صحّح الأخطاء أولًا.', part === 'zip' ? '' : (url.searchParams.get('form') || ''));
      }
      const pack = await assessments.buildAssessmentVariantPack(db, a, m[1], {
        form: url.searchParams.get('form') || '', part, schoolName: url.searchParams.get('schoolName') || '',
        includeExplain: url.searchParams.get('explain') !== '0', includeKey: parseOptBool(url.searchParams.get('includeKey')),
        printOpts: {publicOrigin: url.origin, ...Object.fromEntries(url.searchParams)}, request, env,
      });
      return part === 'meta' ? jsonRes(pack.meta) : binaryRes(pack.bytes, pack.mime, pack.filename);
    }
    m = /^\/api\/wisaa\/assessments\/([A-Za-z0-9_]+)\/(share-state|share-bundle-index|supplementary-paper\.docx)$/.exec(path);
    if (m) {
      const [, asmId, sub] = m, db = RDB();
      const loadOwnedAsm = async actor => {
        const row = await db.prepare('SELECT * FROM wisaa_saved_assessments WHERE id=? AND scope_id=?').bind(asmId, actor.scopeId).first();
        if (!row || (row.owner_id !== actor.teacherId && actor.role !== 'director')) throw new WisaaError(404, 'assessment_not_found', 'الاختبار غير موجود في مساحتك.');
        return row;
      };
      if (sub === 'share-state' && method === 'POST') {
        const a = await auth(1), b = await readJson(request, 8192), act = String(b?.action || '').trim().toLowerCase();
        if (act === 'assign' || act === 'publish' || b?.status === 'assigned') checkRowReadiness(await loadOwnedAsm(a), 'لا يمكن إسناد الاختبار للطلاب لوجود أخطاء حرجة في الأسئلة؛ صحّح الأخطاء أولًا.');
        return jsonRes(await assessments.updateAssessmentShareState(db, a, asmId, b, NOW()));
      }
      if (sub === 'share-bundle-index' && method === 'GET') {
        const row = await loadOwnedAsm(await auth(0));
        let fd = {}, pol = {};
        try { fd = row.forms_json ? JSON.parse(row.forms_json) : {}; } catch {}
        try { pol = row.policy_json ? JSON.parse(row.policy_json) : {}; } catch {}
        return jsonRes(assessments.buildShareBundleIndex({
          id: row.id, title: row.title, shareCode: row.share_code, status: row.status,
          version: Number(row.version) || 1, durationMinutes: Number(pol.durationMinutes || fd.durationMinutes || 30),
          policy: pol, forms: Array.isArray(fd.forms) ? fd.forms : [],
        }, {origin: url.origin, now: NOW()}));
      }
      if (sub === 'supplementary-paper.docx' && method === 'GET') {
        const row = await loadOwnedAsm(await auth(0)), formCode = url.searchParams.get('form') || '';
        const isPrev = url.searchParams.get('preview') === '1' || String(url.searchParams.get('mode') || '').trim().toLowerCase() === 'preview';
        let fd = {}, pol = {};
        try { fd = row.forms_json ? JSON.parse(row.forms_json) : {}; } catch {}
        try { pol = row.policy_json ? JSON.parse(row.policy_json) : {}; } catch {}
        const qs = collectAssessmentQuestions(fd, formCode ? {form: formCode} : undefined);
        const vr = qs.length ? evalReadiness(qs, {...pol, subject: pol?.subject || fd?.subject || row?.title || ''}, fd) : {hasCriticalErrors: false, criticalErrors: []};
        if (!isPrev && vr.hasCriticalErrors) throw new WisaaError(422, 'critical_question_errors', 'لا يمكن تصدير الورقة المكملة النهائية لوجود أخطاء حرجة في الأسئلة؛ صحّح الأخطاء أولًا.', {exportReady: false, criticalErrors: vr.criticalErrors});
        const suppChoiceQ = url.searchParams.get('teacherChoice');
        const pkg = buildFormsInterchangePackage(fd, {
          title: row.title || '', subject: pol.subject || fd.subject || '', grade: pol.grade || fd.grade || '',
          formCode, teacherChoice: suppChoiceQ || 'proceed_partial_with_supplementary_paper', includeKey: false,
        });
        const gate = validateFormsExportApproval(pkg, {
          teacherChoice: suppChoiceQ ?? '',
          approvalHash: url.searchParams.get('approvalHash') || url.searchParams.get('approvalToken') || '',
          questionsVersion: url.searchParams.get('questionsVersion') || '',
          targetLabel: 'الورقة المكملة (DOCX)', isSupplementaryOnly: true, explicitChoiceProvided: url.searchParams.has('teacherChoice'),
        });
        if (isPrev) {
          if (!gate.ok && (gate.status === 400 || gate.status === 409)) throw new WisaaError(gate.status, gate.code, gate.messageAr, gate.details);
          return jsonRes({
            preview: true, downloadable: false, exportReady: !vr.hasCriticalErrors, criticalErrors: vr.criticalErrors,
            manifest: pkg.manifest, questionsVersion: pkg.questionsVersion, approvalHash: pkg.approvalHash, approvalToken: pkg.approvalHash,
            approvalRequired: gate.needsChoice, approvalSatisfied: gate.choiceSatisfied, allowedChoices: pkg.manifest.allowedChoices, includeKey: false,
          });
        }
        if (!gate.ok) throw new WisaaError(gate.status, gate.code, gate.messageAr, gate.details);
        return binaryRes(buildSupplementaryPaperDocx(pkg, {title: url.searchParams.get('title') || '', schoolName: url.searchParams.get('schoolName') || ''}), DOCX, `wisaa-supplementary-paper-${row.id.slice(-8)}.docx`);
      }
    }
    if (path === '/api/wisaa/analytics/connect-intervention' && method === 'POST') return jsonRes(await assessments.generateConnectedInterventionBundle(RDB(), await auth(1), await readJson(request, 256 * 1024), NOW()), 201);
    if (path === '/api/wisaa/plans' && method === 'GET') return jsonRes({plans: await assessments.listRemedialPlans(RDB(), await auth(0))});
    if (path === '/api/wisaa/plans/workbook.docx' && method === 'POST') {
      const b = await readJson(request, 256 * 1024);
      return binaryRes(assessments.buildRemedialWorkbookDocx(b.plan || b, {schoolName: b.schoolName || ''}), DOCX, 'wisaa-remedial-workbook.docx');
    }
    m = /^\/api\/wisaa\/plans\/([A-Za-z0-9_]+)(?:\/(workbook\.docx|remeasure))?$/.exec(path);
    if (m) {
      const [, planId, sub] = m, db = RDB();
      if (sub === 'workbook.docx' && method === 'GET') {
        const ent = await getEntity(db, await auth(0), planId);
        if (ent.type !== 'plan') throw new WisaaError(404, 'plan_not_found', 'الخطة العلاجية غير موجودة.');
        return binaryRes(assessments.buildRemedialWorkbookDocx(ent.payload || {}, {schoolName: url.searchParams.get('schoolName') || ''}), DOCX, `wisaa-workbook-${ent.id.slice(-8)}.docx`);
      }
      if (!sub && method === 'PATCH') return jsonRes({plan: await assessments.updateRemedialPlan(db, await auth(1), planId, await readJson(request, 65536), NOW())});
      if (sub === 'remeasure' && method === 'POST') return jsonRes(await assessments.remeasureRemedialPlan(db, await auth(1), planId, await readJson(request, 65536), NOW()));
    }

    if (path === '/api/wisaa/family/links' && method === 'GET') return jsonRes({links: await family.listTeacherFamilyLinks(RDB(), await auth(0), NOW())});
    if (path === '/api/wisaa/family/links' && method === 'POST') return jsonRes(await family.createFamilyLink(RDB(), await auth(1), await readJson(request, 8192), NOW()), 201);
    m = /^\/api\/wisaa\/family\/links\/([A-Za-z0-9_]+)\/revoke$/.exec(path);
    if (m && method === 'POST') return jsonRes(await family.revokeFamilyLink(RDB(), {actor: await auth(1)}, m[1], NOW()));
    if (path === '/api/wisaa/family/claim' && method === 'POST') {
      sameOriginCookieWrite(request);
      const r = await family.claimFamilyLink(RDB(), await readJson(request, 4096), NOW());
      return jsonRes({linkId: r.linkId, studentFirstName: r.studentFirstName, expiresAt: r.expiresAt}, 201, {'Set-Cookie': r.setCookie});
    }
    if (path === '/api/wisaa/family/digest' && method === 'GET') {
      if (url.searchParams.get('probe') === '1') {
        try { return jsonRes(await family.getGuardianDigest(RDB(), request, NOW())); }
        catch (e) { if (e?.status === 401 || e?.status === 404) return jsonRes({linked: false}); throw e; }
      }
      return jsonRes(await family.getGuardianDigest(RDB(), request, NOW()));
    }
    if (path === '/api/wisaa/family/preferences' && method === 'PATCH') { sameOriginCookieWrite(request); return jsonRes(await family.updateGuardianPreferences(RDB(), request, await readJson(request, 4096), NOW())); }
    if (path === '/api/wisaa/family/revoke' && method === 'POST') {
      sameOriginCookieWrite(request);
      const r = await family.revokeFamilyLink(RDB(), {request}, null, NOW());
      return jsonRes({revoked: r.revoked, linkId: r.linkId}, 200, r.setCookie ? {'Set-Cookie': r.setCookie} : {});
    }

    if (path === '/api/wisaa/school/klisha-prefs' && (method === 'GET' || method === 'PUT' || method === 'POST')) {
      const db = RDB(), opId = 'school_klisha_prefs';
      if (method === 'GET') {
        const a = await auth(0), row = await db.prepare("SELECT result_json, updated_at FROM wisaa_operations WHERE scope_id=? AND operation_id=? AND kind='school_klisha_prefs'").bind(a.scopeId, opId).first();
        let prefs = null; try { prefs = row?.result_json ? JSON.parse(row.result_json) : null; } catch {}
        return jsonRes({ok: true, scopeId: a.scopeId, schoolId: a.schoolId || null, saved: Boolean(prefs), updatedAt: row?.updated_at || null, preferences: prefs || {headerStyle: 'direct_first_page', schoolName: '', educationDept: '', academicYear: '', semester: '', genderLabel: '', showMinistryDefault: false}}, 200, {'Cache-Control': 'no-store'});
      }
      const a = await auth(1), b = await readJson(request, 128 * 1024), now = NOW();
      const sClip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
      const rawLogo = typeof b.logoDataUrl === 'string' ? b.logoDataUrl.trim() : '';
      const safeLogo = rawLogo.length <= 96 * 1024 && /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(rawLogo) ? rawLogo : '';
      const cleanPrefs = {
        scopeId: a.scopeId, schoolId: a.schoolId || null,
        headerStyle: /^(?:detailed_cover|direct_first_page|saudi|compact)$/.test(String(b.headerStyle || '')) ? String(b.headerStyle) : 'direct_first_page',
        schoolName: sClip(b.schoolName, 140), educationDept: sClip(b.educationDept, 120),
        academicYear: sClip(b.academicYear, 24), semester: sClip(b.semester, 40), genderLabel: sClip(b.genderLabel, 32),
        showMinistryDefault: false, ...(safeLogo ? {logoDataUrl: safeLogo} : {}),
      };
      const ser = JSON.stringify(cleanPrefs);
      await db.prepare("INSERT INTO wisaa_operations (scope_id,operation_id,owner_id,kind,input_hash,status,provider,result_json,last_error,created_at,updated_at) VALUES (?,?,?,'school_klisha_prefs',?,'completed','klisha-v1',?,NULL,?,?) ON CONFLICT(scope_id,operation_id) DO UPDATE SET owner_id=excluded.owner_id,input_hash=excluded.input_hash,result_json=excluded.result_json,updated_at=excluded.updated_at")
        .bind(a.scopeId, opId, a.teacherId, await sha256Hex(ser), ser, now, now).run();
      return jsonRes({ok: true, scopeId: a.scopeId, schoolId: a.schoolId || null, saved: true, updatedAt: now, preferences: cleanPrefs}, 200, {'Cache-Control': 'no-store'});
    }
    if (path === '/api/wisaa/school/lifecycle' && method === 'GET') return jsonRes(await schoolLifecycle.getSchoolLifecycleStatus(RDB(), await auth(0)));
    if (path === '/api/wisaa/school/rollover' && method === 'POST') return jsonRes(await schoolLifecycle.performTermRollover(RDB(), await auth(1), await readJson(request, 8192), NOW()));
    if (path === '/api/wisaa/school/handover' && method === 'POST') return jsonRes(await schoolLifecycle.handoverSchoolDirector(RDB(), await auth(1), await readJson(request, 8192), NOW()));
    m = /^\/api\/wisaa\/school\/members\/([A-Za-z0-9_-]{4,80})\/revoke$/.exec(path);
    if (m && method === 'POST') return jsonRes(await schoolLifecycle.revokeSchoolMember(RDB(), await auth(1), m[1], await readJson(request, 8192), NOW()));
    if (path === '/api/wisaa/school/tamayoz-export' && method === 'POST') {
      sameOriginCookieWrite(request);
      let body = {};
      if ((request.headers.get('Content-Type') || '').toLowerCase().includes('application/json')) {
        try { body = await readJson(request, 16384); } catch { body = {}; }
      }
      const requestedSchool = Boolean((request.headers.get('X-Wisaa-School') || '').trim() || /^school:/i.test((request.headers.get('X-Wisaa-Scope') || '').trim()) || (url.searchParams.get('school') || '').trim() || (url.searchParams.get('schoolId') || '').trim());
      let actor = null;
      try { actor = await auth(0); } catch (err) {
        if (err instanceof WisaaError && err.code === 'school_access_required') throw err;
        if (requestedSchool) throw new WisaaError(403, 'school_access_required', 'تصدير بيانات مدرسة محددة يتطلب تسجيل الدخول وعضوية نشطة فيها.');
      }
      return binaryRes(await schoolLifecycle.exportSchoolTamayozDocx(env, actor, buildArabicDocx, {schoolNameOverride: typeof body?.schoolName === 'string' ? body.schoolName : ''}), DOCX, 'wisaa-tamayoz-evidence.docx');
    }

    if ((path === '/api/wisaa/forms/export-package' || path === '/api/wisaa/forms/supplementary-paper.docx') && method === 'POST') {
      const b = await readJson(request, 512 * 1024), isSuppRoute = path === '/api/wisaa/forms/supplementary-paper.docx';
      const fmt = isSuppRoute ? 'supplementary' : String(url.searchParams.get('format') || b.format || 'json').trim().toLowerCase();
      const rawChoice = String(b.teacherChoice ?? b.teacherApproval?.choice ?? url.searchParams.get('teacherChoice') ?? '').trim();
      const normChoice = rawChoice === 'partial_plus_supplementary_paper' ? 'proceed_partial_with_supplementary_paper' : rawChoice;
      const providedHash = String(b.approvalHash || b.approvalToken || b.expectedApprovalHash || b.teacherApproval?.approvalHash || url.searchParams.get('approvalHash') || '').trim();
      const providedVer = String(b.questionsVersion || b.expectedQuestionsVersion || b.teacherApproval?.questionsVersion || url.searchParams.get('questionsVersion') || '').trim();
      const wantKey = isSuppRoute ? false : (parseOptBool(b.includeKey ?? url.searchParams.get('includeKey')) ?? ((b.prompt || b.query) ? resolveReqPrefs(b).includeKey : true));
      const isExplicitPreview = b.preview === true || b.draftPreview === true || b.allowDraftPreview === true || b.dryRun === true || String(b.mode || url.searchParams.get('mode') || '').trim().toLowerCase() === 'preview' || url.searchParams.get('preview') === '1' || fmt === 'preview';
      const isSuppFormat = isSuppRoute || fmt === 'supplementary' || fmt === 'supplementary_docx';
      const isFinalBinary = isSuppFormat || fmt === 'docx' || fmt === 'zip';
      const pkg = buildFormsInterchangePackage(b.assessment || b.questions || b, {title: b.title || '', subject: b.subject || '', grade: b.grade || '', formCode: b.formCode || '', teacherChoice: normChoice || (isSuppRoute ? 'proceed_partial_with_supplementary_paper' : ''), includeKey: wantKey});
      const srcQs = collectAssessmentQuestions(b);
      if ((isFinalBinary || !isExplicitPreview) && srcQs.length) {
        assertAuthorizedRights(srcQs, b.assessment && typeof b.assessment === 'object' ? b.assessment : b);
        assertReady(srcQs, b, b.assessment && typeof b.assessment === 'object' ? b.assessment : b, 'لا يمكن تصدير حزمة Forms النهائية لوجود أخطاء حرجة في الأسئلة؛ صحّحها أولًا.');
      }
      const gate = validateFormsExportApproval(pkg, {teacherChoice: rawChoice, approvalHash: providedHash, questionsVersion: providedVer, targetLabel: fmt === 'docx' ? 'ملف Word (DOCX)' : (fmt === 'zip' ? 'حزمة ZIP' : 'الورقة المكملة (DOCX)'), isSupplementaryOnly: isSuppFormat, explicitChoiceProvided: isSuppRoute ? (Object.hasOwn(b, 'teacherChoice') || Object.hasOwn(b, 'teacherApproval') || url.searchParams.has('teacherChoice')) : true});
      const makeSupp = () => buildSupplementaryPaperDocx(pkg, {title: b.supplementaryTitle || '', schoolName: b.schoolName || '', includeMappingTable: b.includeMappingTable !== false});
      if (isFinalBinary) {
        if (!gate.ok) throw new WisaaError(gate.status, gate.code, gate.messageAr, gate.details);
        if (isSuppFormat) return binaryRes(makeSupp(), DOCX, 'supplementary-paper.docx');
        if (fmt === 'docx') return binaryRes(pkg.docxBytes, DOCX, pkg.docxFilename);
        const suppMode = String(b.supplementaryMode || '').trim().toLowerCase();
        const zipFiles = [{name: pkg.docxFilename, content: pkg.docxBytes}, {name: 'wisaa-forms-manifest.json', content: new TextEncoder().encode(JSON.stringify(pkg.manifest, null, 2))}];
        if (gate.normChoice === 'proceed_partial_with_supplementary_paper' || b.includeSupplementaryPaper === true || ['paper', 'supplementary_paper', 'include'].includes(suppMode)) zipFiles.push({name: 'supplementary-paper.docx', content: makeSupp()});
        return binaryRes(buildZip(zipFiles), 'application/zip', 'wisaa-forms-package.zip');
      }
      if (!gate.ok && (gate.status === 400 || gate.status === 409)) throw new WisaaError(gate.status, gate.code, gate.messageAr, gate.details);
      return jsonRes({
        manifest: pkg.manifest, questionMap: pkg.questionMap, exportableDirect: pkg.exportableDirect, convertedWithReview: pkg.convertedWithReview,
        excludedWithNotice: pkg.excludedWithNotice, disclaimerAr: pkg.disclaimerAr, docxFilename: pkg.docxFilename,
        questionsVersion: pkg.questionsVersion, approvalHash: pkg.approvalHash, approvalToken: pkg.approvalHash,
        approvalRequired: gate.needsChoice, approvalSatisfied: gate.choiceSatisfied, allowedChoices: pkg.manifest.allowedChoices, includeKey: pkg.manifest.includeKey,
        ...(!isExplicitPreview && (!gate.needsChoice || gate.choiceSatisfied) ? {docxBase64: bytesToBase64(pkg.docxBytes)} : {}),
      });
    }
    if (path === '/api/wisaa/forms/templates' && method === 'GET') return jsonRes({templates: await listFormsTemplates(RDB(), await auth(0), Object.fromEntries(url.searchParams))});
    if (path === '/api/wisaa/forms/templates' && method === 'POST') return jsonRes({template: await saveFormsTemplate(RDB(), await auth(1), await readJson(request, 128 * 1024), NOW())}, 201);
    m = /^\/api\/wisaa\/forms\/templates\/([A-Za-z0-9_]+)\/review$/.exec(path);
    if (m && method === 'POST') return jsonRes({template: await moderateFormsTemplate(RDB(), await auth(1), m[1], await readJson(request, 4096), NOW())});
    if (path === '/api/wisaa/forms/drift-check' && method === 'POST') {
      const b = await readJson(request, 128 * 1024);
      return jsonRes(detectFormsMapDrift(b.questionMap || [], b.headers || [], {expectedVersion: b.expectedVersion, importedVersion: b.importedVersion, importedQuestionIds: b.importedQuestionIds, importedOptions: b.importedOptions}));
    }

    if (path === '/api/wisaa/language/round' && method === 'GET') return jsonRes(langWriting.getCurriculumRound(url.searchParams.get('bookId') || 'we-can', url.searchParams.get('unitId') || undefined, url.searchParams.get('activity') || 'word_to_arabic'));
    if (path === '/api/wisaa/language/progress') {
      const now = NOW();
      if (method === 'GET') {
        if (!request.headers.get('Cookie') || !env?.DB) return jsonRes(langWriting.emptyLanguageProgress(), 200, {'Cache-Control': 'no-store'});
        let lrn = null;
        try { lrn = await learning.learner(env.DB, request, now); } catch (e) { if (e?.status !== 401) throw e; }
        return jsonRes(lrn ? await langWriting.getLanguageProgress(env.DB, lrn.id) : langWriting.emptyLanguageProgress(), 200, lrn ? {} : {'Cache-Control': 'no-store'});
      }
      if (method === 'POST') {
        sameOriginCookieWrite(request);
        const db = RDB(), lrn = await learning.learner(db, request, now, {create: true});
        return jsonRes(await langWriting.recordLanguageProgress(db, lrn.id, await readJson(request, 65536), now), 200, lrn.setCookie ? {'Set-Cookie': lrn.setCookie} : {});
      }
    }
    if (path === '/api/wisaa/writing/evaluate' && method === 'POST') return jsonRes({feedback: langWriting.evaluateWritingRubric(await readJson(request, 65536))});
    const resolveWritingLearner = async (db, now, {create = false} = {}) => {
      try { return await learning.learner(db, request, now, {create: false}); } catch {
        try {
          const a = await auth(0), claimed = await db.prepare('SELECT id FROM wisaa_learners WHERE claimed_by=? ORDER BY created_at DESC LIMIT 1').bind(a.teacherId).first();
          if (claimed?.id) return {id: claimed.id, claimedBy: a.teacherId, setCookie: null};
        } catch {}
        return learning.learner(db, request, now, {create});
      }
    };
    if (path === '/api/wisaa/writing/drafts') {
      const db = RDB(), now = NOW();
      if (method === 'GET') return jsonRes(await langWriting.listWritingDrafts(db, (await resolveWritingLearner(db, now)).id));
      if (method === 'POST') {
        sameOriginCookieWrite(request);
        const lrn = await resolveWritingLearner(db, now, {create: true});
        return jsonRes({draft: await langWriting.createWritingDraft(db, lrn.id, await readJson(request, 65536), now)}, 201, lrn.setCookie ? {'Set-Cookie': lrn.setCookie} : {});
      }
    }
    m = /^\/api\/wisaa\/writing\/drafts\/([A-Za-z0-9_]+)$/.exec(path);
    if (m && method === 'PATCH') {
      sameOriginCookieWrite(request);
      const db = RDB(), now = NOW();
      return jsonRes({draft: await langWriting.updateWritingDraft(db, (await resolveWritingLearner(db, now)).id, m[1], await readJson(request, 65536), now)});
    }
    if (path === '/api/wisaa/differentiate' && method === 'POST') return jsonRes(langWriting.buildDifferentiatedVersions(await readJson(request, 65536)));

    if (path === '/api/wisaa/offline/sync' && method === 'GET') return jsonRes({synced: await offlineSync.listOfflineSyncLog(RDB(), await auth(0))});
    if (path === '/api/wisaa/offline/sync' && method === 'POST') return jsonRes(await offlineSync.syncOfflineBatch(RDB(), await auth(1), await readJson(request, 256 * 1024), NOW(), {createTeacherRecordFn: teacherTools.createTeacherRecord, createWritingDraftFn: langWriting.createWritingDraft}));

    if (path.startsWith('/api/wisaa/learn/')) {
      const db = RDB(), now = NOW();
      if (method === 'POST') sameOriginCookieWrite(request);
      if (path === '/api/wisaa/learn/start' && method === 'POST') {
        await readJson(request, 4096);
        const lrn = await learning.learner(db, request, now, {create: true});
        return jsonRes({learnerId: lrn.id, claimed: Boolean(lrn.claimedBy), items: learning.learnItems().map(learning.publicItem)}, 200, lrn.setCookie ? {'Set-Cookie': lrn.setCookie} : {});
      }
      const lrn = await learning.learner(db, request, now);
      if (path === '/api/wisaa/learn/queue' && method === 'GET') return jsonRes(await learning.learningQueue(db, lrn, now));
      if (path === '/api/wisaa/learn/attempt' && method === 'POST') return jsonRes(await learning.recordAttempt(db, lrn, await readJson(request, 65536), now, learning.reviewIntervals(env)));
      if (path === '/api/wisaa/learn/hint' && method === 'POST') return jsonRes(await learning.hint(db, lrn, await readJson(request, 4096), now));
      if (path === '/api/wisaa/learn/note' && method === 'POST') return jsonRes(await learning.saveNote(db, lrn, await readJson(request, 4096), now));
      if (path === '/api/wisaa/learn/restricted/start' && method === 'POST') return jsonRes(await learning.startRestricted(db, lrn, await readJson(request, 8192), now));
      const rs = /^\/api\/wisaa\/learn\/restricted\/([A-Za-z0-9_-]{4,60})\/submit$/.exec(path);
      if (rs && method === 'POST') { await readJson(request, 4096); return jsonRes(await learning.submitRestricted(db, lrn, rs[1], now)); }
      if (path === '/api/wisaa/learn/claim' && method === 'POST') return jsonRes(await learning.claimLearner(db, lrn, await auth(1)));
    }
    return jsonRes({error: 'wisaa_route_not_found'}, 404);
  } catch (error) {
    return errorRes(error);
  }
}

function renderPrintView(model) {
  const sections = (model.sections || []).map(s => `<section><h2>${escHtml(s.heading)}</h2>${String(s.body || '').split(/\r?\n/).filter(l => l.trim().length > 0).map(l => `<p>${renderMathHtml(l)}</p>`).join('')}${s.sourceRef ? `<p class="src">المصدر: <bdi dir="ltr">${escHtml(s.sourceRef)}</bdi></p>` : ''}</section>`).join('');
  const tables = (model.tables || []).map(t => `<section><h2>${escHtml(t.caption)}</h2><table><thead><tr>${(t.headers || []).map(h => `<th>${escHtml(h)}</th>`).join('')}</tr></thead><tbody>${(t.rows || []).map(r => `<tr>${(r || []).map(c => `<td>${renderMathHtml(String(c ?? ''))}</td>`).join('')}</tr>`).join('')}</tbody></table></section>`).join('');
  const isSchool = Boolean(model.documentIdentity && !String(model.documentIdentity).includes('منصة وِساع'));
  const docHeader = renderDocumentIdentityHeader({
    identityType: isSchool ? 'school' : 'platform',
    schoolName: isSchool ? model.documentIdentity : '',
    reportTitle: model.title,
    templateOrigin: model.templateOrigin || 'مصمم للمنصة',
    contentStatus: model.contentStatus || 'مسودة',
    approvalStatus: model.approvalStatus || 'لم يقدم',
    docVersion: model.docVersion || '',
    issuedAt: model.issuedAt || '',
    monochromePrint: true,
  });
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escHtml(model.title)}</title><link rel="stylesheet" href="/wisaa/wisaa-ui.css?v=20261221b"><script src="/wisaa/catalog-sheet.js?v=20261221b" defer></script></head>
<body class="wisaa-print-doc" data-auto-print="0"><div class="wisaa-print-bar" role="region" aria-label="أدوات الطباعة"><button type="button" id="sh-print" class="wisaa-btn wisaa-btn-primary">اطبع / احفظ PDF</button><a href="/wisaa/reports" class="wisaa-btn wisaa-btn-ghost">العودة للتقارير</a></div>${docHeader}${model.subtitle ? `<p class="wisaa-muted">${renderMathHtml(model.subtitle)}</p>` : ''}${sections}${tables}</body></html>`;
}
