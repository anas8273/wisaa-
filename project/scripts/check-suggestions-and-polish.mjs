// Isolated server & security checks for /suggestions, roadmap API,
// security header hardening, report-assistant rate limiting, and UI polish assets.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'acorn';
import { Miniflare } from 'miniflare';
import { planSchoolFamilyStatements, review81Statements, suggestionsStatements, teacherActivationStatements, teacherBankStatements, teacherStimuliStatements } from './generate-review81-schema.mjs';
import { prefixReviewSql, reviewDatabase } from '../cloudflare/published81/review81-database.js';
import { routeSuggestions } from '../cloudflare/published81/suggestions-api.js';

const root = path.resolve(import.meta.dirname, '..');
const workerPath = path.join(root, '.sites-runtime/public81-draft-build/canonical-worker.js');
const assetsDir = path.join(root, 'dist/client/__review81_static__');
const origin = 'https://upgrade-nafes.top';
const outFile = process.argv[2];
const rand = n => randomBytes(n).toString('hex');
const sha = v => createHash('sha256').update(v).digest('hex');

const mf = new Miniflare({
  modules: true,
  scriptPath: workerPath,
  cf: false,
  telemetry: { enabled: false },
  compatibilityDate: '2026-05-22',
  compatibilityFlags: ['nodejs_compat'],
  d1Databases: { DB: 'suggestions-audit-isolated', PRIVATE: 'suggestions-private-migration' },
  bindings: {
    CLASSROOM_ENABLED: '1',
    CLASSROOM_ORIGIN: origin,
    CLASSROOM_ADMIN_EMAIL: 'admin@example.test',
    GOOGLE_CLIENT_ID: 'suggestions-local-only.invalid',
    GOOGLE_CLIENT_SECRET: 'suggestions-local-only-secret',
    CLASSROOM_PLANS_ENABLED: '1',
    CLASSROOM_SCHOOL_ENABLED: '1',
    CLASSROOM_FAMILY_ENABLED: '1',
    CLASSROOM_ACTIVATION_ENABLED: '1',
    CLASSROOM_TEACHER_BANK_ENABLED: '1',
  },
  assets: {
    directory: assetsDir,
    binding: 'ASSETS',
    routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: true },
    assetConfig: { html_handling: 'auto-trailing-slash', not_found_handling: 'none' },
  },
});

const checks = [];
async function run(name, fn) {
  const details = await fn();
  checks.push({ name, passed: true, details });
}

try {
  const db = await mf.getD1Database('DB');
  const metadata = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/schema-metadata.json'), 'utf8'));
  const order = { table: 0, index: 1, trigger: 2 };
  const defs = metadata.result.flatMap(r => r.results || []).filter(r => r.sql && !r.name.startsWith('sqlite_'))
    .sort((a, b) => (order[a.type] ?? 3) - (order[b.type] ?? 3));
  for (const row of defs) await db.prepare(row.sql).run();
  const contentSql = await fs.readFile(path.join(root, 'cloudflare/published81/public82-content.sql'), 'utf8');
  for (const sql of contentSql.split('--> statement-breakpoint').filter(s => s.trim())) await db.prepare(sql).run();
  for (const sql of await planSchoolFamilyStatements()) await db.prepare(sql).run();
  for (const sql of await teacherActivationStatements()) await db.prepare(sql).run();
  for (const sql of await teacherBankStatements()) await db.prepare(sql).run();
  for (const sql of await teacherStimuliStatements()) await db.prepare(sql).run();

  const req = (route, init = {}) => mf.dispatchFetch(origin + route, init);

  await run('suggestions-fail-closed-before-migration', async () => {
    const res = await req('/api/suggestions');
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error, 'suggestions_not_ready');
    return { statusBeforeMigration: 503 };
  });

  // Apply additive suggestions migration & verify private review prefixing too.
  const migrationSql = await suggestionsStatements();
  for (const sql of migrationSql) await db.prepare(sql).run();

  await run('suggestions-private-review-migration-prefix', async () => {
    const privDb = await mf.getD1Database('PRIVATE');
    for (const sql of (await review81Statements()).statements) await privDb.prepare(sql).run();
    for (const sql of migrationSql) await privDb.prepare(prefixReviewSql(sql)).run();
    assert.ok(await privDb.prepare("SELECT name FROM sqlite_schema WHERE name='review81_nafs_site_suggestions'").first());
    assert.ok(await privDb.prepare("SELECT name FROM sqlite_schema WHERE name='review81_nafs_site_suggestion_votes'").first());
    assert.equal(await privDb.prepare("SELECT name FROM sqlite_schema WHERE name='nafs_site_suggestions'").first(), null);
    const privRes = await routeSuggestions(new Request(origin + '/api/suggestions'), { DB: reviewDatabase(privDb), CLASSROOM_ORIGIN: origin }, {}, { previous: null, page: '', client: '', style: '' });
    assert.equal(privRes?.status, 200, 'suggestions API must work under review81_ private-review wrapper');
    return { prefixedTables: 2, privateReviewApiStatus: privRes.status };
  });

  await run('suggestions-page-seo-and-assets', async () => {
    const pageRes = await req('/suggestions');
    assert.equal(pageRes.status, 200);
    assert.equal(pageRes.headers.get('X-Robots-Tag'), null, 'public suggestions page should be indexable');
    assert.match(pageRes.headers.get('Content-Security-Policy') || '', /font-src 'self'/);
    const html = await pageRes.text();
    assert.ok(html.includes(`rel="canonical" href="${origin}/suggestions"`));
    assert.ok(html.includes('id="sg-form"'));

    const redir = await req('/suggestions/', { redirect: 'manual' });
    assert.equal(redir.status, 301);
    assert.equal(redir.headers.get('Location'), origin + '/suggestions');

    const sitemap = await (await req('/sitemap.xml')).text();
    assert.ok(sitemap.includes(`<loc>${origin}/suggestions</loc>`));

    for (const jsRoute of ['/suggestions.js', '/review-platform-polish.js']) {
      const jsRes = await req(jsRoute);
      assert.equal(jsRes.status, 200, jsRoute);
      const code = await jsRes.text();
      parse(code, { ecmaVersion: 'latest', sourceType: 'script' });
    }
    for (const cssRoute of ['/nafs-ui.css', '/suggestions.css', '/review-platform-polish.css', '/plans.css', '/teacher-bank.css', '/school-readiness.css', '/learning-sources.css']) {
      const cssRes = await req(cssRoute);
      assert.equal(cssRes.status, 200, cssRoute);
      const css = await cssRes.text();
      if (cssRoute !== '/review-platform-polish.css') {
        assert.ok(css.includes('/fonts/arabic-400.woff2'), `${cssRoute} must load bundled Arabic webfont`);
      }
      if (cssRoute === '/nafs-ui.css') {
        assert.ok(css.includes('.nafs-shell-header'), 'nafs-ui.css must define unified header shell');
        assert.ok(css.includes('.nafs-shell-footer'), 'nafs-ui.css must define unified footer shell');
        assert.ok(css.includes('.top nav a:nth-child(2)'), 'nafs-ui.css must fix mobile second-link hiding in classroom.css');
      }
    }

    for (const artRoute of ['/art/hero-boy.webp', '/art/hero-girl.webp', '/art/celebrate.webp', '/art/role-student.webp', '/art/role-teacher.webp', '/art/role-principal.webp', '/art/role-parent.webp', '/art/wave-top.svg', '/art/pattern.svg', '/art/blob.svg']) {
      const artRes = await req(artRoute);
      assert.equal(artRes.status, 200, artRoute);
    }

    const homeHtml = await (await req('/')).text();
    assert.ok(homeHtml.includes('/nafs-ui.css'));
    assert.ok(homeHtml.includes('/review-platform-polish.css'));
    assert.ok(homeHtml.includes('/review-platform-polish.js'));
    assert.ok(homeHtml.includes('href="/suggestions"'));
    // Respect prior owner removals from Release 86: no duplicate Print Bag,
    // no #mobileMore button, and no resurrected marketing tier cards on home.
    assert.ok(!homeHtml.includes('data-view="print"'), 'retired print bag nav must stay removed');
    assert.ok(!homeHtml.includes('id="openPrintBtn"'), 'retired openPrintBtn must stay removed');
    assert.ok(!homeHtml.includes('id="mobileMore"'), 'retired mobileMore must stay removed');
    assert.ok(homeHtml.includes('data-mobile-view="improvement"'), 'mobile dock must expose المهارات');
    assert.ok(homeHtml.includes('data-view="improvement"'), 'desktop nav must expose المهارات والدروس');
    const studioJs = await (await req('/studio.js')).text();
    assert.ok(!studioJs.includes('حقيبة الطباعة'), 'studio quick-search must omit retired print bag');
    const polishJs = await (await req('/review-platform-polish.js')).text();
    assert.ok(!polishJs.includes('nafs-value-showcase'), 'home must not duplicate removed service/tier cards');
    assert.ok(polishJs.includes('nafs-role-tab-'), 'home must provide unified 4-role explorer');
    assert.ok(polishJs.includes('enhanceLearningViews') && polishJs.includes('nafs-mastery-map') && polishJs.includes('nafs-skill-labs') && polishJs.includes('startQuick'), 'platform-polish must provide mastery map, interactive lab pills, and daily challenge startQuick');

    for (const route of ['/suggestions', '/learning-sources', '/school-readiness', '/teacher-bank', '/activation', '/plans']) {
      const r = await req(route);
      assert.equal(r.status, 200, route);
      const body = await r.text();
      assert.ok(body.includes('/nafs-ui.css'), `${route} must load unified /nafs-ui.css`);
      assert.ok(body.includes('nafs-shell-header'), `${route} must render unified header shell`);
      assert.ok(body.includes('nafs-shell-footer'), `${route} must render unified footer shell`);
    }
    const familyHtml = await (await req('/family')).text();
    assert.ok(familyHtml.includes('/nafs-ui.css') && familyHtml.includes('nafs-shell-footer'), '/family must load unified shell footer');
    const schoolPlanHtml = await (await req('/school-plan')).text();
    assert.ok(schoolPlanHtml.includes('/nafs-ui.css') && schoolPlanHtml.includes('nafs-shell-footer'), '/school-plan must load unified shell footer');
    const helpHtml = await (await req('/easy-help')).text();
    assert.ok(!helpHtml.includes('داخل ChatGPT'), 'public /easy-help must not leak private ChatGPT preview wording');

    return { assetsParsed: 2, stylesheetsVerified: 7, artAssetsVerified: 10, unifiedShellRoutesVerified: 8, ownerRemovalsPreserved: true };
  });

  await run('suggestions-api-crud-privacy-voting-and-moderation', async () => {
    // Initially empty (no fabricated seed votes); GET issues visitor cookie
    const initialRes = await req('/api/suggestions');
    const initial = await initialRes.json();
    assert.deepEqual(initial.suggestions, []);
    assert.equal(initial.counts.total, 0);
    const visitorCookie = (initialRes.headers.get('Set-Cookie') || '').split(';')[0];
    assert.ok(visitorCookie.startsWith('nafs-suggest-v1='));

    // Reject cookieless unauthenticated POST (SEC-01 vote/suggestion stuffing guard)
    const cookieless = await req('/api/suggestions', {
      method: 'POST',
      headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'اقتراح بلا جلسة', detail: 'تفاصيل كافية لاختبار رفض الإرسال بدون كوكي الزائر.', category: 'student', role: 'student', requestId: rand(16) }),
    });
    assert.equal(cookieless.status, 400);
    assert.equal((await cookieless.json()).error, 'visitor_cookie_required');

    // Reject cross-origin POST
    const cross = await req('/api/suggestions', {
      method: 'POST',
      headers: { Origin: 'https://evil.test', 'Sec-Fetch-Site': 'cross-site', Cookie: visitorCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'اقتراح اختباري', detail: 'تفاصيل كافية للاقتراح الاختباري هنا.', category: 'student', role: 'student', requestId: rand(16) }),
    });
    assert.equal(cross.status, 403);
    assert.equal((await cross.json()).error, 'origin_rejected');

    // Reject personal data (email, phone, separators, Persian digits, URLs)
    for (const badDetail of [
      'تواصلوا معي على test@example.com لمناقشة الفكرة.',
      'رقمي للتواصل 0551234567 بخصوص إضافة الميزة.',
      'تواصل معي على 055.123.4567 أو ۰۵۵۱۲۳۴۵۶۷ الآن.',
      'تفاصيل الفكرة موجودة على https://t.me/testchannel للمراجعة.',
    ]) {
      const pii = await req('/api/suggestions', {
        method: 'POST',
        headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin', Cookie: visitorCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'اقتراح يحتوي بيانات شخصية', detail: badDetail, category: 'teacher', role: 'teacher', requestId: rand(16) }),
      });
      assert.equal(pii.status, 400);
      assert.equal((await pii.json()).error, 'personal_data_blocked');
    }

    // Create valid suggestion & verify idempotency
    const reqId = rand(16);
    const payload = {
      title: 'إضافة مؤقت صوتي هادئ للتدريب الموقّت',
      detail: 'تنبيه صوتي اختياري قبل انتهاء وقت القسم بخمس دقائق يساعد الطالب على تنظيم وقته.',
      category: 'student',
      role: 'teacher',
      authorLabel: 'معلمة رياضيات',
      requestId: reqId,
    };
    const createRes = await req('/api/suggestions', {
      method: 'POST',
      headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin', Cookie: visitorCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.reused, false);
    assert.equal(created.suggestion.votes, 1);
    assert.equal(created.suggestion.voted, true);
    const sid = created.suggestion.id;

    // Replay same requestId with same visitor cookie -> reused: true
    const replay = await req('/api/suggestions', {
      method: 'POST',
      headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin', Cookie: visitorCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(replay.status, 200);
    assert.equal((await replay.json()).reused, true);

    // Reject cookieless vote stuffing
    const cookielessVote = await req(`/api/suggestions/${sid}/vote`, {
      method: 'POST',
      headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin' },
    });
    assert.equal(cookielessVote.status, 400);
    assert.equal((await cookielessVote.json()).error, 'visitor_cookie_required');

    // Toggle vote off then on, then second visitor (with cookie from GET) upvotes to 2
    const unvote = await (await req(`/api/suggestions/${sid}/vote`, {
      method: 'POST',
      headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin', Cookie: visitorCookie },
    })).json();
    assert.equal(unvote.voted, false);
    assert.equal(unvote.votes, 0);

    const revote = await (await req(`/api/suggestions/${sid}/vote`, {
      method: 'POST',
      headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin', Cookie: visitorCookie },
    })).json();
    assert.equal(revote.voted, true);
    assert.equal(revote.votes, 1);

    const secondVisitorGet = await req('/api/suggestions');
    const secondVisitorCookie = (secondVisitorGet.headers.get('Set-Cookie') || '').split(';')[0];
    assert.ok(secondVisitorCookie.startsWith('nafs-suggest-v1='));
    const secondVote = await (await req(`/api/suggestions/${sid}/vote`, {
      method: 'POST',
      headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin', Cookie: secondVisitorCookie },
    })).json();
    assert.equal(secondVote.voted, true);
    assert.equal(secondVote.votes, 2);

    // Moderation: anonymous and regular teacher rejected; admin succeeds
    const anonPatch = await req(`/api/suggestions/${sid}`, {
      method: 'PATCH',
      headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'planned' }),
    });
    assert.equal(anonPatch.status, 403);

    const now = Date.now();
    const adminId = rand(16), adminTok = rand(32), adminCsrf = rand(16);
    const teacherId = rand(16), teacherTok = rand(32), teacherCsrf = rand(16);
    await db.batch([
      db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES (?,?,?,?,?,?)')
        .bind(adminId, 'sub-adm', 'admin@example.test', 'مشرف', 'إدارة', now),
      db.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES (?,?,?,?)')
        .bind(sha(adminTok), adminId, adminCsrf, now + 3600000),
      db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES (?,?,?,?,?,?)')
        .bind(teacherId, 'sub-tch', 'teacher@example.test', 'معلم', 'مدرسة', now),
      db.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES (?,?,?,?)')
        .bind(sha(teacherTok), teacherId, teacherCsrf, now + 3600000),
    ]);

    const nonAdminPatch = await req(`/api/suggestions/${sid}`, {
      method: 'PATCH',
      headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin', Cookie: '__Host-nafs_teacher=' + teacherTok, 'X-CSRF-Token': teacherCsrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'planned' }),
    });
    assert.equal(nonAdminPatch.status, 403);

    const adminPatch = await req(`/api/suggestions/${sid}`, {
      method: 'PATCH',
      headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin', Cookie: '__Host-nafs_teacher=' + adminTok, 'X-CSRF-Token': adminCsrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'planned', adminReply: 'فكرة ممتازة، سنضيفها ضمن خيارات المحاكاة الموقّتة.' }),
    });
    assert.equal(adminPatch.status, 200);
    const updated = (await adminPatch.json()).suggestion;
    assert.equal(updated.status, 'planned');
    assert.ok(updated.adminReply.includes('فكرة ممتازة'));

    // Archiving hides from public board
    const archivePatch = await req(`/api/suggestions/${sid}`, {
      method: 'PATCH',
      headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin', Cookie: '__Host-nafs_teacher=' + adminTok, 'X-CSRF-Token': adminCsrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'archived' }),
    });
    assert.equal(archivePatch.status, 200);
    const afterArchive = await (await req('/api/suggestions')).json();
    assert.equal(afterArchive.suggestions.length, 0);

    return { createdId: sid, peakVotes: 2, moderationVerified: true };
  });

  await run('security-headers-and-report-assistant-hardening', async () => {
    const lsRes = await req('/learning-sources');
    assert.equal(lsRes.status, 200);
    assert.match(lsRes.headers.get('Content-Security-Policy') || '', /font-src 'self'/);
    assert.match(lsRes.headers.get('X-Robots-Tag') || '', /noindex/i);

    for (const route of ['/plans', '/teacher-bank', '/family']) {
      const r = await req(route);
      assert.equal(r.status, 200, route);
      assert.match(r.headers.get('Content-Security-Policy') || '', /font-src 'self'/, `${route} CSP must allow self webfonts`);
      assert.match(r.headers.get('Content-Security-Policy') || '', /img-src 'self'/, `${route} CSP must allow self logo images`);
      assert.match(r.headers.get('X-Robots-Tag') || '', /noarchive/i, `${route} must emit noarchive`);
    }

    // Verify report-assistant enforces X-Robots-Tag and rate limit (60 req/10m)
    const now = Date.now();
    const tid = rand(16), tok = rand(32), csrf = rand(16);
    await db.batch([
      db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES (?,?,?,?,?,?)')
        .bind(tid, 'sub-rl', 'rl@example.test', 'معلم حد', 'مدرسة', now),
      db.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES (?,?,?,?)')
        .bind(sha(tok), tid, csrf, now + 3600000),
    ]);
    // Pre-seed limit counter at 60 to verify 61st request returns 429 cleanly
    const bucket = Math.floor(Date.now() / 600000);
    const limitKey = sha('report-assistant:' + tid + ':' + bucket);
    await db.prepare('INSERT INTO classroom_limits(key,count,expires_at) VALUES (?,60,?)')
      .bind(limitKey, (bucket + 2) * 600).run();
    const rateRes = await req(`/api/classroom/assignments/${rand(16)}/report-assistant`, {
      method: 'POST',
      headers: {
        Origin: origin,
        'Sec-Fetch-Site': 'same-origin',
        Cookie: '__Host-nafs_teacher=' + tok,
        'X-CSRF-Token': csrf,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt: 'لخص نتائج الفصل' }),
    });
    assert.equal(rateRes.status, 429);
    assert.equal((await rateRes.json()).error, 'too_many_attempts');
    assert.match(rateRes.headers.get('X-Robots-Tag') || '', /noindex/i);
    return { learningSourcesCsp: true, plansAndBankFontCsp: true, reportAssistantRateLimited: true };
  });

  const report = { passed: true, checks };
  if (outFile) await fs.writeFile(outFile, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
} finally {
  await mf.dispose();
}
