// Unified release audit checks: public SEO, private noindex headers,
// ETEC 2026 grade-subject enforcement, CODE-01 fix, 16c1a0b remediation/weekly
// patches, and homepage Smart Assistant discoverability.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Miniflare } from 'miniflare';
import { planSchoolFamilyStatements, schoolPortfolioStatements, teacherActivationStatements, teacherBankStatements, teacherStimuliStatements } from './generate-review81-schema.mjs';

const root = path.resolve(import.meta.dirname, '..');
const workerPath = process.env.NAFES_PUBLIC_WORKER || path.join(root, '.sites-runtime/public81-draft-build/canonical-worker.js');
const assetsDir = process.env.NAFES_PUBLIC_ASSETS || path.join(root, 'dist/client/__review81_static__');
const origin = 'https://upgrade-nafes.top';
const outFile = process.argv[2];
const workerCode = await fs.readFile(workerPath, 'utf8');

const mf = new Miniflare({
  modules: true,
  script: workerCode,
  cf: false,
  telemetry: { enabled: false },
  compatibilityDate: '2026-05-22',
  compatibilityFlags: ['nodejs_compat'],
  d1Databases: { DB: 'unified-audit-isolated' },
  bindings: {
    CLASSROOM_ENABLED: '1',
    CLASSROOM_ORIGIN: origin,
    CLASSROOM_ADMIN_EMAIL: 'admin@example.test',
    GOOGLE_CLIENT_ID: 'unified-audit-local-only.invalid',
    GOOGLE_CLIENT_SECRET: 'unified-audit-local-only-secret',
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
  for (const sql of await schoolPortfolioStatements()) await db.prepare(sql).run();
  for (const sql of await teacherActivationStatements()) await db.prepare(sql).run();
  for (const sql of await teacherBankStatements()) await db.prepare(sql).run();
  for (const sql of await teacherStimuliStatements()) await db.prepare(sql).run();

  const get = (route, init) => mf.dispatchFetch(origin + route, init);

  await run('public-seo-endpoints-and-canonical-tags', async () => {
    const publicPages = ['/', '/create-test', '/easy-help', '/suggestions'];
    for (const page of publicPages) {
      const res = await get(page + '?utm_source=routing-audit', { headers: { 'User-Agent': 'WhatsApp/2.26.10' } });
      assert.equal(res.status, 200, page);
      assert.equal(res.headers.get('X-Robots-Tag'), null, page);
      const html = await res.text();
      const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1];
      assert.ok(head, page);
      assert.doesNotMatch(head, /<meta[^>]+noindex/i, page);
      assert.equal(head.match(/<link\b[^>]*\brel="canonical"/gi)?.length, 1, page);
      assert.ok(head.includes(`rel="canonical" href="${origin}${page}"`), page);
      assert.ok(head.includes(`property="og:url" content="${origin}${page}"`), page);
      assert.ok(head.includes(`property="og:image" content="${origin}/brand/nafes-share-v7.jpg"`), page);
      assert.match(head, /name="twitter:card" content="summary_large_image"/, page);
      const headersOnly = await get(page, { method: 'HEAD' });
      assert.equal(headersOnly.status, 200, page);
      assert.equal(headersOnly.headers.get('X-Robots-Tag'), null, page);
      assert.equal(await headersOnly.text(), '', page);
      assert.ok(!html.includes('https://wa.me/'), `${page} must not expose legacy wa.me links`);
      assert.ok(!html.includes('href="/subscribe"'), `${page} must not promote /subscribe while owner hides public pricing`);
      if (page === '/') {
        assert.ok(html.includes('href="#coach"'), 'homepage must expose Smart Assistant link');
        assert.ok(html.includes('المساعد الذكي'), 'homepage must label Smart Assistant link');
        assert.match(html, /href="\/?#games"/, 'homepage activity navigation');
        assert.match(head, /"@type":"WebSite"/, 'homepage structured data');
        const scriptPath = head.match(/src="(\/nafes-public-app\.js(?:\?[^"]*)?)"/)?.[1];
        assert.ok(scriptPath, 'homepage public script');
        const homeScript = await get(scriptPath);
        assert.equal(homeScript.status, 200, scriptPath);
        assert.match(await homeScript.text(), /document\.title=view==='home'\?/, 'preserve the canonical homepage title on navigation');
      }
    }
    const pupilApp = await get('/app');
    assert.equal(pupilApp.status, 200, '/app');
    assert.match(pupilApp.headers.get('X-Robots-Tag') || '', /\bnoindex\b/i, '/app');
    assert.match(await pupilApp.text(), /id="v2-stage"/, '/app');
    const subRes = await get('/subscribe');
    assert.equal(subRes.status, 200);
    assert.match(subRes.headers.get('X-Robots-Tag') || '', /noindex/i, '/subscribe must stay non-indexed');
    const subHtml = await subRes.text();
    assert.ok(!subHtml.includes('https://wa.me/'), '/subscribe must not expose wa.me links');
    const robotsResponse = await get('/robots.txt');
    assert.equal(robotsResponse.status, 200);
    const robots = await robotsResponse.text();
    assert.match(robots, /^Disallow: \/api\/$/m);
    assert.match(robots, /^Disallow: \/admin$/m);
    assert.doesNotMatch(robots, /^Disallow:\s*\/\s*$/m);
    assert.ok(robots.includes(`Sitemap: ${origin}/sitemap.xml`));
    const sitemap = await get('/sitemap.xml');
    assert.equal(sitemap.status, 200);
    assert.match(sitemap.headers.get('Content-Type') || '', /^application\/xml/);
    const locations = Array.from((await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g), item => item[1]).sort();
    assert.deepEqual(locations, publicPages.map(page => origin + page).sort());
    const images = [['nafes-share-v1.jpg','image/jpeg'],['nafes-share-v7.jpg','image/jpeg'],['nafes-icon-96.png','image/png']];
    for (const [file, type] of images) {
      const image = await get('/brand/' + file);
      assert.equal(image.status, 200, file);
      assert.equal(image.headers.get('Content-Type'), type, file);
      assert.deepEqual(Buffer.from(await image.arrayBuffer()), await fs.readFile(path.join(root, 'cloudflare/published81/seo', file)), file);
    }
    const aliases = [
      ['/index.html', '/'], ['/create-test/', '/create-test'], ['/create-test.html', '/create-test'],
      ['/help', '/easy-help'], ['/help.html', '/easy-help'], ['/help/', '/easy-help'], ['/easy-help/', '/easy-help'],
      ['/suggestions/', '/suggestions'], ['/subscribe/', '/subscribe'],
      ['/privacy', '/classroom-privacy'], ['/privacy/', '/classroom-privacy'],
    ];
    for (const [from, to] of aliases) {
      const redir = await get(from + '?source=share', { redirect: 'manual' });
      assert.equal(redir.status, 301, from);
      assert.equal(redir.headers.get('Location'), origin + to + '?source=share', from);
    }
    assert.equal((await get('/missing-public-route')).status, 404);
    const previewOrigin = 'https://draft.example.test';
    const preview = await mf.dispatchFetch(previewOrigin + '/');
    assert.equal(preview.status, 200);
    const previewHtml = await preview.text();
    assert.match(previewHtml, /name="robots" content="noindex/);
    assert.doesNotMatch(previewHtml, /property="og:url"/);
    assert.equal((await mf.dispatchFetch(previewOrigin + '/sitemap.xml')).status, 404);
    return { publicPages: publicPages.length, headersOnlyPages: publicPages.length, routes: publicPages, aliases: aliases.length, shareAssetsCompared: images.length, alternateHostExcluded: true };
  });

  await run('private-pages-emit-noindex-headers', async () => {
    const privateRoutes = ['/classroom', '/school-plan', '/school-readiness', '/plans', '/activation', '/family', '/teacher-bank'];
    const observed = {};
    for (const route of privateRoutes) {
      const res = await get(route);
      assert.equal(res.status, 200, route);
      const robotsHeader = res.headers.get('X-Robots-Tag') || '';
      assert.match(robotsHeader, /noindex/i, `${route} missing X-Robots-Tag noindex`);
      if (route === '/classroom') {
        const shared = await get(route + '?fixture=private-share');
        assert.equal(shared.status, 200, route);
        assert.match(shared.headers.get('Cache-Control') || '', /no-store/);
        assert.match(shared.headers.get('X-Robots-Tag') || '', /\bnoindex\b/);
        const html = await shared.text();
        assert.ok(html.includes(`property="og:url" content="${origin}/classroom"`));
        assert.doesNotMatch(html, /(?:content|href)="[^"]*fixture=private-share[^"]*"/);
      }
      observed[route] = robotsHeader;
    }
    return observed;
  });

  await run('code-01-and-16c1a0b-client-patches-active', async () => {
    const learning = await (await get('/easy-learning.js')).text();
    assert.ok(learning.includes('const feedback=Boolean(locked&&!assessment);'), 'CODE-01 boolean guard missing');
    assert.ok(!learning.includes("${feedback&&(i===q.correct?'right':r.choice===i?'wrong':'')}"), 'CODE-01 undefined class template still present');
    for (const remPath of ['/easy-remediation.js', '/classroom-remediation.js']) {
      const rem = await (await get(remPath)).text();
      assert.ok(rem.includes('const reportReference='), `${remPath} missing reportReference`);
      assert.ok(rem.includes('const treatmentActivities='), `${remPath} missing treatmentActivities`);
      assert.ok(rem.includes('const optionalPlanSection='), `${remPath} missing optionalPlanSection`);
    }
    const imp = await (await get('/easy-improvement.js')).text();
    assert.ok(imp.includes('const weeklyPractice='), 'weekly-learning-plan patch missing');
    assert.ok(imp.includes('const weeklyStepsMarkup='), 'weeklyStepsMarkup missing');
    const schoolPlanJs = await (await get('/school-plan.js')).text();
    assert.ok(schoolPlanJs.includes('schoolSessions'), 'school-plan.js missing schoolSessions from 16c1a0b');
    return { code01Fixed: true, remediationRoutesPatched: 2, weeklyPlanPatched: true, schoolSessionsPresent: true };
  });

  await run('etec-2026-g3-science-rejected-in-school-readiness-api', async () => {
    const now = Date.now();
    const teacherId = '11111111111111111111111111111111';
    const schoolId = '22222222222222222222222222222222';
    const token = 'a'.repeat(64);
    const hashBytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
    const tokenHash = [...hashBytes].map(b => b.toString(16).padStart(2, '0')).join('');
    const csrf = 'csrf-etec-check';
    await db.batch([
      db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES (?,?,?,?,?,?)')
        .bind(teacherId, 'sub-dir', 'director@example.test', 'مديرة اختبار', 'مدرسة اختبار', now),
      db.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES (?,?,?,?)')
        .bind(tokenHash, teacherId, csrf, now + 3600000),
      db.prepare('INSERT INTO nafs_schools(id,name,created_by,created_at) VALUES (?,?,?,?)')
        .bind(schoolId, 'مدرسة اختبار', teacherId, now),
      db.prepare("INSERT INTO nafs_school_members(teacher_id,school_id,role,active,consented_at,auto_share) VALUES (?,?,'principal',1,?,0)")
        .bind(teacherId, schoolId, now),
      db.prepare("INSERT INTO classroom_plans(scope_type,scope_id,revision,starts_at,expires_at,seats,cancel_at) VALUES ('school',?,1,?,?,10,NULL)")
        .bind(schoolId, now - 1000, now + 86400000),
    ]);
    const cookie = `__Host-nafs_teacher=${token}`;
    const reportRes = await get(`/api/classroom/school/schools/${schoolId}/report?grade=g3&subject=science`, {
      headers: { Cookie: cookie },
    });
    assert.equal(reportRes.status, 400, 'report must reject g3+science');
    assert.equal((await reportRes.json()).error, 'invalid_school_filter');

    const reassRes = await get(`/api/classroom/school/schools/${schoolId}/reassessments?grade=g3&subject=science`, {
      headers: { Cookie: cookie },
    });
    assert.equal(reassRes.status, 400, 'reassessments must reject g3+science');
    assert.equal((await reassRes.json()).error, 'invalid_school_filter');

    const taskRes = await get(`/api/classroom/school/schools/${schoolId}/tasks`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        Origin: origin,
        'X-CSRF-Token': csrf,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: '33333333333333333333333333333333',
        assigneeId: teacherId,
        grade: 'g3',
        subject: 'science',
        domain: '',
        skill: 'مهارة اختبار',
        action: 'نشاط اختبار',
        dueAt: now + 86400000,
        days: 90,
      }),
    });
    assert.equal(taskRes.status, 400, 'createTask must reject g3+science');
    assert.equal((await taskRes.json()).error, 'invalid_school_input');

    // Verify already-active school member cannot be re-invited into a stuck pending invite.
    const selfInviteRes = await get(`/api/classroom/school/schools/${schoolId}/invites`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        Origin: origin,
        'X-CSRF-Token': csrf,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'teacher', email: 'director@example.test' }),
    });
    assert.equal(selfInviteRes.status, 409, 'active school member must not receive a stuck invite');
    assert.equal((await selfInviteRes.json()).error, 'school_invite_unavailable');

    // Verify client assets carry the deep-walkthrough fixes.
    const [filtersJs, familyJs, mobileCss, schoolPlanCss, exportJs] = await Promise.all([
      get('/school-report-filters.js').then(r => r.text()),
      get('/family.js').then(r => r.text()),
      get('/review-mobile-layout.css').then(r => r.text()),
      get('/school-plan.css').then(r => r.text()),
      get('/easy-export.js').then(r => r.text()),
    ]);
    assert.ok(/['"`]science['"`]/.test(filtersJs) && /['"`]g3['"`]/.test(filtersJs), 'React school filters must guard g3+science');
    assert.ok(familyJs.includes('a[href="/family"]'), 'family-client.js must avoid duplicating /family nav link');
    assert.ok(mobileCss.includes('#studyToolbar { position: static;'), 'mobile-layout.css must unstick #studyToolbar on mobile');
    assert.ok(schoolPlanCss.includes('.site>a:first-child{background:#fff'), 'school-plan.css must keep logo readable on dark header');
    assert.ok(exportJs.includes('.rem-worksheet-question h3{display:block!important}'), 'remedial worksheet PDF h3 must not flex-split number spans');
    return { reportStatus: 400, reassessmentsStatus: 400, createTaskStatus: 400, selfInviteStatus: 409, clientGuardsVerified: 5 };
  });

  const workerSha256 = createHash('sha256').update(workerCode).digest('hex');
  const report = { passed: true, workerSha256, checks };
  if (outFile) await fs.writeFile(outFile, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
} finally {
  await mf.dispose();
}
