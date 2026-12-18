import {withUnifiedShell} from './nafs-shell.mjs';

export const schoolPage = withUnifiedShell(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
 <meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1">
 <link rel="preload" href="/fonts/arabic-400.woff2" as="font" type="font/woff2" crossorigin>
 <link rel="preload" href="/fonts/arabic-500.woff2" as="font" type="font/woff2" crossorigin>
 <link rel="preload" href="/fonts/arabic-600.woff2" as="font" type="font/woff2" crossorigin>
 <link rel="preload" href="/fonts/arabic-700.woff2" as="font" type="font/woff2" crossorigin>
 <title>جاهزية المدرسة وملف نافس المدرسي | Upgrade نافس</title>
 <link rel="stylesheet" href="/school-readiness.css">
 <link rel="stylesheet" href="/portfolio-publication.css">
 <link rel="stylesheet" href="/workspace-entry-layout.css">
 <script defer src="/easy-export.js"></script>
 <script defer src="/nafs-text.js"></script>
 <script defer src="/school-portfolio-export.js"></script>
 <script defer src="/school-reassessment-panel.js"></script>
 <script defer src="/school-portfolio.js"></script>
 <script defer src="/school-readiness.js"></script>
</head>
<body data-school-entry>
 <main id="school-main" tabindex="-1">
  <h1>جاهزية المدرسة وملف نافس المدرسي (١٤ قسمًا)</h1>
  <p id="schoolStatus" role="status" aria-live="polite">جارٍ التحقق من الحساب…</p>
  <div id="schoolAccount"></div>
  <div id="schoolWorkspace"></div>
  <noscript>فعّل JavaScript لعرض لوحة الجاهزية وإدارة المشاركات.</noscript>
 </main>
</body>
</html>`, {
 header: {active: '/school-readiness', mode: 'teacher', skipTarget: '#school-main', navLabel: 'تنقل المدرسة'},
 footer: true,
});
