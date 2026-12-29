import {googleRoute, formsCapabilityReport} from './google-executable.mjs';
import {relay as formsRelay28} from './forms-relay28.mjs';
// Wisa'a (وِساع) router: /wisaa/* pages and /api/wisaa/* endpoints.
// Authority comes ONLY from the kernel teacher session + D1 memberships (wisaa-http.resolveActor),
// the learner cookie (guest learning), or the live-participant cookie. D1 is the sole store.
import {WISAA_MARK_SVG, WISAA_LOGO_MONO_PRINT_SVG, renderDocumentIdentityHeader} from './brand-assets.mjs';
import {analyzeCohortScores, analyzePrePostMatched, analyzeItemsAndSkills, parseNoorTable, normalizeArabicName, normalizeArabicDigits} from './analytics-engine.mjs';
import {buildArabicDocx, buildExamSheetDocx, buildExamKeyDocx, normalizeSaudiPrintOpts, fetchLocalSvgAssets} from './docx-export.mjs';
import {fetchExamPrintAssets, fetchReportPrintAssets, examPrintFontStatus} from './exam-print-assets.mjs';
import {isEnglishModel, renderMathHtml} from './doc-math-qr.mjs';
import {MODELS as CATALOG_MODELS, STAGES as CATALOG_STAGES, GRADES as CATALOG_GRADES, modelById, fullItem, compareFixedPair, ensureCatalogModel, preloadCatalogScope} from './catalog-lib.mjs';
import {
  WISAA_TRACKS, QUESTION_TYPES, WISAA_EXAM_FAMILIES, WISAA_AUTHOR_SOURCES, WISAA_SECONDARY_TRACKS,
  buildExternalAiPrompt, parseExternalAiResponse, buildMultiFormAssessment, validateQuestionRecord,
} from './content-engine.mjs';
import {applyRubricGrade, processOmrStrip} from './grading-engine.mjs';
import {decodePng, readOmrSheet, toStripInput} from './omr-image.mjs';
import * as omrSheet from './omr-sheet.mjs';
import {renderOmrSheetSvg, renderOmrPrintHtml, toArabicDigits} from './omr-sheet.mjs';
import {validateCertificateBatch, renderCertificatesHtml, buildCertificatesDocx, buildCertificateBundle, regenerateCertificates} from './certificates.mjs';
import {buildZip} from './zip.mjs';
import {
  SECURITY_HEADERS, WisaaError, jsonRes, errorRes, readJson, base64ToBytes, sha256Hex, requireDb, nowMs, resolveActor, escHtml,
} from './wisaa-http.mjs';
import * as reports from './wisaa-reports.mjs';
import {
  runWorkflow, cancelWorkflow, getEntity, listEntities, generateWisaaQuestions,
  consumeContentGenerateQuota, refundContentGenerateQuota,
  previewAuthorizedReference, normalizeGenerationSpec,
  validateSpecBeforeProvider, evaluateAssessmentReadiness, collectAssessmentQuestions, approveQuestionDraft,
  explainQuestionOnDemand, extractExamFromImageVision, SUPPORTED_TYPES_BY_CHANNEL,
} from './wisaa-workflow.mjs';
import {applyNaturalLanguageEdit, compareExamVariants, startIndependentForms} from './authored-equivalence.mjs';
import {createLive, listTeacherLiveSessions, teacherView, controlLive, joinLive, studentState, answerLive, displayView} from './wisaa-live.mjs';
import * as learning from './wisaa-learning.mjs';
import * as wisaaImports from './wisaa-imports.mjs';
import {requireNoorReady, previewWorkbook, analyzeNoorWorkbook, analyzeFormsWorkbook, rosterDiff, persistImport, previousImport, guessColumns} from './wisaa-imports.mjs';
import {readXlsx} from './xlsx-reader.mjs';
import {parseMadrasatiSchedule} from './teacher-tools.mjs';
import * as library from './wisaa-library.mjs';
import * as collectionBundles from './collection-bundle.mjs';
import {renderCollectionBundlePage} from './collection-bundle-page.mjs';
import {renderArchive} from './archive-page.mjs';
import {ASSET_VER} from './wisaa-shell.mjs';
import * as sourceRegistry from './wisaa-source-registry.mjs';
import {resolveRegisteredGenerationInput, getRegisteredSourceContext} from './source-generation.mjs';
import {hasExamSourceEvidence, hasRegisteredExamSource, verifyExamSourceQuestions} from './exam-source-boundary.mjs';
import {renderSourceCenterPage} from './source-center.mjs';
import * as teacherTools from './wisaa-teacher-tools-service.mjs';
import {resolveEntitlements} from './wisaa-entitlements.mjs';
import * as assessments from './wisaa-assessments.mjs';
import * as opGuard from './wisaa-operation-guard.mjs';
import {runContentGenerationOperation, inspectContentGenerationOperation, maintainContentGenerationOperations, reconcileContentGenerationOperation} from './wisaa-operation-guard.mjs';
import {
  buildFormsInterchangePackage, validateFormsExportApproval, buildSupplementaryPaperDocx, readFormsExportRequest,
  listFormsTemplates, saveFormsTemplate, moderateFormsTemplate, detectFormsMapDrift,
} from './wisaa-forms-bridge.mjs';
import * as langWriting from './wisaa-lang-writing.mjs';
import * as offlineSync from './wisaa-offline-sync.mjs';
import * as classroomCards from './classroom-cards.mjs';
import * as family from './wisaa-family.mjs';
import * as schoolLifecycle from './wisaa-school-lifecycle.mjs';
import {handleAuthApi, handleDelegationApi, assertNotBlocked} from './wisaa-auth.mjs';
import {handleAdminApi, handleGrowthApi, isPlatformOwner, isOwnerConfigured, requirePlatformOwner} from './wisaa-admin-api.mjs';
import {
  renderWisaaStudioPage, renderWisaaExamPage, renderWisaaGradingPage, renderWisaaAnalyticsPage, renderWisaaReportsPage,
  renderWisaaTeacherToolsPage, renderWisaaLearnPage, renderWisaaFamilyPage, renderWisaaLiveHostPage,
  renderWisaaLiveJoinPage, renderWisaaLiveDisplayPage, renderWisaaSchoolPage, renderWisaaAdminPage,
} from './wisaa-pages.mjs';
import {routeWisaaApp} from './wisaa-app-router.mjs';
import {invalidateCommunityCache} from './catalog-api.mjs';
import {renderNotFoundPage} from './site-pages.mjs';
import {unifiedSearchHub, parseTeacherIntent, primeTeacherSearch} from './wisaa-search-engine.mjs';

const WISAA_HTML_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self'; media-src 'self' blob:; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
const FILE_JSON_LIMIT = 8 * 1024 * 1024;   // base64 JSON envelope for ~6 MB files
const FILE_BYTES_LIMIT = 6 * 1024 * 1024;
const CERT_JSON_LIMIT = 1024 * 1024;

async function importedInterventionSnapshot(db, actor, sourceType, sourceRef, now) {
  try {
    return {interventionPayload: await assessments.getInterventionSourceSnapshot(db, actor, {sourceType, sourceRef}, now)};
  } catch (error) {
    if (!(error instanceof WisaaError) || error.status >= 500) throw error;
    return {interventionPayload: null, interventionIssue: {code: error.code, messageAr: error.messageAr || error.message}};
  }
}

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
    'Content-Security-Policy': path==='/wisaa/create' ? WISAA_HTML_CSP.replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:8765") : WISAA_HTML_CSP,
    'Cache-Control': 'no-store',
  };
  if (isPrivateWisaaHtml(path, status)) headers['X-Robots-Tag'] = 'noindex, nofollow';
  const body = url && html ? decorateHtmlSeo(html, url) : html;
  return new Response(body, {status, headers});
}
function binaryRes(bytes, type, filename) {
  return new Response(bytes, {headers: {...SECURITY_HEADERS, 'X-Robots-Tag': 'noindex, nofollow', 'Content-Type': type, 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'no-store'}});
}
function bundleResponse(response) {
  const headers=new Headers(response.headers);
  headers.set('Cache-Control','private, no-store');
  headers.set('Referrer-Policy','no-referrer');
  headers.set('X-Robots-Tag','noindex, nofollow, noarchive');
  return new Response(response.body,{status:response.status,headers});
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
const KEY_STRIP = 'answerKey,correctIndex,correctIndices,correctOptionId,correctOptionIds,correctOptionText,correctSlotLetter,acceptedAnswers,explanation,modelAnswer,e,c,key,sourceExcerpt,sourceLocator,sourceEvidence,sourceReference,sourceText,sourceGrounding,teacherReview,answerKeyReview,mathVerification'.split(',');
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
// No-key authoring results must also hide teacher quotations, draft copies
// and the statistical answer vector, including operation replays.
function stripGenerationKeys(result) {
  if (!result || typeof result!=='object') return result;
  delete result.answerKeyReview;
  if(result.quality) delete result.quality.answerKeyReview;
  result.questions=stripListKeys(result.questions);
  if(result.spec){
    result.spec=stripQKeys(result.spec);
    delete result.spec.instructions;
    delete result.spec.passages;
    result.spec.pinnedQuestions=stripListKeys(result.spec.pinnedQuestions);
  }
  if(result.draft){
    delete result.draft.answerKeyReview;
    for(const key of ['accepted','quarantined','rejected']) result.draft[key]=stripListKeys(result.draft[key]);
  }
  result.includeKey=false;
  result.teacherKeyAttached=false;
  result.studentKeyVisible=false;
  return result;
}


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

function evalReadiness(qs, s1 = {}, s2 = {}) {
  const role = s1.role || (s1.mode === 'student' || s2.studentOnly === true ? 'student' : '');
  return evaluateAssessmentReadiness(qs, {
    subject: s1.subject || s2.subject || '', subjectId: s1.subjectId || s2.subjectId || '',
    grade: s1.grade || s2.grade || '', gradeId: s1.gradeId || s2.gradeId || '',
    sourceText: s1.sourceText || s2.sourceText || '', passages: s1.passages || s2.passages || [],
    language: s1.language || s2.language || '',
    role,
    studentOnly: s2.studentOnly === true,
  });
}
function assertReady(qs, s1, s2, msg) {
  if (!qs.length) return null;
  const vr = evalReadiness(qs, s1, s2);
  if (vr.practiceOnly) throw new WisaaError(422,'practice_only','هذه أسئلة تدريبية قيد التحقق. استخدم المعاينة حتى اكتمال المراجعة.',{exportReady:false,practiceOnly:true});
  if (vr.hasCriticalErrors) throw new WisaaError(422, 'critical_question_errors', msg, {exportReady: false, criticalErrors: vr.criticalErrors});
  return vr;
}

async function teacher(request, env, ctx, previous, write) {
  return resolveActor(request, env, ctx, previous, {write});
}

const OFFLOADED_WISAA_ASSETS = Object.fromEntries(
  'wisaa-shell,wordlab-client,create-wizard,catalog-play,wisaa-client,catalog-app,initiatives-client,review-client,create-paper,builder-client,blueprint-client,site-client,create-print,catalog-sheet,wisaa-admin,wisaa-import-ui,wisaa-forms-ui,wisaa-draft-sync-ui'
    .split(',').map(f => [`/wisaa/${f}.js`, `${f}.js`])
    .concat([['/wisaa/question-plan.mjs', 'question-plan.mjs'], ['/wisaa/reference-import.mjs', 'reference-import.mjs'], ['/wisaa/reference-ocr.mjs', 'reference-ocr.mjs'], ['/wisaa/reference-media.mjs', 'reference-media.mjs'], ['/wisaa/google-draft.mjs','google-draft.mjs'], ['/wisaa/zip.mjs', 'zip.mjs']])
    .concat(
      'wisaa-ui,catalog,create-wizard,wordlab,site-pages,wisaa-app,review,initiatives,create-print,catalog-sheet,blueprint,site-landing,wisaa-admin'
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
  const reqUrl = new URL(request.url);
  const defaultCc = reqUrl.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
  const outHeaders = {
    ...SECURITY_HEADERS,
    'Content-Type': contentType,
    'Cache-Control': defaultCc,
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
  const auth = async w => { const a = await teacher(request, env, ctx, previous, Boolean(w)); if (env?.DB) await assertNotBlocked(env.DB, a.teacherId); return a; };
  const RDB = () => requireDb(env);
  const NOW = () => nowMs(request, env);
  const verifyExamSources = async (questions, options = {}) => {
    if (!hasExamSourceEvidence(questions)) return questions;
    const actor = hasRegisteredExamSource(questions) ? await auth(0) : null;
    return verifyExamSourceQuestions(env.DB, actor, questions, {...options, now:NOW()});
  };
  try {
    if (path === '/wisaa/brand-mark.svg') return new Response(WISAA_MARK_SVG, {headers: {...SECURITY_HEADERS, 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600'}});
    if (path === '/wisaa/sitemap.xml' && (method === 'GET' || method === 'HEAD')) {
      return new Response(method === 'HEAD' ? null : buildWisaaSitemapXml(url.origin), {
        headers: {...SECURITY_HEADERS, 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600'},
      });
    }
    if (env?.ASSETS && path === '/wisaa/wisaa-client.js' && url.searchParams.get('surface')==='author') return await serveWisaaVisualAsset(request, env, 'wisaa-author.js');
    if (env?.ASSETS && path === '/wisaa/wisaa-client.js' && url.searchParams.get('surface')==='hub') return await serveWisaaVisualAsset(request, env, 'wisaa-hub.js');
    if (env?.ASSETS && Object.hasOwn(OFFLOADED_WISAA_ASSETS, path)) return await serveWisaaVisualAsset(request, env, OFFLOADED_WISAA_ASSETS[path]);
    if (path === '/wisaa/sw.js') return await serveWisaaVisualAsset(request, env, 'wisaa-sw.js', {'Service-Worker-Allowed': '/wisaa/', 'Cache-Control': 'no-cache'});

    const boundHtmlRes = (html, status = 200) => htmlRes(html, status, {url, path});
    if(path==='/wisaa/archive' && (method==='GET'||method==='HEAD')) {
      const lessonDecisions = method === 'HEAD' || !env?.DB ? [] : await learning.loadVerifiedLessonDecisions(env.DB);
      return bundleResponse(boundHtmlRes(method==='HEAD'?'':renderArchive(ASSET_VER, lessonDecisions)));
    }
    if(path==='/wisaa/sources' && (method==='GET'||method==='HEAD')) return bundleResponse(boundHtmlRes(method==='HEAD'?'':renderSourceCenterPage()));
    if((method==='GET'||method==='HEAD') && path.startsWith('/wisaa/collections/')) {
      const html=renderCollectionBundlePage(path,ASSET_VER);
      if(html) return bundleResponse(boundHtmlRes(method==='HEAD'?'':html));
    }
    const featureRes = await routeWisaaApp(request, env, ctx, {
      SECURITY_HEADERS, WisaaError, jsonRes, errorRes, readJson, requireDb, nowMs, htmlRes: boundHtmlRes, binaryRes, buildArabicDocx, DOCX, ASSET_VER,
      teacher: auth, verifyExamSources,
      optionalTeacher: async () => { try { return await auth(0); } catch { return null; } },
      assessments: {createSavedAssessment: assessments.createSavedAssessment},
    });
    if (featureRes) return featureRes;

    if (method === 'GET' || method === 'HEAD') {
      if (path === '/wisaa/admin') {
        let a = null;
        try { a = await auth(0); } catch {}
        const configured = isOwnerConfigured(env);
        const ok = configured && isPlatformOwner(a, env);
        return boundHtmlRes(method === 'HEAD' ? '' : renderWisaaAdminPage({authorized: ok, signedIn: Boolean(a), ownerConfigured: configured, actorName: a?.name || ''}), ok ? 200 : (a ? 403 : 401));
      }
      const pages = {
        studio: renderWisaaStudioPage, exam: renderWisaaExamPage, family: renderWisaaFamilyPage,
        grading: renderWisaaGradingPage, analytics: renderWisaaAnalyticsPage, reports: renderWisaaReportsPage,
        'teacher-tools': renderWisaaTeacherToolsPage, learn: renderWisaaLearnPage,
        'live/host': renderWisaaLiveHostPage, 'live/join': renderWisaaLiveJoinPage, 'live/display': renderWisaaLiveDisplayPage,
        school: renderWisaaSchoolPage,
      };
      const pageFn = path.startsWith('/wisaa/') ? pages[path.slice(7)] : null;
      if (pageFn) return boundHtmlRes(pageFn());
      if (!path.startsWith('/api/wisaa')) return boundHtmlRes(method === 'HEAD' ? '' : renderNotFoundPage(path), 404);
    }
    if (!path.startsWith('/api/wisaa')) return jsonRes({error: 'not_found'}, 404);
    const authRes = await handleAuthApi(request, env, ctx, {auth, db: env?.DB || null, now: NOW(), sameOriginCookieWrite});
    if (authRes) return authRes;
    const adminRes = await handleAdminApi(request, env, ctx, {auth, db: env?.DB || null, now: NOW(), invalidateCommunity: () => env?.DB && invalidateCommunityCache(env.DB)});
    if (adminRes) return adminRes;
    if (path === '/api/wisaa/growth/milestone' && method === 'POST') {
      sameOriginCookieWrite(request);
      return await handleGrowthApi(request, RDB(), NOW());
    }
    if (path === '/api/wisaa/growth/summary' && method === 'GET') {
      const a = await auth(0);
      requirePlatformOwner(a, env);
      return await handleGrowthApi(request, RDB(), NOW());
    }

    // ---------- Public, stateless computation (no stored data is read or written) ----------
    if (path === '/api/wisaa/tracks' && method === 'GET') return jsonRes({tracks: WISAA_TRACKS, questionTypes: QUESTION_TYPES, supportedTypesByChannel: SUPPORTED_TYPES_BY_CHANNEL});
    if (path === '/api/wisaa/content/print-fonts' && method === 'GET') return jsonRes(await examPrintFontStatus(request, env));
    if (path === '/api/wisaa/coverage' && method === 'GET') {
      const pairId=url.searchParams.get('pairId');
      const policyAr='وجود النموذجين لا يثبت تكافؤهما. يلزم تحكيمهما، ونبيّن كل فرق لعدم اعتماد هامش تسامح.';
      if(pairId!==null){
        const pair=CATALOG_MODELS.filter(m=>pairId && m.verifiedVariantPairId===pairId);
        if(!pair.length)return jsonRes({error:'pair_not_found'},404);
        await ensureCatalogModel(env,pair[0].id);
        return jsonRes({pairId,policyAr,...compareFixedPair(pair)});
      }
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
            reviewHref:'/api/wisaa/coverage?pairId='+encodeURIComponent(m.verifiedVariantPairId),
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
        verifiedPairScope:'availability_only',policyAr,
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
        const phrase = url.searchParams.get('q') || url.searchParams.get('query') || '';
        await primeTeacherSearch(env,phrase,{edition:normEd(url.searchParams.get('edition'))});
        const res = parseArabicSearchQuery(phrase,{edition:normEd(url.searchParams.get('edition'))});
        const ed = normEd(url.searchParams.get('edition')), ik = parseOptBool(url.searchParams.get('includeKey'));
        return jsonRes(ed || ik !== undefined ? {...res, effectiveOverrides: {...(ed ? {edition: ed} : {}), ...(ik !== undefined ? {includeKey: ik} : {})}} : res);
      }
      const b = await readJson(request, 8192), phrase=String(b.query ?? b.prompt ?? '');
      await primeTeacherSearch(env,phrase,{edition:normEd(b.edition)});
      const base = parseArabicSearchQuery(phrase,{edition:normEd(b.edition)});
      if (!(b.savedPreferences || b.preferences || b.restored || b.edition || b.includeKey !== undefined)) return jsonRes(base);
      const r = resolveReqPrefs(b);
      return jsonRes({...base, resolvedIntent: r.parsed, effectiveEdition: r.edition, effectiveIncludeKey: r.includeKey, ...(r.conflict ? {conflict: r.conflict, needsClarification: true} : {})});
    }
    if (path === '/api/wisaa/analyze/cohort' && method === 'POST') { const b = await readJson(request); return jsonRes(analyzeCohortScores(b.records || [], b.policy || {})); }
    if (path === '/api/wisaa/analyze/prepost' && method === 'POST') { const b = await readJson(request); return jsonRes(analyzePrePostMatched(b.preRecords || [], b.postRecords || [], b.options || {})); }
    if (path === '/api/wisaa/analyze/items' && method === 'POST') { const b = await readJson(request); return jsonRes(analyzeItemsAndSkills(b.items || [], b.responses || [], b.options || {})); }
    if (path === '/api/wisaa/analyze/noor-text' && method === 'POST') {
      const b = await readJson(request), result = parseNoorTable(b.rawText || '', b);
      if (b.persist !== true) return jsonRes({...result, persisted: null, interventionPayload: null});
      const actor = await auth(1), db = RDB();
      requireNoorReady(result);
      const noorThresh = (b.passThreshold != null || b.passThresholdPct != null || b.supportCutoffPct != null || b.excellenceCutoffPct != null) ? {passThreshold: result.thresholds.passThreshold, passThresholdPct: result.thresholds.passThresholdPct, supportCutoffPct: result.thresholds.supportCutoffPct, excellenceCutoffPct: result.thresholds.excellenceCutoffPct} : {};
      const saved = await persistImport(db, actor, 'noor', await sha256Hex('noor-text:' + String(b.rawText || '')), {inputType: 'text', mappingBySheet:b.mappingBySheet || {}, maxScore: result.confirmedMaxScore, ...noorThresh}, {students: result.students, combined: result.analysis}, NOW());
      return jsonRes({...result, persisted: saved, ...await importedInterventionSnapshot(db, actor, 'noor_import', saved.importId, NOW())});
    }
    if (path === '/api/wisaa/content/prompt' && method === 'POST') return jsonRes({prompt: buildExternalAiPrompt(await readJson(request, 16384))});
    if (path === '/api/wisaa/content/operations/inspect' && method === 'POST') {
      sameOriginCookieWrite(request);
      const raw = await readJson(request, 128 * 1024);
      let actor = null;
      try { actor = await teacher(request, env, ctx, previous, false); } catch {}
      const input = await resolveRegisteredGenerationInput(env.DB,actor,resolveReqPrefs(raw.input || {}).effectiveBody,NOW());
      const ipHash = actor ? '' : await sha256Hex('wisaa-guest-gen|' + (request.headers.get('CF-Connecting-IP') || 'local').split(',')[0].trim());
      const scope = actor ? `${actor.scopeId}:teacher:${actor.teacherId}` : 'guest_ip:' + ipHash.slice(0, 24);
      const result = await inspectContentGenerationOperation(RDB(), scope, raw.operationId, actor ? {...input, teacherId:actor.teacherId, scopeId:actor.scopeId} : input, NOW());
      if (result.result && input.includeKey === false) stripGenerationKeys(result.result);
      return jsonRes(result);
    }
    if (path === '/api/wisaa/content/operations/maintain' && method === 'POST') {
      const actor = await auth(1);
      return jsonRes(await maintainContentGenerationOperations(RDB(), `${actor.scopeId}:teacher:${actor.teacherId}`, NOW()));
    }
    if (path === '/api/wisaa/content/operations/reconcile' && method === 'POST') {
      const actor = await auth(1), body = await readJson(request, 8192);
      return jsonRes(await reconcileContentGenerationOperation(RDB(), actor, body.operationId, body, NOW()));
    }
    if (path === '/api/wisaa/content/local-compose' && url.hostname==='127.0.0.1' && method === 'POST') {
      sameOriginCookieWrite(request);
      await teacher(request, env, ctx, previous, true);
      const input=await readJson(request,4096);
      if(input.capability===true)return jsonRes({ok:true,localWriter:!!env.WISAA_LOCAL_WRITER?.fetch});
      if(!env.WISAA_LOCAL_WRITER?.fetch)return jsonRes({ok:false,error:'local_writer_unavailable'},503);
      return env.WISAA_LOCAL_WRITER.fetch('https://writer.local/',{method:'POST',body:JSON.stringify({quote:input.quote,definition:input.definition,type:input.type})});
    }
    if (path === '/api/wisaa/content/generate' && method === 'POST') {
      sameOriginCookieWrite(request);
      const rawB = await readJson(request, 128 * 1024);
      const resolvedReq = resolveReqPrefs(rawB);
      if (resolvedReq.conflict) {
        return jsonRes({ok: true, questions: [], source: 'clarification', needsClarification: true, conflict: resolvedReq.conflict, clarificationQuestion: resolvedReq.conflict.questionAr || resolvedReq.conflict.messageAr, note: resolvedReq.conflict.messageAr, includeKey: resolvedReq.includeKey, edition: resolvedReq.edition, studentKeyVisible: false});
      }
      let b = resolvedReq.effectiveBody;
      let actor = null;
      try { actor = await teacher(request, env, ctx, previous, false); } catch { actor = null; }
      b=await resolveRegisteredGenerationInput(env.DB,actor,b,NOW());
      const generationOptions = {signal: request.signal, sourceContext: getRegisteredSourceContext(b)};
      const preSpec = normalizeGenerationSpec(b);
      const preCheck = validateSpecBeforeProvider(preSpec);
      if (!preCheck.ok) {
        const blocked=await generateWisaaQuestions(env, actor ? {...b, teacherId: actor.teacherId, scopeId: actor.scopeId} : b, generationOptions);
        return jsonRes(resolvedReq.includeKey ? blocked : stripGenerationKeys(blocked));
      }
      const mode = preSpec.sourceMode;
      let quotaScope = '';
      if (mode !== 'bank') {
        if (actor) quotaScope = actor.scopeId;
        else {
          const rawIp = (request.headers.get('CF-Connecting-IP') || 'local').split(',')[0].trim();
          const ipHash = await sha256Hex('wisaa-guest-gen|' + rawIp);
          quotaScope = 'guest_ip:' + ipHash.slice(0, 24);
        }
      }
      const generationBody = actor ? {...b, teacherId: actor.teacherId, scopeId: actor.scopeId} : b;
      // Explicit term-list extraction has no provider bindings, live quota or
      // bank access. The teacher's source stays in the Wisaa request.
      const result = b.definitionsOnly === true
        ? await generateWisaaQuestions({}, {...generationBody,mode:'auto',sourceMode:'auto',allowBankFallback:false}, generationOptions)
        : mode === 'bank'
        ? await generateWisaaQuestions(env, generationBody, generationOptions)
        : await runContentGenerationOperation(RDB(), actor ? `${actor.scopeId}:teacher:${actor.teacherId}` : quotaScope, preSpec.operationId, generationBody, async operationId => {
          const quotaNow = nowMs(request, env);
          let limit = 3;
          if (actor) {
            const ent = await resolveEntitlements(env.DB, actor, env, quotaNow);
            if (ent.tier === 'expired' || ent.aiDailyLimit <= 0) throw new WisaaError(403, 'plan_expired_generation_locked', 'انتهت صلاحية باقتك الحالية؛ جدّد اشتراكك لتفعيل التوليد بالذكاء الاصطناعي (التجميع من البنك يبقى متاحًا).');
            const rawCap = String(env?.WISAA_AI_DAILY_LIMIT ?? '').trim();
            const cap = rawCap !== '' ? Number(rawCap) : null;
            limit = Number.isFinite(cap) && cap >= 0 ? Math.min(ent.aiDailyLimit, Math.trunc(cap)) : ent.aiDailyLimit;
          }
          const quota = await consumeContentGenerateQuota(env.DB, quotaScope, limit, quotaNow, {isGuest: !actor, operationId});
          try {
            const currentInput = await resolveRegisteredGenerationInput(env.DB,actor,generationBody,NOW());
            const generated = await generateWisaaQuestions(env, {...currentInput, operationId}, {signal: request.signal, sourceContext: getRegisteredSourceContext(currentInput)});
            if (quota.charged && ['timeout', 'provider_error', 'quota_exhausted', 'aborted', 'error', 'unavailable'].includes(generated?.source)) await refundContentGenerateQuota(env.DB, quotaScope, quotaNow, {operationId});
            return generated;
          } catch (error) {
            if (quota.charged) await refundContentGenerateQuota(env.DB, quotaScope, quotaNow, {operationId});
            throw error;
          }
        }, nowMs(request, env));
      if (result && typeof result === 'object') {
        if (!resolvedReq.includeKey) stripGenerationKeys(result);
        result.includeKey = resolvedReq.includeKey; result.teacherKeyAttached = resolvedReq.includeKey; result.studentKeyVisible = false;
        if (resolvedReq.edition) result.edition = resolvedReq.edition;
      }
      return jsonRes(result);
    }
    if (path === '/api/wisaa/content/parse' && method === 'POST') {
      const parsed = parseExternalAiResponse((await readJson(request)).rawText || '');
      const readiness = evaluateAssessmentReadiness(parsed.items || []);
      const review = readiness.answerKeyReview;
      (parsed.items || []).forEach((q,i) => {
        const codes = [...(review?.statisticalCodes || []), ...(review?.visualFindings || []).filter(v => v.itemIndex === i+1).map(v => v.code), ...readiness.criticalErrors.filter(v => v.index === i+1 || v.itemIndex === i+1 || v.id === q.id).flatMap(v => v.codes || [])];
        if (codes.length) {q.reviewWarnings = [...new Set([...(q.reviewWarnings || []),...codes])];q.needsHumanReview = true;}
      });
      return jsonRes({...parsed,answerKeyReview:review,readiness});
    }
    if (path === '/api/wisaa/content/multi-form' && method === 'POST') {
      const b = await readJson(request);
      if (!Array.isArray(b.questionPool) || !b.questionPool.length) throw new WisaaError(422, 'question_pool_required', 'أضف أسئلة أولًا (من الاستيراد أو الإنشاء)؛ لا تُبنى نماذج من بنك فارغ.');
      return jsonRes(buildMultiFormAssessment(b.blueprint || {title: b.title, totalQuestions: b.questionPool.length}, b.questionPool.slice(0, 200), b.formCount || 4));
    }
    const stage3b = {
      '/api/wisaa/content/course-practice': async b => {
        await auth(0);
        const key=b?.course;
        if(!['s2-biology-2','s2-physics-2','s3-physics-1','s3-digital-2'].includes(key))return {ok:false,error:'unknown_practice'};
        const raw=await (await env.ASSETS.fetch(new Request(new URL('/__wisaa_private/bank/v8-1447h/practice22.json',url)))).text();
        if(await sha256Hex(raw)!=='dfdcc5926f07752ed4c36cde94c998473e2b570c6528dc6115a20aeab2952de0')return {ok:false,error:'invalid_practice'};
        return {ok:true,practiceOnly:true,forms:JSON.parse(raw)[key],exportReady:false};
      },
      '/api/wisaa/content/paired-forms': async b => {
        if (b?.availabilityOnly === true) {
          const {availabilityOnly,...scope}=b;
          const {ok,available,error,messageAr}=await startIndependentForms(env,scope);
          return {ok,available,error,messageAr};
        }
        await auth(0);
        return startIndependentForms(env,b);
      },
      '/api/wisaa/content/compare-variants': b => compareExamVariants(b.formA ?? b.a, b.formB ?? b.b, b),
      '/api/wisaa/content/nl-edit': async b => {
        const o = b.opts && typeof b.opts === 'object' ? {...b.opts} : {};
        delete o.sourceActor;
        delete o.sourceNow;
        delete o.env;
        delete o.runAiProvider;
        delete o.sourceContext;
        if (env?.ASSETS && !b.draft?.sourceText && !b.draft?.sourceReference && /بدل|استبدل|أصعب|اصعب|أسهل|اسهل|متوسط|وازن|نموذج/.test(String(b.command || ''))) {
          await preloadCatalogScope(env, {...b.draft, ...o, count: 30});
        }
        if (o.useAi) {
          const a = await teacher(request, env, ctx, previous, true);
          const now = nowMs(request, env);
          const operationInput = {kind: 'nl_edit', draft: b.draft, command: String(b.command || ''), options: {...o}, teacherId: a.teacherId, scopeId: a.scopeId};
          let providerOperation = null;
          o.env = env;
          o.sourceActor = {teacherId: a.teacherId, scopeId: a.scopeId};
          o.sourceNow = now;
          // Local validation, clarification and bank edits run before this hook.
          // Only an actual provider dispatch can reserve the AI allowance.
          o.runAiProvider = async dispatch => {
            providerOperation = await runContentGenerationOperation(RDB(), `${a.scopeId}:teacher:${a.teacherId}`, b.operationId || o.operationId, operationInput, async operationId => {
              const ent = await resolveEntitlements(env.DB, a, env, now);
              if (ent.tier === 'expired' || ent.aiDailyLimit <= 0) throw new WisaaError(403, 'plan_expired_generation_locked', 'جدّد اشتراكك لتفعيل التعديل بالذكاء الاصطناعي.');
              const rawCap = String(env?.WISAA_AI_DAILY_LIMIT ?? '').trim();
              const cap = rawCap !== '' ? Number(rawCap) : null;
              const limit = Number.isFinite(cap) && cap >= 0 ? Math.min(ent.aiDailyLimit, Math.trunc(cap)) : ent.aiDailyLimit;
              const quota = await consumeContentGenerateQuota(env.DB, a.scopeId, limit, now, {isGuest: false, operationId});
              try {
                const attempt = await dispatch();
                const accepted = Array.isArray(attempt?.accepted) && attempt.accepted.length > 0;
                if (quota.charged && !accepted) await refundContentGenerateQuota(env.DB, a.scopeId, now, {operationId});
                return {ok: accepted, generationAttempt: attempt, ...(!accepted ? {error: 'no_valid_replacement', note: 'لم ينتج التعديل بديلًا صالحًا؛ حُفظ السؤال الأصلي ولم تُحتسب محاولة غير ناجحة.'} : {})};
              } catch (error) {
                if (quota.charged) await refundContentGenerateQuota(env.DB, a.scopeId, now, {operationId});
                throw error;
              }
            }, now);
            return providerOperation.generationAttempt;
          };
          const edited = await applyNaturalLanguageEdit(b.draft, b.command, o, env);
          return providerOperation ? {...edited, operationId: providerOperation.operationId, operation: providerOperation.operation} : edited;
        } else {
          o.useAi = false;
        }
        // Supplemental bank keys belong to the authenticated teacher.
        const canUsePairs = b.draft?.gradeId && /ب مختلف/.test(String(b.command || '')) && await auth(0).catch(() => null);
        return applyNaturalLanguageEdit(b.draft, b.command, o, canUsePairs ? env : undefined);
      },
      '/api/wisaa/references/preview': b => previewAuthorizedReference(b),
      '/api/wisaa/content/validate': b => {
        const qs=b.questions || b.items || [];
        if(!Array.isArray(qs) || qs.length>200)throw new WisaaError(422,'invalid_question_count','حد الفحص ٢٠٠ سؤال في كل نموذج.');
        const role = (b.role === 'student' || b.mode === 'student' || b.studentOnly === true) ? 'student' : (b.role || '');
        return evaluateAssessmentReadiness(qs, {...b, role});
      },
      '/api/wisaa/content/source-check': async b => {
        const questions = await verifyExamSources(b.questions || [], {acknowledge:b.teacherApproved === true});
        return {ok:true, sourceChecked:true, questionCount:questions.length, officialCurriculumVerified:false};
      },
      '/api/wisaa/content/approve-draft': async b => {
        const questions = await verifyExamSources(b.questions || b.draft?.accepted || [], {acknowledge:true});
        return approveQuestionDraft({...b, questions}, {role:'teacher'});
      },
      '/api/wisaa/content/explain': b => explainQuestionOnDemand(b.question || b),
    }[path];
    if (stage3b && method === 'POST') {
      sameOriginCookieWrite(request);
      const limit = ['/api/wisaa/content/validate','/api/wisaa/content/source-check','/api/wisaa/content/approve-draft'].includes(path) ? 4 * 1024 * 1024 : 512 * 1024;
      const out = await stage3b(await readJson(request, limit));
      return jsonRes(out, out && out.ok === false && !out.needsClarification ? 422 : 200);
    }
    if (path === '/api/wisaa/grading/rubric' && method === 'POST') { const b = await readJson(request, 65536); return jsonRes(applyRubricGrade(b.submission, b.rubricScores, 'teacher', b.reason)); }
    if ((path === '/api/wisaa/omr/sheet.svg' || path === '/api/wisaa/omr/print') && method === 'GET') {
      const rawQ = url.searchParams.get('questions'), rawOpt = url.searchParams.get('options') ?? url.searchParams.get('optionCount');
      const vOpts = {questionCount: rawQ !== null ? Number(rawQ) : 20, ...(rawOpt !== null ? {optionCount: Number(rawOpt)} : {})};
      if (typeof omrSheet.validateOmrSheetRequest === 'function') omrSheet.validateOmrSheetRequest(vOpts);
      else if ((rawQ !== null && (!Number.isFinite(vOpts.questionCount) || vOpts.questionCount < 1 || vOpts.questionCount > 60)) || (rawOpt !== null && (!Number.isFinite(vOpts.optionCount) || vOpts.optionCount < 2 || vOpts.optionCount > 4)))
        throw new WisaaError(422, rawOpt !== null && (vOpts.optionCount < 2 || vOpts.optionCount > 4) ? 'omr_option_count_unsupported' : 'omr_question_count_out_of_range', 'عدد أسئلة أو خيارات ورقة OMR خارج النطاق المدعوم (١–٦٠ سؤالًا و٢–٤ خيارات).');
      const questionCount = rawQ !== null ? Math.trunc(vOpts.questionCount) : 20;
      const writtenCount = Math.min(5, Math.max(0, Number(url.searchParams.get('written')) || 0));
      const clipQ = (k, d, n) => String(url.searchParams.get(k) || d).trim().slice(0, n);
      const omrOpts = {
        title: clipQ('title', 'ورقة إجابة', 120),
        formCode: clipQ('form', 'أ', 8),
        formId: clipQ('formId', '', 40),
        questionCount,
        ...(rawOpt !== null ? {optionCount: Math.trunc(vOpts.optionCount)} : {}),
        writtenItems: Array.from({length: writtenCount}, (_, i) => ({id: 'w' + (i + 1), label: 'سؤال مقالي ' + toArabicDigits(i + 1), maxPoints: Math.max(1,Math.min(10,Math.trunc(Number(url.searchParams.get('writtenMax'))||10)))})),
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
    if (path === '/api/wisaa/import/url' && method === 'POST') {
      sameOriginCookieWrite(request);
      if (typeof wisaaImports.importFromAuthorizedUrl !== 'function') throw new WisaaError(503, 'url_import_unavailable', 'خدمة استيراد الروابط قيد التجهيز.');
      return jsonRes(await wisaaImports.importFromAuthorizedUrl(await readJson(request, 8192), {now: NOW()}));
    }
    if (path === '/api/wisaa/import/vision-ocr' && method === 'POST') {
      sameOriginCookieWrite(request);
      const b = await readJson(request, 16 * 1024 * 1024);
      return jsonRes(await extractExamFromImageVision(env, b, {signal: request.signal}));
    }
    if (path === '/api/wisaa/import/preview' && method === 'POST') {
      const b = await readJson(request, FILE_JSON_LIMIT);
      return jsonRes(await previewWorkbook(base64ToBytes(b.fileBase64, FILE_BYTES_LIMIT)));
    }
    if (path === '/api/wisaa/import/forms' && method === 'POST') {
      const b = await readJson(request, FILE_JSON_LIMIT);
      const isCsv = typeof b.csvText === 'string' && b.csvText.trim().length > 0;
      const bytes = isCsv ? new TextEncoder().encode(b.csvText) : base64ToBytes(b.fileBase64, FILE_BYTES_LIMIT);
      const result = await analyzeFormsWorkbook(bytes, b.roster, {sheetIndex: Number(b.sheetIndex) || 0, mapping: b.mapping || {}, maxScore: b.maxScore, provider: b.provider || (isCsv ? 'google_forms' : ''), previousResponseIds: b.previousResponseIds, previousLatestTimestamp: b.previousLatestTimestamp, gradingConfirmed: b.gradingConfirmed===true, requireGradingConfirmation: b.persist===true || b.requireGradingConfirmation===true});
      if (b.persist !== true || result.canPersist===false) return jsonRes({...result, persisted: null});
      const actor = await teacher(request, env, ctx, previous, true);
      const db = requireDb(env);
      const sha = await sha256Hex(bytes);
      const saved = await persistImport(
        db, actor, 'forms_results', sha,
        {sheetIndex: Number(b.sheetIndex) || 0, mapping: result.mapping, maxScore: result.maxScore},
        {responseIds:result.responseIds,latestTimestamp:result.latestTimestamp,matchedCount: result.matchedCount, notSubmittedCount: result.notSubmittedCount, matched: result.matched, notSubmitted: result.notSubmitted, analysis: result.analysis, groups: result.groups},
        nowMs(request, env),
      );
      return jsonRes({...result, persisted: saved, ...await importedInterventionSnapshot(db, actor, 'forms_import', saved.importId, nowMs(request, env))});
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
      const b = await readJson(request, 4 * 1024 * 1024);
      const safeMediaSrc = raw => {
        if (typeof raw !== 'string') return '';
        const s = raw.trim();
        if (!s || s.includes('..')) return '';
        if (/^\/assets\/[A-Za-z0-9_./-]+\.svg$/i.test(s)) return s;
        if (/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s)) {
          if (s.length > 1400 * 1024) throw new WisaaError(413, 'image_too_large', 'حجم إحدى صور السؤال يتجاوز الحد المسموح (١.٤ ميجابايت)؛ لم تُحذف الصورة صمتًا، صغّرها ثم أعد التصدير.');
          return s;
        }
        return '';
      };
      const sourceQuestions = await verifyExamSources(Array.isArray(b.questions) ? b.questions : [], {acknowledge:b.teacherApproved === true, final: !(b.preview === true || b.draftPreview === true || b.allowDraftPreview === true)});
      if (sourceQuestions.length>80) throw new WisaaError(422,'studio_question_limit','تصدير الاستوديو يستوعب ٨٠ سؤالًا. قسّم الاختبار إلى ملفين قبل التصدير.');
      if (sourceQuestions.some(q=>!q||typeof q!=='object'||Array.isArray(q))) throw new WisaaError(422,'invalid_question','راجع بنية الأسئلة قبل التصدير.');
      const qs = sourceQuestions.map(rawQ => {
        const q = {...rawQ};
        const prepareText = item => {
          if (item.passage && typeof item.passage==='object') {
            item.passage = [item.passage.title,item.passage.text||item.passage.body].filter(t=>typeof t==='string' && t.trim()).join('\n');
            if (!item.passage) throw new WisaaError(422,'passage_missing','أكمل نص القطعة قبل تصديرها.');
          }
          if (['matching','word_image_match','image_labeling','classification','match'].includes(item.type) &&
              (!(item.items?.length || item.matchLeft?.length) || !(item.targets?.length || item.matchRight?.length || item.categories?.length)))
            throw new WisaaError(422,'missing_matching_columns','أضف عمودَي التوصيل بشكل مستقل عن المفتاح.');
          if (['word_order','sentence_order','image_sequence','order'].includes(item.type) && !(item.items?.length || item.options?.length || item.o?.length))
            throw new WisaaError(422,'missing_order_items','أضف عناصر الترتيب بترتيب العرض قبل التصدير.');
          if (Array.isArray(item.subQuestions)) item.subQuestions=item.subQuestions.map(x=>prepareText({...x}));
          return item;
        };
        prepareText(q);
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
      const reqIncludeKey = parseOptBool(rawPrintOpts.includeKey);
      if (reqIncludeKey === false && b.mode === 'key') throw new WisaaError(422, 'key_excluded_by_request', 'تم طلب الاختبار بدون نموذج الإجابة (includeKey: false).');
      const selectedFont = rawPrintOpts.font && rawPrintOpts.font !== 'default' ? rawPrintOpts.font : (await examPrintFontStatus(request, env)).portableDefault;
      const opts = normalizeSaudiPrintOpts({...rawPrintOpts, font:selectedFont, hdr: rawPrintOpts.hdr || 'saudi', publicOrigin: rawPrintOpts.publicOrigin || url.origin}, {defaultHdr: 'saudi', duration: '٤٥ دقيقة'});
      const isLtr = b.isLtr !== undefined ? Boolean(b.isLtr) : isEnglishModel({id: b.modelId || '', subject: b.subject || '', title: b.title || '', subjectAr: opts.subject || b.subject || '', questions: qs});
      const isKeyExport = b.mode === 'key' && reqIncludeKey !== false;
      const formObj = {label: String(b.formLabel || 'أ').slice(0, 4), formId: String(b.formId || '').slice(0, 48), questions: isKeyExport ? qs : stripListKeys(qs)};
      const svgByPath = await fetchLocalSvgAssets([formObj], request, env);
      const mergedOpts = {...opts, isLtr, explain: isKeyExport ? b.includeExplain !== false : false, inPlaceKey: isKeyExport ? opts.inPlaceKey : false};
      const metaLine = [opts.grade, opts.subject, formObj.formId ? `معرّف المطابقة: ${formObj.formId}` : ''].filter(Boolean).join(' · ');
      const docTitle = String(b.title || 'اختبار — منصة وِساع').slice(0, 160);
      const isDraftPreview = b.preview === true || b.draftPreview === true || b.allowDraftPreview === true;
      if (!isDraftPreview) assertReady(qs, {...b, role: isKeyExport ? 'key' : 'student', language: b.language || (isLtr ? 'en' : '')}, opts, 'لا يمكن التصدير النهائي لوجود أخطاء حرجة في الأسئلة أو مفاتيح الإجابة؛ صحّح البنود المرفوضة أو استخدم المعاينة الخاصة للمسودة.');
      if (b.mode === 'key' && !isDraftPreview) {
        const bad = qs.filter(q => {
          const r = validateQuestionRecord({...q, type: q.type || 'mcq', stem: q.q || q.stem || 'سؤال', options: q.options?.length ? q.options : q.o || [], answerKey: q.answerKey ?? (Number.isInteger(q.key) ? `opt_${q.key + 1}` : null)});
          return !r.valid && r.errors.some(e => e.includes('answer_key'));
        });
        if (bad.length) throw new WisaaError(422, 'incomplete_answer_key', 'أكمل مفاتيح الإجابة الموضوعية قبل تصدير نموذج الإجابة.');
      }
      const printAssets = await fetchExamPrintAssets(mergedOpts, request, env);
      const docArgs = {...printAssets, title: docTitle, metaLine, modelId: String(b.modelId || formObj.formId || 'STUDIO').slice(0, 48), forms: [formObj], opts: mergedOpts, brandLogoSvg: WISAA_LOGO_MONO_PRINT_SVG, svgByPath};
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
      const reportAssets = await fetchReportPrintAssets(request, env).catch(() => ({}));
      const bytes = await buildArabicDocx({
        ...reportAssets,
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
      const read = readOmrSheet(image, {questionCount, writtenItems});
      if (!read.ok) return jsonRes({ok: false, error: read.error, messageAr: 'تعذر تحديد علامات الزوايا الأربع؛ أعد التصوير بحيث تظهر الورقة كاملة. لم تُسجل أي إجابة.'}, 422);
      const strip = toStripInput(read, {formIdByCode: b.formIdByCode || {}, pageHash, writtenItems, assessmentId:b.assessmentId, version:b.version});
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
      const analysis = await analyzeNoorWorkbook(bytes, {mappingBySheet: b.mappingBySheet || {}, maxScore: b.maxScore, sheets: b.sheets || 'all', passThreshold: b.passThreshold, passThresholdPct: b.passThresholdPct, supportCutoffPct: b.supportCutoffPct, excellenceCutoffPct: b.excellenceCutoffPct});
      if (b.persist !== true) return jsonRes({...analysis, persisted: null});
      requireNoorReady(analysis);
      const actor = await teacher(request, env, ctx, previous, true);
      const db = requireDb(env);
      const sha = await sha256Hex(bytes);
      const previousSummary = await previousImport(db, actor, 'noor', sha);
      const diff = previousSummary ? rosterDiff(previousSummary.students || [], analysis.students) : null;
      const noorThresh = (b.passThreshold != null || b.passThresholdPct != null || b.supportCutoffPct != null || b.excellenceCutoffPct != null) ? {passThreshold: analysis.thresholds.passThreshold, passThresholdPct: analysis.thresholds.passThresholdPct, supportCutoffPct: analysis.thresholds.supportCutoffPct, excellenceCutoffPct: analysis.thresholds.excellenceCutoffPct} : {};
      const saved = await persistImport(db, actor, 'noor', sha, {mappingBySheet: b.mappingBySheet || {}, sheets:analysis.sheets.filter(s=>s.selected).map(s=>s.index), maxScore: analysis.maxScore, ...noorThresh}, {students: analysis.students, combined: analysis.combined}, nowMs(request, env));
      return jsonRes({...analysis, persisted: saved, changesSincePrevious: diff, ...await importedInterventionSnapshot(db, actor, 'noor_import', saved.importId, nowMs(request, env))});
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
      if (b.commit !== true || diff.needsReview.length) return jsonRes({preview: true, fileSha256: sha, diff});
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
      return jsonRes({teacherId: a.teacherId, name: a.name, scopeId: a.scopeId, schoolId: a.schoolId, role: a.role, admin: Boolean(a.admin), platformAdmin: isPlatformOwner(a, env), memberships: a.memberships, entitlements});
    }
    if (path === '/api/wisaa/entitlements' && method === 'GET') return jsonRes({entitlements: await resolveEntitlements(RDB(), await auth(0), env, NOW())});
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
      if (!sub && method === 'GET') { const a = await auth(0); return jsonRes(await reports.reportDetail(db,a,id,NOW())); }
      if (!sub && method === 'PATCH') return jsonRes({report: await reports.editReport(db, await auth(1), id, await readJson(request, 256 * 1024), NOW())});
      if (sub === 'transition' && method === 'POST') {
        const a = await auth(1), now = NOW();
        return jsonRes({report: await reports.transitionReport(db, a, id, await readJson(request, 16384), now, {allowSelfApproval: false, entitlements: await resolveEntitlements(db, a, env, now)})});
      }
      if (sub === 'evidence' && method === 'POST') return jsonRes({evidence: await reports.addEvidence(db, await auth(1), id, await readJson(request, 16384), NOW())}, 201);
      if (sub === 'events' && method === 'GET') return jsonRes({events: await reports.listEvents(db, await auth(0), id)});
      if (sub === 'versions' && method === 'GET') return jsonRes(await reports.listReportVersions(db, await auth(0), id));
      if (sub === 'restore' && method === 'POST') return jsonRes({report: await reports.restoreReportVersion(db, await auth(1), id, await readJson(request, 8192), NOW())});
      if (sub === 'refresh-computed' && method === 'POST') {
        const a = await auth(1), b = await readJson(request, 8192);
        if (b.planId) return jsonRes(await assessments.refreshPlanReportMetrics(db, a, id, b.planId, b, NOW()));
        if (['noor_import', 'forms_import'].includes(b.sourceType)) return jsonRes(await assessments.refreshImportReportMetrics(db, a, id, b.sourceType, b.sourceRef, b, NOW()));
        return jsonRes(await assessments.refreshAssessmentReportMetrics(db, a, id, b.assessmentId, NOW(), {expectedVersion: b.expectedVersion}));
      }
      if ((sub === 'export.docx' || sub === 'print') && method === 'GET') {
        const a = await auth(0);
        const recipient=url.searchParams.get('audience');
        if(recipient!==null && recipient!=='summary')throw new WisaaError(422,'report_audience','حدّد نوع النسخة.');
        const {model,version}=await reports.exportForViewer(db,a,id,url.searchParams.get('version'),recipient==='summary',NOW(),{origin:url.origin});
        if (sub === 'export.docx') {
          const reportAssets = await fetchReportPrintAssets(request, env).catch(() => ({}));
          return binaryRes(await buildArabicDocx({...model, ...reportAssets, brandLogoSvg: WISAA_LOGO_MONO_PRINT_SVG}), DOCX, `wisaa-report-${id.slice(-8)}-v${version}.docx`);
        }
        return htmlRes(renderPrintView(model), 200, {path: '/wisaa/reports', url});
      }
    }
    m = /^\/api\/wisaa\/reports\/([A-Za-z0-9_]+)\/evidence\/([A-Za-z0-9_]+)\/share$/.exec(path);
    if (m && method==='POST') return jsonRes(await reports.shareEvidence(RDB(),await auth(1),m[1],m[2],await readJson(request,4096),NOW()),201);
    m = /^\/api\/wisaa\/evidence-shares\/(evshare_[0-9a-f]{64})\/revoke$/.exec(path);
    if (m && method==='POST') return jsonRes(await reports.revokeEvidenceShare(RDB(),await auth(1),m[1],NOW()));
    m = /^\/api\/wisaa\/evidence-shares\/([0-9a-f]{48})$/.exec(path);
    if (m && method==='GET') {
      const evidence=await reports.readSharedEvidence(RDB(),await auth(0),m[1],NOW());
      if (!request.headers.get('Accept')?.includes('text/html'))return jsonRes({evidence});
      const {title,description,occurredOn,sourceUrl}=evidence;
      return htmlRes(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
        <meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">
        <meta name="viewport" content="width=device-width,initial-scale=1"><title>شاهد مشترك | وِساع</title>
        <link rel="stylesheet" href="/wisaa/wisaa-ui.css"></head><body><main class="wisaa-card">
        <h1>${escHtml(title)}</h1><p>${escHtml(occurredOn||'')}</p><p>${escHtml(description||'')}</p>
        ${sourceUrl?`<a rel="noreferrer noopener" href="${escHtml(sourceUrl)}">فتح المصدر الخارجي بإذن الجهة المالكة</a>`:''}
        </main></body></html>`,200,{path:'/wisaa/reports'});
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
        const mObj = await ensureCatalogModel(env, String(b.modelId));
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
        if (liveCheck.practiceOnly) throw new WisaaError(422,'practice_only','المادة التدريبية غير معتمدة للإصدار النهائي.');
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

    if(path==='/api/wisaa/sources/context' && method==='POST') return jsonRes(await sourceRegistry.resolveSourceContext(RDB(),await auth(1),await readJson(request,8192),NOW()));
    if(path==='/api/wisaa/sources' && method==='GET') return jsonRes(await sourceRegistry.listSources(RDB(),await auth(0),Object.fromEntries(url.searchParams),NOW()));
    if(path==='/api/wisaa/sources' && method==='POST') return jsonRes(await sourceRegistry.createSource(RDB(),await auth(1),await readJson(request,200*1024),NOW()),201);
    m = /^\/api\/wisaa\/sources\/([A-Za-z0-9_]{1,120})(?:\/(review|revoke))?$/.exec(path);
    if(m && !m[2] && method==='GET') return jsonRes(await sourceRegistry.getSource(RDB(),await auth(0),m[1],{version:url.searchParams.get('version')||undefined},NOW()));
    if(m && !m[2] && method==='PUT') return jsonRes(await sourceRegistry.updateSource(RDB(),await auth(1),m[1],await readJson(request,200*1024),NOW()));
    if(m && m[2]==='review' && method==='POST') return jsonRes(await sourceRegistry.reviewSource(RDB(),await auth(1),m[1],await readJson(request,8192),NOW()));
    if(m && m[2]==='revoke' && method==='POST') return jsonRes(await sourceRegistry.revokeSource(RDB(),await auth(1),m[1],await readJson(request,8192),NOW()));

    m = /^\/api\/wisaa\/library\/([A-Za-z0-9_]+)\/bundles$/.exec(path);
    if(m && method==='GET') return bundleResponse(jsonRes(await collectionBundles.listCollectionBundles(RDB(),await auth(0),m[1])));
    if(m && method==='POST') return bundleResponse(jsonRes(await collectionBundles.createCollectionBundle(RDB(),await auth(1),m[1],await readJson(request,8192),NOW()),201));
    m = /^\/api\/wisaa\/collection-bundles\/public\/([A-Za-z0-9_-]{43})(?:\/(export\.docx))?$/.exec(path);
    if(m && method==='GET') {
      const options={resourceId:url.searchParams.get('resource')||'',origin:url.origin,resolveSvgAssets:forms=>fetchLocalSvgAssets(forms,request,env),resolvePrintAssets:opts=>fetchExamPrintAssets(opts,request,env)};
      if(m[2]) { const output=await collectionBundles.exportPublicCollectionDocx(RDB(),m[1],options,NOW());return bundleResponse(binaryRes(output.bytes,DOCX,'wisaa-collection-student.docx')); }
      return bundleResponse(jsonRes(await collectionBundles.getPublicCollectionBundle(RDB(),m[1],options,NOW())));
    }
    m = /^\/api\/wisaa\/collection-bundles\/([A-Za-z0-9_]+)\/(key|key\.docx|revoke)$/.exec(path);
    if(m && m[2]==='key' && method==='GET') return bundleResponse(jsonRes(await collectionBundles.getTeacherCollectionBundle(RDB(),await auth(0),m[1],NOW())));
    if(m && m[2]==='key.docx' && method==='GET') {const output=await collectionBundles.exportTeacherCollectionKey(RDB(),await auth(0),m[1],{origin:url.origin,resolveSvgAssets:forms=>fetchLocalSvgAssets(forms,request,env),resolvePrintAssets:opts=>fetchExamPrintAssets(opts,request,env)},NOW());return bundleResponse(binaryRes(output.bytes,DOCX,'wisaa-collection-teacher-key.docx'));}
    if(m && m[2]==='revoke' && method==='POST') {const actor=await auth(1);await readJson(request,4096);return bundleResponse(jsonRes(await collectionBundles.revokeCollectionBundle(RDB(),actor,m[1],NOW())));}

    if (path === '/api/wisaa/library' && method === 'GET') return jsonRes(await library.listLibraryItemsPage(RDB(), await auth(0), Object.fromEntries(url.searchParams)));
    if (path === '/api/wisaa/library' && method === 'POST') return jsonRes({item: await library.createLibraryItem(RDB(), await auth(1), await readJson(request, 1536 * 1024), NOW())}, 201);
    m = /^\/api\/wisaa\/library\/shared\/([A-Za-z0-9_-]{43})$/.exec(path);
    if (m && method === 'GET') return jsonRes(await library.inspectLibraryShare(RDB(), m[1], NOW()));
    if (m && method === 'POST') { const a=await auth(1); await readJson(request,4096); const item=await library.copySharedLibraryItem(RDB(),a,m[1],NOW()); return item.readOnly ? jsonRes({item}) : jsonRes({item,authoring:library.libraryAuthoringPayload(item,NOW())},201); }
    m = /^\/api\/wisaa\/library\/shares\/([A-Za-z0-9_]+)\/revoke$/.exec(path);
    if (m && method === 'POST') { const a=await auth(1); await readJson(request,4096); return jsonRes(await library.revokeLibraryShare(RDB(),a,m[1],NOW())); }
    m = /^\/api\/wisaa\/library\/([A-Za-z0-9_]+)$/.exec(path);
    if (m && method === 'GET') {
      const item=await library.getLibraryItem(RDB(),await auth(0),m[1]);
      // A private draft may need repair before it can become an authored exam.
      // Keep the same access check; only the explicit editor read skips conversion.
      if(url.searchParams.get('purpose')==='edit')return jsonRes({item});
      return jsonRes({item,authoring:library.libraryAuthoringPayload(item,NOW())});
    }
    if (m && method === 'PUT') { const item=await library.updateLibraryItem(RDB(),await auth(1),m[1],await readJson(request,1536*1024),NOW()); invalidateCommunityCache(RDB()); return jsonRes({item}); }
    m = /^\/api\/wisaa\/library\/([A-Za-z0-9_]+)\/(publish|copy|upstream-diff|flag|versions|restore|share|shares|export\.docx)$/.exec(path);
    if (m) {
      const [, id, sub] = m, db = RDB(), now = NOW();
      if (sub === 'publish' && method === 'POST') { const item = await library.publishLibraryItem(db, await auth(1), id, await readJson(request, 8192), now); invalidateCommunityCache(db); return jsonRes({item}); }
      if (sub === 'copy' && method === 'POST') { const a = await auth(1); await readJson(request, 4096); return jsonRes({item: await library.copyLibraryItem(db, a, id, now)}, 201); }
      if (sub === 'upstream-diff' && method === 'GET') return jsonRes(await library.compareUpstreamUpdate(db, await auth(0), id));
      if (sub === 'flag' && method === 'POST') { const item = await library.flagLibraryItem(db, await auth(1), id, (await readJson(request, 8192)).reason, now); invalidateCommunityCache(db); return jsonRes({item}); }
      if (sub === 'versions' && method === 'GET') return jsonRes(await library.listLibraryVersions(db,await auth(0),id));
      if (sub === 'restore' && method === 'POST') { const item=await library.restoreLibraryVersion(db,await auth(1),id,await readJson(request,8192),now); invalidateCommunityCache(db); return jsonRes({item}); }
      if (sub === 'share' && method === 'POST') return jsonRes({share:await library.createLibraryShare(db,await auth(1),id,await readJson(request,8192),now)},201);
      if (sub === 'shares' && method === 'GET') return jsonRes(await library.listLibraryShares(db,await auth(0),id));
      if (sub === 'export.docx' && (method === 'GET' || method === 'POST')) {
        const actor=await auth(method==='POST');
        const body=method==='POST'?await readJson(request,8192):{};
        const mode=(body.mode||url.searchParams.get('mode'))==='key'?'key':'student';
        const out=await library.exportLibraryDocx(db,actor,id,{mode,review:body.review,resolvePrintAssets:opts=>fetchExamPrintAssets(opts,request,env)});
        return binaryRes(out.bytes,DOCX,'wisaa-library-'+id+(mode==='key'?'-key':'')+'.docx');
      }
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
      const a = await auth(1), b = await readFormsExportRequest(request,true), db = RDB();
      const inspectPool = collectAssessmentQuestions(b).slice(0, 200);
      let checkedBank = null;
      if (b?.status === 'assigned' && Array.isArray(b?.questionIds) && b.questionIds.length) {
        if (b.questionIds.length > 200) throw new WisaaError(422,'too_many_bank_ids','اختر حتى ٢٠٠ سؤال من البنك لكل اختبار.');
        checkedBank = await assessments.loadBankQuestionsByIds(db, a.scopeId, b.questionIds, true,a.teacherId);
        if (checkedBank.missing.length) throw new WisaaError(422,'bank_questions_missing','تعذّر العثور على كل الأسئلة في بنكك. راجع القائمة قبل الإسناد.');
        inspectPool.push(...checkedBank.found);
      }
      const sourceCheckedPool = await verifyExamSources(inspectPool, {acknowledge:b.teacherApproved === true, final:b.status === 'assigned'});
      if (Array.isArray(b.questions) && b.questions.length === inspectPool.length) b.questions = sourceCheckedPool;
      if (b.authoredForms != null) {
        if (!Array.isArray(b.authoredForms) || !b.authoredForms.length || b.authoredForms.length > 4) throw new WisaaError(422,'invalid_authored_forms','أرسل من نموذج واحد إلى أربعة نماذج مستقلة.');
        for (const form of b.authoredForms) {
          if (!form || !Array.isArray(form.questions) || !form.questions.length || form.questions.length > 200) throw new WisaaError(422,'invalid_authored_forms','أسئلة أحد النماذج المستقلة غير صالحة.');
          form.questions = await verifyExamSources(form.questions, {acknowledge:b.teacherApproved === true, final:b.status === 'assigned'});
          if (b.status === 'assigned') assertReady(form.questions,b,b.blueprint,'لا يمكن إسناد نموذج مستقل يحتوي أخطاء حرجة في أسئلته.');
        }
      }
      const readiness = inspectPool.length ? evalReadiness(inspectPool, b, b?.blueprint) : null;
      if (b?.status==='assigned' && readiness?.practiceOnly) throw new WisaaError(422,'practice_only','المادة التدريبية غير معتمدة للإصدار النهائي.');
      if (b?.status === 'assigned' && readiness?.hasCriticalErrors) throw new WisaaError(422, 'critical_question_errors', 'لا يمكن إسناد الاختبار للطلاب لوجود أخطاء حرجة في الأسئلة؛ احفظه كمسودة وصحّح الأخطاء أولًا.', {exportReady: false, criticalErrors: readiness.criticalErrors});
      const created = await assessments.createSavedAssessment(db, a, b, NOW(), checkedBank);
      return jsonRes({assessment: created, ...(readiness ? {readiness, exportReady: readiness.exportReady && b?.status !== 'draft'} : {})}, 201);
    }
    m = /^\/api\/wisaa\/assessments\/join\/([A-Za-z0-9_-]{4,40})(?:\/(start|recover|draft|submit))?$/.exec(path);
    if (m) {
      const [, code, sub] = m, db = RDB();
      const sessionToken = assessments.readAssessmentSessionToken(request, code);
      if (!sub && method === 'GET') return jsonRes(await assessments.getAssessmentByShareCode(db, code, {formCode: url.searchParams.get('form') || undefined, now: NOW(), sessionToken}));
      if (sub === 'start' && method === 'POST') {
        sameOriginCookieWrite(request);
        const {_sessionToken, ...view} = await assessments.startAssessmentSession(db, code, await readJson(request, 16384), NOW(), {sessionToken});
        return jsonRes(view, 200, {'Set-Cookie': assessments.assessmentSessionCookie(code, _sessionToken)});
      }
      if (sub === 'recover' && method === 'POST') {
        sameOriginCookieWrite(request);
        const requesterHash = await sha256Hex('wisaa-recovery|' + (request.headers.get('CF-Connecting-IP') || 'local').split(',')[0].trim());
        const {_sessionToken, ...view} = await assessments.redeemAssessmentSessionRecovery(db, code, await readJson(request, 4096), NOW(), {requesterHash});
        return jsonRes(view, 200, {'Set-Cookie': assessments.assessmentSessionCookie(code, _sessionToken)});
      }
      if (sub === 'draft' && method === 'POST') { sameOriginCookieWrite(request); return jsonRes(await assessments.saveAssessmentDraft(db, code, await readJson(request, 128 * 1024), NOW(), {sessionToken})); }
      if (sub === 'submit' && method === 'POST') { sameOriginCookieWrite(request); return jsonRes(await assessments.submitAssessmentAttempt(db, code, await readJson(request, 128 * 1024), NOW(), {shareCodeOnly: true, sessionToken}), 201); }
    }
    m = /^\/api\/wisaa\/assessments\/([A-Za-z0-9_]+)\/sessions(?:\/(recover))?$/.exec(path);
    if (m) {
      if (!m[2] && method === 'GET') return jsonRes(await assessments.listRecoverableAssessmentSessions(RDB(), await auth(0), m[1]));
      if (m[2] === 'recover' && method === 'POST') return jsonRes(await assessments.issueAssessmentSessionRecovery(RDB(), await auth(1), m[1], await readJson(request, 4096), NOW()), 201);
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
    const checkRowReadiness = async (row, errMsg, form = '') => {
      let fd = {}, pol = {};
      if(row?.forms_json)fd=await assessments.readAssessment(RDB(),row);
      try { pol = row?.policy_json ? JSON.parse(row.policy_json) : {}; } catch {}
      const all = Array.isArray(fd.forms) && fd.forms.length ? fd.forms : [fd];
      const requested = String(form ?? '').trim();
      const resolved = requested ? assessments.resolveAssessmentVariant(all, requested) : null;
      const selected = requested ? (resolved ? [resolved.form] : []) : all;
      if (!selected.length) throw new WisaaError(404, 'assessment_form_not_found', 'النموذج المطلوب غير موجود في الاختبار.');
      // Duplicate guards apply within each paper. Parallel forms intentionally
      // reuse questions and must never be flattened into one fictitious paper.
      const priorReviewCurrent = pol.sourceReview?.kind === 'teacher_self_review' && Boolean(pol.sourceReview.reviewerId) && pol.sourceReview.formsHash === await sha256Hex(JSON.stringify(fd.forms || []));
      for (const f of selected) {
        const checked = await verifyExamSources(collectAssessmentQuestions(f), {priorReviewCurrent});
        assertReady(checked, {...pol, subject: pol?.subject || fd?.subject || row?.title || ''}, fd, errMsg);
      }
      return {fd, pol};
    };
    const handleExternalIngest = async (asmIdOverride = '') => {
      const a = await auth(1), b = await readJson(request, 256 * 1024);
      const driftCheck = (Array.isArray(b.questionMap) && Array.isArray(b.headers))
        ? detectFormsMapDrift(b.questionMap, b.headers, {expectedVersion: b.expectedVersion, importedVersion: b.importedVersion, importedQuestionIds: b.importedQuestionIds, importedOptions: b.importedOptions, importedAnswerKeys: b.importedAnswerKeys, importedPoints: b.importedPoints})
        : null;
      if (b.enforceDriftGuard === true && (!driftCheck || !driftCheck.safeForAutoSkillAnalysis)) {
        throw new WisaaError(409, 'forms_map_drift_blocked', driftCheck?.summaryAr || 'أرفق خريطة أسئلة Forms وأدلة مطابقة الخيارات والمفاتيح والدرجات قبل تحليل النتائج.', {driftCheck});
      }
      const res = await assessments.ingestExternalResults(RDB(), a, asmIdOverride ? {...b, assessmentId: asmIdOverride} : b, NOW());
      return jsonRes(driftCheck ? {...res, driftCheck} : res);
    };
    m = /^\/api\/wisaa\/assessments\/([A-Za-z0-9_]+)\/external-results$/.exec(path);
    if (m && method === 'POST') return await handleExternalIngest(m[1]);
    if (path === '/api/wisaa/external-results/ingest' && method === 'POST') return await handleExternalIngest('');
    const delegationRes = await handleDelegationApi(request, env, ctx, {auth, db: env?.DB || null, now: NOW()});
    if (delegationRes) return delegationRes;
    if (path === '/api/wisaa/render-jobs' && method === 'GET') {
      const a = await auth(0), opId = url.searchParams.get('operationId');
      if (opId && typeof opGuard.inspectExportOperation === 'function') return jsonRes(await opGuard.inspectExportOperation(RDB(), a.scopeId, opId, null, NOW()));
      return jsonRes({renderJobs: await assessments.listRenderJobs(RDB(), a, Object.fromEntries(url.searchParams))});
    }
    if (path === '/api/wisaa/render-jobs' && method === 'POST') {
      const a = await auth(1), b = await readJson(request, 65536), db = RDB(), now = NOW();
      if (b.operationId && typeof opGuard.runExportOperation === 'function') {
        const res = await opGuard.runExportOperation(db, a.scopeId, String(b.operationId), {contentVersionId: b.contentVersionId || b.assessmentId, format: b.format || 'docx', template: b.template || 'official'}, async () => ({renderJob: await assessments.recordRenderJob(db, a, b, now)}), now);
        return jsonRes({...(res.receipt || {}), operationId: String(b.operationId), stage: res.stage || 'saved', replayed: Boolean(res.replayed)}, res.replayed ? 200 : 201);
      }
      return jsonRes({renderJob: await assessments.recordRenderJob(db, a, b, now)}, 201);
    }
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
        const row = await db.prepare('SELECT id, scope_id, owner_id, title, forms_json, policy_json FROM wisaa_saved_assessments WHERE id=? AND scope_id=? AND owner_id=?').bind(m[1], a.scopeId, a.teacherId).first().catch(() => null);
        if (row?.forms_json) await checkRowReadiness(row, 'لا يمكن اعتماد نسخة نهائية تحتوي أخطاء حرجة في الأسئلة.');
        return jsonRes(await assessments.accreditSavedAssessment(db, a, m[1], await readJson(request, 16384), NOW()));
      }
    }
    m = /^\/api\/wisaa\/assessments\/([A-Za-z0-9_]+)\/paper-submission$/.exec(path);
    if (m && method === 'POST') return jsonRes(await assessments.recordPaperOrRosterSubmission(RDB(), await auth(1), m[1], await readJson(request, 128 * 1024), NOW()), 201);
    m = /^\/api\/wisaa\/assessments\/([A-Za-z0-9_]+)\/variant-pack$/.exec(path);
    if (m && method === 'GET') {
      const a = await auth(0), part = url.searchParams.get('part') || 'meta', db = RDB();
      if (part !== 'meta' && url.searchParams.get('preview') !== '1') {
        const row = await db.prepare('SELECT id, scope_id, owner_id, title, forms_json, policy_json FROM wisaa_saved_assessments WHERE id=? AND scope_id=? AND owner_id=?').bind(m[1], a.scopeId, a.teacherId).first().catch(() => null);
        if (row?.forms_json) await checkRowReadiness(row, 'لا يمكن تصدير حزمة النماذج النهائية لوجود أخطاء حرجة في الأسئلة؛ استخدم المعاينة الخاصة أو صحّح الأخطاء أولًا.', url.searchParams.get('form') || '');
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
        if (!row || row.owner_id !== actor.teacherId) throw new WisaaError(404, 'assessment_not_found', 'الاختبار غير موجود في مساحتك.');
        return row;
      };
      if (sub === 'share-state' && method === 'POST') {
        const a = await auth(1), b = await readJson(request, 8192), act = String(b?.action || '').trim().toLowerCase();
        if (act === 'assign' || act === 'publish' || b?.status === 'assigned') await checkRowReadiness(await loadOwnedAsm(a), 'لا يمكن إسناد الاختبار للطلاب لوجود أخطاء حرجة في الأسئلة؛ صحّح الأخطاء أولًا.');
        return jsonRes(await assessments.updateAssessmentShareState(db, a, asmId, b, NOW()));
      }
      if (sub === 'share-bundle-index' && method === 'GET') {
        const row = await loadOwnedAsm(await auth(0));
        let fd = {}, pol = {};
        if(row.forms_json)fd=await assessments.readAssessment(RDB(),row);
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
        if(row.forms_json)fd=await assessments.readAssessment(RDB(),row);
        try { pol = row.policy_json ? JSON.parse(row.policy_json) : {}; } catch {}
        const qs = collectAssessmentQuestions(fd, formCode ? {form: formCode} : undefined);
        const vr = qs.length ? evalReadiness(qs, {...pol, subject: pol?.subject || fd?.subject || row?.title || ''}, fd) : {hasCriticalErrors: false, criticalErrors: []};
        if (!isPrev && vr.practiceOnly) throw new WisaaError(422,'practice_only','المادة التدريبية غير معتمدة للإصدار النهائي.');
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
            preview: true, downloadable: false, exportReady: !vr.hasCriticalErrors&&!vr.practiceOnly, criticalErrors: vr.criticalErrors,
            manifest: pkg.manifest, questionsVersion: pkg.questionsVersion, approvalHash: pkg.approvalHash, approvalToken: pkg.approvalHash,
            approvalRequired: gate.needsChoice, approvalSatisfied: gate.choiceSatisfied, allowedChoices: pkg.manifest.allowedChoices, includeKey: false,
          });
        }
        if (!gate.ok) throw new WisaaError(gate.status, gate.code, gate.messageAr, gate.details);
        return binaryRes(buildSupplementaryPaperDocx(pkg, {title: url.searchParams.get('title') || '', schoolName: url.searchParams.get('schoolName') || ''}), DOCX, `wisaa-supplementary-paper-${row.id.slice(-8)}.docx`);
      }
    }
    if (path === '/api/wisaa/analytics/connect-intervention' && method === 'POST') return jsonRes(await assessments.generateConnectedInterventionBundle(RDB(), await auth(1), await readJson(request, 256 * 1024), NOW()), 201);
    if (path === '/api/wisaa/analytics/intervention-source' && method === 'POST') return jsonRes({interventionPayload: await assessments.getInterventionSourceSnapshot(RDB(), await auth(1), await readJson(request, 8192), NOW())});
    if (path === '/api/wisaa/plans' && method === 'GET') return jsonRes({plans: await assessments.listRemedialPlans(RDB(), await auth(0))});
    if (path === '/api/wisaa/plans/workbook.docx' && method === 'POST') {
      const b = await readJson(request, 256 * 1024);
      return binaryRes(assessments.buildRemedialWorkbookDocx(b.plan || b, {schoolName: b.schoolName || ''}), DOCX, 'wisaa-remedial-workbook.docx');
    }
    m = /^\/api\/wisaa\/plans\/([A-Za-z0-9_]+)(?:\/(workbook\.docx|remeasure))?$/.exec(path);
    if (m) {
      const [, planId, sub] = m, db = RDB();
      if (sub === 'workbook.docx' && method === 'GET') {
        const ent = await getEntity(db, await auth(0), planId,{workbookOnly:true});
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
    if (path === '/api/wisaa/family/progress-share' && method === 'POST' && typeof family.createLearnerProgressShare === 'function') {
      sameOriginCookieWrite(request);
      let actor = null; try { actor = await auth(0); } catch {}
      const lrn = await learning.resolveLearner(RDB(), request, NOW(), {create: true, actor});
      return jsonRes(await family.createLearnerProgressShare(RDB(), lrn, await readJson(request, 8192), NOW()), 201, lrn.setCookie ? {'Set-Cookie': lrn.setCookie} : {});
    }
    m = /^\/api\/wisaa\/family\/progress-share\/([A-Za-z0-9_-]{8,96})\/revoke$/.exec(path);
    if (m && method === 'POST' && typeof family.revokeLearnerProgressShare === 'function') {
      sameOriginCookieWrite(request);
      let actor = null; try { actor = await auth(0); } catch {}
      const lrn = await learning.resolveLearner(RDB(), request, NOW(), {actor});
      return jsonRes(await family.revokeLearnerProgressShare(RDB(), lrn, m[1], NOW()));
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
    if (path === '/api/wisaa/school/terms' && method === 'GET') return jsonRes(await schoolLifecycle.listAcademicTerms(RDB(), await auth(0)));
    if (path === '/api/wisaa/school/terms' && method === 'POST') return jsonRes(await schoolLifecycle.createAcademicTerm(RDB(), await auth(1), await readJson(request, 8192), NOW()), 201);
    if (path === '/api/wisaa/school/terms/entities' && method === 'GET') return jsonRes(await schoolLifecycle.listTermAssignableEntities(RDB(), await auth(0), {unclassifiedOnly: url.searchParams.get('unclassifiedOnly') !== 'false', termId: url.searchParams.get('termId'), cursor: url.searchParams.get('cursor'), limit: Number(url.searchParams.get('limit') || 200)}));
    if (path === '/api/wisaa/school/terms/assign' && method === 'POST') return jsonRes(await schoolLifecycle.assignEntitiesToAcademicTerm(RDB(), await auth(1), await readJson(request, 128 * 1024), NOW()));
    if (path === '/api/wisaa/school/rollover/preview' && method === 'POST') return jsonRes(await schoolLifecycle.previewTermRollover(RDB(), await auth(1), await readJson(request, 8192), NOW()));
    if (path === '/api/wisaa/school/rollover/restore/preview' && method === 'POST') return jsonRes(await schoolLifecycle.previewTermRolloverRestore(RDB(), await auth(1), await readJson(request, 8192), NOW()));
    if (path === '/api/wisaa/school/rollover/restore' && method === 'POST') return jsonRes(await schoolLifecycle.performTermRolloverRestore(RDB(), await auth(1), await readJson(request, 8192), NOW()));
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

    if (path === '/api/wisaa/forms/capability' && method === 'GET') {
      let a = null;
      try { a = await auth(0); } catch {}
      return jsonRes(formsCapabilityReport(env, a));
    }
    if (path.startsWith('/api/wisaa/forms/google/')) {
      const op = path.slice('/api/wisaa/forms/google/'.length);
      if (op === 'capability' && method === 'GET') {
        let a = null;
        try { a = await auth(0); } catch {}
        return await googleRoute(request, env, a);
      }
      if ((method === 'GET' && /^(?:status|callback|jobs|receipt)$/.test(op)) ||
          (method === 'POST' && /^(?:status|connect|disconnect|create|share-copy|revoke-copy)$/.test(op))) {
        return await googleRoute(request, env, await auth(method === 'POST' ? 1 : 0));
      }
      if (/^(?:capability|status|callback|jobs|receipt|connect|disconnect|create|share-copy|revoke-copy)$/.test(op)) {
        return jsonRes({error: 'method_not_allowed'}, 405);
      }
    }
    if (path === '/api/wisaa/forms/relay' && method === 'POST') {
      const actor = await auth(1);
      return jsonRes(await formsRelay28(RDB(),actor,await readJson(request,530000)));
    }

    if ((path === '/api/wisaa/forms/export-package' || path === '/api/wisaa/forms/supplementary-paper.docx') && method === 'POST') {
      const b = await readFormsExportRequest(request), isSuppRoute = path === '/api/wisaa/forms/supplementary-paper.docx';
      const fmt = isSuppRoute ? 'supplementary' : String(url.searchParams.get('format') || b.format || 'json').trim().toLowerCase();
      const rawChoice = String(b.teacherChoice ?? b.teacherApproval?.choice ?? url.searchParams.get('teacherChoice') ?? '').trim();
      const normChoice = rawChoice === 'partial_plus_supplementary_paper' ? 'proceed_partial_with_supplementary_paper' : rawChoice;
      const providedHash = String(b.approvalHash || b.approvalToken || b.expectedApprovalHash || b.teacherApproval?.approvalHash || url.searchParams.get('approvalHash') || '').trim();
      const providedVer = String(b.questionsVersion || b.expectedQuestionsVersion || b.teacherApproval?.questionsVersion || url.searchParams.get('questionsVersion') || '').trim();
      const wantKey = isSuppRoute ? false : parseOptBool(b.includeKey ?? url.searchParams.get('includeKey')) !== false;
      const isExplicitPreview = b.preview === true || b.draftPreview === true || b.allowDraftPreview === true || b.dryRun === true || String(b.mode || url.searchParams.get('mode') || '').trim().toLowerCase() === 'preview' || url.searchParams.get('preview') === '1' || fmt === 'preview';
      const isSuppFormat = isSuppRoute || fmt === 'supplementary' || fmt === 'supplementary_docx';
      const isFinalBinary = isSuppFormat || fmt === 'docx' || fmt === 'zip';
      const pkg = buildFormsInterchangePackage(b.assessment || b.questions || b, {title: b.title || '', subject: b.subject || '', grade: b.grade || '', formCode: b.formCode || '', teacherChoice: normChoice || (isSuppRoute ? 'proceed_partial_with_supplementary_paper' : ''), includeKey: wantKey});
      const srcQs = collectAssessmentQuestions(b);
      if ((isFinalBinary || !isExplicitPreview) && srcQs.length) assertReady(srcQs, b, b.assessment && typeof b.assessment === 'object' ? b.assessment : b, 'لا يمكن تصدير حزمة Forms النهائية لوجود أخطاء حرجة في الأسئلة؛ صحّحها أولًا.');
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
    if (path === '/api/wisaa/forms/templates' && method === 'POST') return jsonRes({template: await saveFormsTemplate(RDB(), await auth(1), await readJson(request, 2 * 1024 * 1024), NOW())}, 201);
    m = /^\/api\/wisaa\/forms\/templates\/([A-Za-z0-9_]+)\/review$/.exec(path);
    if (m && method === 'POST') return jsonRes({template: await moderateFormsTemplate(RDB(), await auth(1), m[1], await readJson(request, 4096), NOW())});
    if (path === '/api/wisaa/forms/drift-check' && method === 'POST') {
      const b = await readJson(request, 2 * 1024 * 1024);
      return jsonRes(detectFormsMapDrift(b.questionMap || [], b.headers || [], {expectedVersion: b.expectedVersion, importedVersion: b.importedVersion, importedQuestionIds: b.importedQuestionIds, importedOptions: b.importedOptions, importedAnswerKeys: b.importedAnswerKeys, importedPoints: b.importedPoints}));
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
      let actor = null;
      try { actor = await auth(0); } catch {}
      return learning.resolveLearner(db, request, now, {create, actor});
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
      let learnerActor = null;
      try { learnerActor = await auth(0); } catch {}
      if (method === 'POST') sameOriginCookieWrite(request);
      if (path === '/api/wisaa/learn/start' && method === 'POST') {
        await readJson(request, 4096);
        const lrn = await learning.resolveLearner(db, request, now, {create: true, actor:learnerActor});
        return jsonRes({learnerId: lrn.id, claimed: Boolean(lrn.claimedBy), items: (await learning.learnItemsFor(db, lrn)).map(learning.publicItem)}, 200, lrn.setCookie ? {'Set-Cookie': lrn.setCookie} : {});
      }
      if (path === '/api/wisaa/learn/queue' && method === 'GET' && url.searchParams.get('probe') === '1') {
        try { const lrn = await learning.resolveLearner(db, request, now, {actor: learnerActor}); return jsonRes({active: true, ...(await learning.learningQueue(db, lrn, now))}); }
        catch (e) { if (e?.status === 401) return jsonRes({active: false, due: [], notebook: []}); throw e; }
      }
      const lrn = await learning.resolveLearner(db, request, now, {actor:learnerActor});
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
    const response=errorRes(error);
    return path.startsWith('/api/wisaa/collection-bundles/')||path.startsWith('/wisaa/collections/')?bundleResponse(response):response;
  }
}

function safeServerSvg(svg) {
  const s = String(svg || '').trim();
  return /^<svg[\s>]/i.test(s) && !/<script|<foreignObject|\bon[a-z]+\s*=|javascript:/i.test(s) ? `<div class="wisaa-print-svg">${s}</div>` : '';
}

function renderPrintView(model) {
  const sections = (model.sections || []).map(s => `<section${s.orientation === 'landscape' ? ' class="wisaa-print-landscape"' : ''}><h2>${escHtml(s.heading)}</h2>${String(s.body || '').split(/\r?\n/).filter(l => l.trim().length > 0).map(l => `<p>${renderMathHtml(l)}</p>`).join('')}${s.svg ? safeServerSvg(s.svg) : ''}${s.qrUrl && /^https?:\/\//i.test(String(s.qrUrl)) ? `<p class="wisaa-print-qr"><strong>${escHtml(s.qrLabel || 'رابط الشاهد المأذون')}:</strong> <bdi dir="ltr"><a href="${escHtml(s.qrUrl)}" rel="noopener noreferrer">${escHtml(s.qrUrl)}</a></bdi></p>` : ''}${s.sourceRef ? `<p class="src">المصدر: <bdi dir="ltr">${escHtml(s.sourceRef)}</bdi></p>` : ''}</section>`).join('');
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
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escHtml(model.title)}</title><link rel="stylesheet" href="/wisaa/wisaa-ui.css?v=${ASSET_VER}"><script src="/wisaa/catalog-sheet.js?v=${ASSET_VER}" defer></script></head>
<body class="wisaa-print-doc" data-auto-print="0"><div class="wisaa-print-bar" role="region" aria-label="أدوات الطباعة"><button type="button" id="sh-print" class="wisaa-btn wisaa-btn-primary">اطبع / احفظ PDF</button><a href="/wisaa/reports" class="wisaa-btn wisaa-btn-ghost">العودة للتقارير</a></div>${docHeader}${model.templateAuthorizationRef ? `<p class="wisaa-muted">مرجع القالب المأذون: ${escHtml(model.templateAuthorizationRef)}</p>` : ''}${model.subtitle ? `<p class="wisaa-muted">${renderMathHtml(model.subtitle)}</p>` : ''}${sections}${tables}</body></html>`;
}
