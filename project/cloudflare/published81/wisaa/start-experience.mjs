import {appLayout, esc, svg} from './wisaa-shell.mjs';
import {renderWisaaBrandSvg} from './brand-assets.mjs';
const ROLE_PATHS={teacher:[['/wisaa/blueprint','جدول المواصفات','وزّع الأسئلة على مستويات التعلّم.'],['/wisaa/grading','التصحيح الآلي','صحّح ورقة الإجابة وراجع الأخطاء.'],['/wisaa/teacher-tools#lib-card','اختباراتي','افتح تجميعاتك واختباراتك المحفوظة.']],student:[['/wisaa/learn','تعلّم وراجع','تدرّب على مهارة وراجع إجاباتك.'],['/wisaa/exam','دخول الاختبار','أدخل الرمز الذي شاركه معلمك.'],['/wisaa/browse','نماذج التدريب','اختر صفّك ومادتك وابدأ التدريب.']]};
const arrow='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12H4m7-7-7 7 7 7"/></svg>';
const mark=id=>renderWisaaBrandSvg('mark-32',id);
function toolView(role,i){
 if(i===0&&role==='teacher')return `<span class="plan16"><b>توزيع توضيحي</b>${['تذكّر','تطبيق','استدلال'].map((l,n)=>`<span>${l}<i><u></u></i><b>${['٣','٥','٢'][n]}</b></span>`).join('')}</span>`;
 if(i===0)return `<span class="meter"><span class="barplot">${Array.from({length:12},(_,n)=>`<i class="bar-${n}"></i>`).join('')}</span></span>`;
 if(i===1)return role==='teacher'?`<span class="grade"><b class="grade-stamp">مثال ٢ من ٣</b>${['أ','ب','ج'].map((n,j)=>`<span>${['١','٢','٣'][j]}${['أ','ب','ج','د'].map(k=>`<i class="${k===n?'ans':''}">${k}</i>`).join('')}</span>`).join('')}</span>`:`<span class="code-sample">${svg('qr',52)}<b>••• •••</b></span>`;
 return `<span class="files"><i>${svg('doc',22)}</i><i>${svg('layers',21)}</i><i>${svg('bookOpen',23)}</i></span>`;
}
function sheetPreview() {
 return `<div class="wx-output" id="playground">
<div class="wx-output-caption"><span>${svg('doc',17)} نموذج توضيحي</span><button type="button" class="wx-show-key" aria-pressed="false" aria-controls="wx-paper" id="wx-key"><i></i>مفتاح المعلّم</button></div>
<div class="wx-template-picker" role="group" aria-label="جرّب ترتيب الترويسة">
<button type="button" class="is-active" data-wx-template="school" aria-pressed="true" aria-controls="wx-paper">مدرسية</button>
<button type="button" data-wx-template="yamal" aria-pressed="false" aria-controls="wx-paper">يا مال العز</button>
<button type="button" data-wx-template="compact" aria-pressed="false" aria-controls="wx-paper">مختصرة</button>
</div>
<div class="wx-paper-stage">
<article class="wx-paper" id="wx-paper" data-template="school" aria-label="ورقة توضيحية للترويسة">
<table class="wx-school-grid" aria-label="ترويسة مدرسية توضيحية" dir="rtl"><colgroup><col><col><col><col></colgroup><tbody>
<tr><td rowspan="5" class="wx-school-blank">المدرسة <i></i></td><td rowspan="5">بسم الله الرحمن الرحيم</td><th scope="row">المادة</th><td>العلوم</td></tr>
<tr><th scope="row">الصف</th><td>السادس الابتدائي</td></tr>
<tr><th scope="row">الفصل</th><td>الأول</td></tr>
<tr><th scope="row">العام الدراسي</th><td><i></i></td></tr>
<tr><th scope="row">الزمن</th><td>٤٠ دقيقة</td></tr>
</tbody></table>
<p class="wx-basmala">بسم الله الرحمن الرحيم</p>
<div class="wx-paper-header"><div class="wx-school-meta"><strong>اسم المدرسة</strong><span>الإدارة التعليمية</span><span>العام: ــــــــ</span></div><div class="wx-logo-place">${svg('bookOpen',25)}<span>شعار المدرسة</span></div><div class="wx-exam-meta"><span>المادة: العلوم</span><span>الصف: السادس</span><span>الزمن: ٤٠ دقيقة</span></div></div>
<div class="wx-paper-title"><span class="wx-national-label" aria-hidden="true">يا مال العز</span><strong>اختبار العلوم — الفصل الأول</strong><span><span class="wx-key-copy" hidden>مفتاح المعلّم — </span>١٠ درجات</span></div>
<div class="wx-school-student"><span>اسم الطالب <i></i></span><span>الشعبة <i></i></span><span>الجلوس <i></i></span><span>الدرجة <bdi>___ / ١٠</bdi></span></div>
<div class="wx-student-fields"><span>اسم الطالب: <i></i></span><span>الصف: <i></i></span></div>
<section class="wx-sample-q"><div class="wx-question-label"><strong>١. اختر الإجابة الصحيحة</strong><span>درجتان</span></div><p>أيّ أجزاء النبات يمتصّ الماء من التربة؟</p><div class="wx-options"><span><strong class="wx-key-copy" hidden>✓</strong><b>أ</b> الجذور</span><span><b>ب</b> الأوراق</span><span><b>ج</b> الأزهار</span></div></section>
<section class="wx-sample-q"><div class="wx-question-label"><strong>٢. فسّر بإجابتك</strong><span>٤ درجات</span></div><p>كيف تساعد الجذور النبات على النمو؟</p><p class="wx-key-copy" hidden>تمتصّ الجذور الماء والأملاح (درجتان)، وتثبّت النبات (درجتان).</p><div class="wx-answer-lines" aria-label="سطران للإجابة"><i></i><i></i></div></section>
<section class="wx-sample-q wx-sample-q-last"><div class="wx-question-label"><strong>٣. رتّب مراحل النمو</strong><span>٤ درجات</span></div><p>رقّم المراحل من ١ إلى ٣ بدءًا بالأولى.</p><div class="wx-order-boxes"><span>بادرة <i><b class="wx-key-copy" hidden>٢</b></i></span><span>نبات مكتمل <i><b class="wx-key-copy" hidden>٣</b></i></span><span>بذرة <i><b class="wx-key-copy" hidden>١</b></i></span></div></section>
<div class="wx-paper-foot"><span>لمعاينة التنسيق فقط</span><span>١ / ١</span></div>
</article>
</div>
<p class="wx-preview-note" id="wx-preview-note" aria-live="polite">جرّب الترويسات الثلاث. يمكنك تخصيص ترويسة مدرستك داخل المصمم.</p>
</div>`;
}
function rolePaths() {
 return `<section class="s-services" id="roles" aria-labelledby="wx-roles-h">
<div class="s-heading"><h2 id="wx-roles-h">أدوات وِساع</h2><div class="s-switch" role="group" aria-label="أدوات حسب الدور"><button type="button" class="is-active" data-wx-role="teacher" aria-pressed="true" aria-controls="wx-role-teacher">للمعلّمين</button><button type="button" data-wx-role="student" aria-pressed="false" aria-controls="wx-role-student">للطلّاب</button></div></div>
${Object.entries(ROLE_PATHS).map(([role,links])=>`<div id="wx-role-${role}" data-wx-role-panel="${role}"${role==='student'?' hidden':''}>
<div class="s-tiles">${links.map(([href,title,desc],i)=>`<a href="${href}" class="tile tile-${i}"><span class="visual" aria-hidden="true">${toolView(role,i)}</span><span class="tile-content"><strong>${title}</strong><small>${desc}</small></span><span class="go">${arrow}</span></a>`).join('')}</div>
<div class="s-more">${role==='teacher'?`<a href="/wisaa/live/host">${svg('radio',18)} ابدأ جلسة صفية</a><a href="/wisaa/tools">كل أدوات المعلّم ${arrow}</a>`:`<button class="sp-open" type="button" aria-haspopup="dialog">${svg('play',16)} جرّب درس علوم</button><a href="/wisaa/live/join">انضم إلى جلسة ${arrow}</a>`}</div>
</div>`).join('')}
<p class="wx-sr-only" id="wx-role-status" aria-live="polite">أدوات المعلم</p>
</section>`;
}
function workflow() {
 const steps=[['٠١','حدد المطلوب','المادة والصف ونوع النشاط من وصفك أو ملفك.'],['٠٢','راجع ونسّق','عدّل الأسئلة والدرجات واختر الترويسة.'],['٠٣','صدّر اختبارك','Word أو PDF أو Microsoft Forms.']];
 return `<section class="wx-workflow" id="showcase" aria-labelledby="wx-workflow-h"><div class="wx-workflow-intro"><span class="wx-eyebrow">طريقة الإعداد</span><h2 id="wx-workflow-h">ثلاث خطوات لإعداد اختبارك</h2><p>أنت تراجع الأسئلة وصحتها وملاءمتها قبل الاستخدام.</p><a class="wx-text-link" href="/wisaa/blueprint">جدول المواصفات ${svg('chevron',17)}</a></div><ol class="wx-steps">${steps.map(([n,t,d])=>`<li><span class="wx-step-number">${n}</span><div><h3>${esc(t)}</h3><p>${esc(d)}</p></div></li>`).join('')}</ol></section>`;
}
function libraryEntry(home) {
 const search=home?`<form id="wisaa-smart-search-form" class="wx-search" role="search"><label for="wisaa-smart-search-input">ابحث عن نموذج</label><div><input type="search" id="wisaa-smart-search-input" class="wisaa-input" name="q" placeholder="المادة أو الصف أو المهارة" autocomplete="off"><button type="submit" class="wx-button wx-button-primary">${svg('search',18)} بحث</button></div></form><div id="wisaa-search-filters" class="wisaa-chips" aria-live="polite"></div><div id="wisaa-search-results" class="wx-search-results"></div><div id="wisaa-resume" class="wc-resume" hidden></div>`:'';
 const sources=[
  ['/wisaa/browse','bookOpen','مكتبة عامة مراجعة','مكتبة النماذج','نماذج جاهزة حسب الصف والمادة للمعاينة والتعديل.'],
  ['/wisaa/teacher-tools#lib-card','library','أعمال حسابك الخاصة','اختباراتي','مسوداتك واختباراتك المحفوظة بإصداراتها.'],
  ['/wisaa/archive','layers','أرشيف الأعوام السابقة','التجميعات والملخصات','نماذج وملخصات مفهرسة بالعام والمصدر.'],
 ];
 const links=[['/wisaa/category/nafes','target','نماذج نافس'],['/wisaa/category/qiyas/professional-license','briefcase','الرخصة المهنية']];
 return `<section id="explore" class="s-explore" aria-labelledby="wx-library-h"><div class="s-index"><h2 id="wx-library-h">مكتبة الاختبارات</h2><p>اختر من النماذج العامة أو افتح اختباراتك أو تصفّح تجميعات الأعوام السابقة.</p>${search}</div><div class="ws-lib-trio" aria-label="مصادر النماذج">${sources.map(([h,i,k,t,d])=>`<a class="ws-lib-card" href="${h}"><span class="ws-lib-kicker">${svg(i,16)} ${k}</span><strong>${t}</strong><small>${d}</small></a>`).join('')}</div><nav class="wx-library-links" aria-label="مسارات التدريب">${links.map(([h,i,t])=>`<a href="${h}">${svg(i,20)}${t}${arrow}</a>`).join('')}</nav></section>`;
}
function demoPaper(){
 return `<div id="folio" role="group" aria-label="جرّب سؤالًا توضيحيًا"><div class="s-depth"><div class="s-page"><div class="s-letter"><span>${mark('folio')}<b>وِساع</b></span><span class="s-example">عينة توضيحية</span></div><div class="s-brief"><b id="s-grade">اختبار العلوم</b><p id="s-spec">الصف الخامس الابتدائي — ١٠ أسئلة</p><div class="s-question"><b>١</b><strong id="s-q">ما العملية التي تحوّل الماء السائل إلى بخار؟</strong></div><div id="s-choices">${['التكثّف','التبخّر','التجمّد'].map((o,i)=>`<span><i>${'أبج'[i]}</i><b>${o}</b></span>`).join('')}</div><div id="s-draft" hidden></div></div><div class="s-paper-footer"><span id="s-solution" aria-live="polite" aria-atomic="true">تجربة سؤال</span><button type="button" id="folio-key" aria-pressed="false">${svg('check',17)} <span>أظهر الإجابة</span></button></div></div></div></div>`;
}
export function renderStartExperience({home=false}={}) {
 return `<div class="wx-start aura" data-wx-start>
<nav class="ws-desk" aria-label="خدمات وِساع">
<a href="/wisaa/create" class="is-primary">${svg('clipboard',20)}<span>الاختبارات</span></a>
<a href="/wisaa/analytics">${svg('chart',20)}<span>تحليل النتائج</span></a>
<a href="/wisaa/archive#mode=exam&amp;type=all">${svg('layers',20)}<span>التجميعات</span></a>
<a href="/wisaa/archive#mode=summary&amp;type=all">${svg('bookOpen',20)}<span>الملخصات</span></a>
<a href="/wisaa/reports" class="ws-desk-secondary">${svg('doc',19)}<span>التقارير</span></a>
</nav>
<section class="au-hero" aria-labelledby="wx-h1">
<div class="s-main">
<div class="au-meta"><span>${svg('spark',16)} منصة التقويم والاختبارات السعودية</span></div>
<h1 id="wx-h1">صمّم اختبارك <span>بكلماتك.</span></h1>
<p>ابدأ بوصفك أو ملفك أو نموذج جاهز، راجع الأسئلة، ثم صدّر <bdi dir="ltr">Word</bdi> أو <bdi dir="ltr">PDF</bdi> أو <bdi dir="ltr">Microsoft Forms</bdi> أو <bdi dir="ltr">Google Forms</bdi>.</p>
<form class="au-form" action="/wisaa/create">
<textarea id="au-brief" rows="2" aria-label="وصف الاختبار" maxlength="500" placeholder="مثال: اختبار علوم للصف الخامس من ١٠ أسئلة"></textarea>
<div class="au-bar"><a class="s-models" href="/wisaa/create#upload">${svg('camera',18)} من ملف أو صورة</a><button type="submit"><span>أنشئ اختبارًا</span> ${arrow}</button></div>
<span class="au-alert" role="status" hidden></span>
</form>
<div class="ws-path" role="group" aria-label="طرق إنشاء الاختبار">
<button type="button" class="ws-mode-btn is-active" data-ws-mode="prompt">${svg('spark',16)}بوصفك</button>
<a href="/wisaa/browse">${svg('bookOpen',16)}من نموذج</a>
<a href="/wisaa/create#manual">${svg('plus',16)}يدويًا</a>
<a href="/wisaa/teacher-tools#lib-card" class="ws-my-exams">${svg('library',16)}اختباراتي</a>
</div>
<div id="ws-resume-draft" class="ws-resume-strip" hidden><div class="ws-resume-copy"><strong id="ws-resume-title"></strong><small id="ws-resume-scope"></small></div><a href="/wisaa/create" class="ws-resume-go">استئناف التحرير ${arrow}</a></div>
<div class="ws-audience-strip" role="navigation" aria-label="دخول الطالب وولي الأمر">
<a class="ws-learner" href="/wisaa/exam">${svg('target',18)}<span><b>دخول الطالب برمز</b></span> ${arrow}</a>
<a class="ws-parent-link" href="/wisaa/family">${svg('users',18)}<span><b>دخول ولي الأمر</b> · مراجعة سريعة</span> ${arrow}</a>
</div>
<div class="au-presets" role="group" aria-label="أمثلة للتجربة"><span class="demo16">جرّب مثالًا</span>${['علوم خامس','رياضيات ثالث متوسط','لغتي رابع'].map((t,i)=>`<button type="button" aria-pressed="false" data-brief="${i}"><i aria-hidden="true"></i>${t}</button>`).join('')}</div>
</div>
${demoPaper()}
</section>
<div class="au-space">
${rolePaths()}
<dialog class="sp-lab" aria-labelledby="sp-title"><div class="sp-head"><strong>علوم سادس — الفصل الثاني</strong><button type="button" aria-label="إغلاق" class="sp-close">×</button></div><div class="sp-tabs"><span>الملخّص</span><span>جرّب بنفسك</span><span>النتيجة</span></div><img width="780" height="543" loading="lazy" decoding="async" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='780' height='543'/%3E" alt="بطارية ومصباح ومفتاح مفتوح"><div class="sp-body" aria-live="polite"><h2 id="sp-title">متى يضيء المصباح؟</h2><p></p></div><div class="sp-control"></div><a href="/wisaa/archive#mode=courses&amp;grade=6&amp;term=2&amp;subject=علوم">مراجعة علوم سادس ←</a></dialog>
<details class="ws-details" id="ws-header-demo"><summary>جرّب ترويسة الاختبار <span>عينة مستقلة — علوم سادس</span></summary>${workflow()}${sheetPreview()}</details>
${libraryEntry(home)}
<section class="au-end"><div><h2>هل لديك رمز اختبار؟</h2><p>استخدم الرمز الذي شاركه معك المعلّم، أو ابدأ بإعداد اختبار جديد.</p></div><div class="au-end-actions"><a href="/wisaa/exam">ادخل بالرمز ${svg('chevron',18)}</a><a class="au-end-create" href="/wisaa/create">أنشئ اختبارًا</a></div></section>
</div>
</div>`;
}
export function renderHomeV12() {
 return appLayout({
  active:'/wisaa/home',title:'الرئيسية',page:'hub',context:'teacher',
  description:'ابدأ بإنشاء اختبار ومراجعة أسئلته وتنسيق ورقته، أو اختر مسار المكتبة والتدريب في وِساع.',
  canonicalPath:'/wisaa/home',styles:['/wisaa/site-landing.css'],
  scripts:['/wisaa/site-client.js'],noSidebar:true,mainClass:'wx-home-main',
  body:renderStartExperience({home:true}),
 });
}
