import {evaluateCourseSummaryCompleteness} from './wisaa-learning.mjs';
import {gradeFiveBook} from './curriculum-1448.mjs';
import {renderWisaaBrandSvg} from './brand-assets.mjs';
export function renderArchive(version='20261229e', verifiedDecisions=[]){
  // Project aggregate counts only, never author/reviewer ids or raw evidence.
  const summary=evaluateCourseSummaryCompleteness(gradeFiveBook,verifiedDecisions);
  const projection=JSON.stringify(summary).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
  const root='/assets/wisaa-visuals/wisaa-archive';
  const v=encodeURIComponent(version||'20261229e');
  return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark">
<title>تجميعات الاختبارات | وِساع</title><meta name="robots" content="noindex">
<link rel="stylesheet" href="${root}.css?v=${v}"><script defer src="${root}-data.js?v=${v}"></script><script type="module" src="${root}-qr.js?v=${v}"></script><script defer src="${root}.js?v=${v}"></script></head>
<body><a class="skip-link" href="#mainContent">تجاوز إلى المحتوى</a><header><div class="bar wrap"><div class="brand-group"><a class="brand" href="/wisaa/library">${renderWisaaBrandSvg('mark-32')} وِساع</a><a class="home-link" href="/wisaa/home">الرئيسية</a><a class="home-link" href="/wisaa/browse">مكتبة النماذج</a><a class="home-link" href="/wisaa/teacher-tools#lib-card">اختباراتي</a></div>
<nav id="tabs" aria-label="أقسام المكتبة"></nav><button id="themeToggle" class="theme-btn" type="button" aria-label="تبديل المظهر الداكن">المظهر</button></div></header>
<main id="mainContent" class="wrap"><noscript>يلزم تفعيل جافاسكربت لتصفّح الفهرس.</noscript>
<details id="news"><summary>جديد المكتبة · مراجعات وتمارين</summary>
<p>أضفنا تدريبات قصيرة في التربية الفنية والبدنية والمهارات الحياتية. اختر صفّك لعرض المهارات الجديدة دون نسبتها إلى فصل دراسي محدّد.</p>
<label>صف التدريب <select id="news-grade"></select></label><div id="news-links" aria-live="polite"></div>
<p>للمرحلة الثانوية، افتح «ملخصات» واختر المادة لتجد أمثلة محلولة وأسئلة تدريبية.</p></details>
<div id="resumeBar" hidden></div>
<div id="browse"><div class="intro"><div><div class="eyebrow" id="lead"></div>
<h1 id="title"></h1><p id="hint"></p></div><div class="art" aria-hidden="true"><i></i><b></b></div></div>
<details id="filtersPanel" class="controls" open><summary id="filtersSummary">تصفية النتائج والبحث</summary><div id="types" class="row" role="group" aria-label="نوع الاختبار"></div>
<div class="form"><label>الصف<select id="grade"></select></label><label>الفصل<select id="term"></select></label><label>العام<select id="year"></select></label><label id="kindLabel">المصدر<select id="kind"></select></label><label>دورة البحث<select id="cycle"><option value="1448">١٤٤٨ هـ</option><option value="1447">١٤٤٧ هـ</option><option value="1446">١٤٤٦ هـ</option></select></label><label>بحث<input type="search" id="query" placeholder="مادة، مهارة أو منطقة" maxlength="100"></label><button class="find" id="find" type="button">ابحث</button></div>
<div class="row" id="subjects" role="group" aria-label="المواد"></div></details>
<div class="bar tools"><strong id="count" role="status"></strong><div class="row"><button id="reset">كل المصادر</button><button id="pick">مختاراتي</button><button id="share">مشاركة</button><button id="qr-print" hidden>دليل QR</button><button id="print" class="primary">حفظ PDF</button></div></div>
<div id="notice" role="status"></div><textarea id="copy" hidden readonly aria-label="روابط للمشاركة"></textarea>
<div id="insights" data-lesson-review="${projection}"></div><h2 id="resultsHeading" class="sr-only">نتائج التجميعات</h2><div id="list"></div></div>
<div id="study" hidden></div><p class="fine">فهرس للمراجعة • ٢٨ ديسمبر ٢٠٢٦ — يفصل بوضوح بين تجميعات الإحالات الخارجية، وبطاقات المهارات (مقرّراتي)، وملخصات الطالب، والتدريبات الذاتية، بصورة مستقلة عن مكتبة النماذج ومكتبة المعلم.<br>تُفتح المصادر لدى ناشريها. تحقّق من عام الورقة والمنهج قبل استخدامها. لا يشمل الفهرس جميع اختبارات المملكة.</p></main>
<div id="paper"></div></body></html>`;
}
