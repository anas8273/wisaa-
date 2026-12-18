import {withUnifiedShell} from './nafs-shell.mjs';

const contactMail = 'mailto:upgrade.sa.academic@gmail.com?subject=';
const waTeacher = contactMail + encodeURIComponent('طلب تفعيل باقة المعلم — منصة نافس');
const waSchool = contactMail + encodeURIComponent('طلب عرض وتفعيل باقة المدرسة — منصة نافس');
const waFamily = contactMail + encodeURIComponent('الاستفسار عن باقة الأسرة — منصة نافس');

export const subscribePage = withUnifiedShell(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
 <meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1">
 <title>الباقات ومزايا الاشتراك | منصة نافس</title>
 <meta name="description" content="قارن بين المزايا المجانية في منصة نافس ومزايا اشتراك المعلم وباقة المدرسة وباقة الأسرة وفق إطار نافس ٢٠٢٦.">
 <link rel="icon" href="/brand/nafs-symbol.svg" type="image/svg+xml">
 <link rel="stylesheet" href="/subscribe.css?v=2">
</head>
<body>
 <main id="main-content" class="sub-main" tabindex="-1">
  <section class="sub-hero" aria-labelledby="sub-title">
   <span class="sub-kicker">شفافية كاملة · تفعيل مرن بلا خصم تلقائي · إطار نافس ٢٠٢٦</span>
   <h1 id="sub-title">باقات نافس للمعلمين والمدارس والأسر</h1>
   <p class="sub-lead">التدريب التفاعلي وتفسير الخيارات وطباعة ورقة الطالب A4 متاحة مجانًا للجميع دون تسجيل. تفتح الباقات المدفوعة أدوات المتابعة الصفية، وتصحيح الاختبارات بالروابط وQR، وبنك الأسئلة الخاص، ولوحة جاهزية المدرسة وملف نافس المدرسي الكامل.</p>
   <div class="sub-hero-actions">
    <a class="sub-btn sub-btn-primary" href="/activation">لديّ رمز تفعيل المعلم</a>
    <a class="sub-btn sub-btn-secondary" href="${waSchool}">طلب تفعيل مدرسة عبر الدعم</a>
    <a class="sub-btn sub-btn-ghost" href="/create-test">جرّب إعداد اختبار A4 مجانًا</a>
   </div>
  </section>

  <section aria-labelledby="sub-tiers-title">
   <div class="sub-section-head">
    <h2 id="sub-tiers-title">اختر الباقة المناسبة لدورك</h2>
    <p>مدد مرنة (٣٠ / ٩٠ / ١٨٠ يومًا أو فصل دراسي كامل) ومقاعد مدرسية من ٥ إلى ٥٠ معلمًا، بتفعيل مباشر دون أي سحب مالي تلقائي.</p>
   </div>

   <div class="sub-grid">
    <article class="sub-card sub-card-featured" aria-labelledby="tier-teacher">
     <div class="sub-card-head">
      <span class="sub-tag sub-tag-teal">الأكثر طلبًا للمعلمين</span>
      <h3 id="tier-teacher">باقة المعلم</h3>
      <p><strong>تفعيل فوري برمز · ٣٠ أو ٩٠ أو ١٨٠ يومًا</strong> — اختصر ساعات الإعداد والتصحيح الأسبوعي.</p>
     </div>
     <ul class="sub-check-list">
      <li>إنشاء روابط اختبارات وتدريبات إلكترونية غير محدودة مع <strong>رمز QR ورصد فوري للدرجات</strong>.</li>
      <li>تنزيل وطباعة <strong>مفتاح الإجابة التفصيلي للمعلم</strong> وتقارير تحليل الفجوات وبطاقات النتائج.</li>
      <li><a href="/teacher-bank">بنك أسئلة المعلم الخاص</a> مع إرفاق الجداول والمعادلات والوسائط البصرية وطباعة A4.</li>
      <li><strong>المساعد الذكي للمعلم</strong> لاقتراح مسودات الاختبارات والخطط العلاجية مع معاينة الأسئلة.</li>
      <li>أوراق عمل علاجية للمجموعات وخطط متابعة أسبوعية قابلة للطباعة.</li>
     </ul>
     <div class="sub-card-foot">
      <a class="sub-btn sub-btn-primary" href="/activation">تفعيل رمز المعلم</a>
      <a class="sub-btn sub-btn-ghost" href="${waTeacher}">اطلب رمزًا عبر الدعم</a>
     </div>
    </article>

    <article class="sub-card" aria-labelledby="tier-school">
     <div class="sub-card-head">
      <span class="sub-tag sub-tag-amber">لقادة المدارس ومنسقي نافس</span>
      <h3 id="tier-school">باقة المدرسة</h3>
      <p><strong>مقاعد مرنة (٥ – ٥٠ معلمًا) · فصل دراسي أو عام كامل</strong> — حوكمة شاملة لجاهزية المدرسة.</p>
     </div>
     <ul class="sub-check-list">
      <li><a href="/school-readiness">لوحة جاهزية المدرسة</a> لمتابعة أداء الصفوف والمواد وتحديد المهارات ذات الأولوية.</li>
      <li>تكليف المعلمين بمهام تحسين ورصد الشواهد و<strong>قياس الأثر (قبل ← بعد)</strong> بالنقاط المئوية.</li>
      <li><a href="/school-readiness#school-portfolio">ملف نافس المدرسي التفاعلي (١٤ قسمًا)</a> مع حفظ سحابي للمراجعات وطباعة كتاب A4 كامل.</li>
      <li><a href="/school-plan">محلّل بطاقة نافس الرسمية وخطة الأسبوعين</a> مع الترحيل المباشر لملف نافس المدرسي.</li>
      <li>مقارنة إعادة القياس المستقلة مع حماية خصوصية الطلاب تلقائيًا.</li>
     </ul>
     <div class="sub-card-foot">
      <a class="sub-btn sub-btn-secondary" href="${waSchool}">طلب تفعيل مدرسة</a>
      <a class="sub-btn sub-btn-ghost" href="/school-readiness#school-portfolio">معاينة ملف نافس</a>
     </div>
    </article>

    <article class="sub-card" aria-labelledby="tier-family">
     <div class="sub-card-head">
      <span class="sub-tag sub-tag-green">لأولياء الأمور</span>
      <h3 id="tier-family">باقة الأسرة</h3>
      <p><strong>تفعيل فصلي ميسّر</strong> — متابعة منزلية هادئة ومنظمة لتكليفات الطالب ومهاراته.</p>
     </div>
     <ul class="sub-check-list">
      <li><a href="/family">بوابة متابعة الأسرة</a> لربط الطالب بحساب ولي الأمر عبر رمز دعوة آمن من المعلم.</li>
      <li>ملخص واضح لتسليمات آخر ٧ أيام والواجبات التي تنتظر الإنجاز.</li>
      <li>تنبيهات بالتكليفات القريبة وتقارير المهارات التي يشاركها المعلم.</li>
      <li>متابعة تقدم الطالب دون إظهار بيانات أي طالب آخر.</li>
     </ul>
     <div class="sub-card-foot">
      <a class="sub-btn sub-btn-secondary" href="${waFamily}">طلب تفعيل الأسرة</a>
      <a class="sub-btn sub-btn-ghost" href="/family">فتح بوابة الأسرة</a>
     </div>
    </article>
   </div>
  </section>

  <section class="sub-compare" aria-labelledby="sub-compare-title">
   <div class="sub-section-head">
    <h2 id="sub-compare-title">مقارنة سريعة: المجاني مقابل الباقات</h2>
    <p>كل المزايا الأساسية متاحة مجانًا لتجربتها فورًا قبل الاشتراك.</p>
   </div>
   <div class="sub-table-wrap" role="region" tabindex="0" aria-labelledby="sub-compare-title">
    <table class="sub-table">
     <thead>
      <tr>
       <th scope="col">الميزة / المخرج</th>
       <th scope="col">مجاني</th>
       <th scope="col">باقة المعلم</th>
       <th scope="col">باقة المدرسة</th>
       <th scope="col">باقة الأسرة</th>
      </tr>
     </thead>
     <tbody>
      <tr><th scope="row">التدريب التفاعلي وتفسير الخيارات</th><td>✓ متاح</td><td>✓ متاح</td><td>✓ متاح</td><td>✓ متاح</td></tr>
      <tr><th scope="row">طباعة أوراق الطالب A4 ومكتبة النماذج الموحّدة</th><td>✓ متاح</td><td>✓ متاح</td><td>✓ متاح</td><td>✓ متاح</td></tr>
      <tr><th scope="row">روابط ورموز QR للطلاب + تصحيح وتقارير فجوات</th><td>رابط تجريبي واحد</td><td>✓ غير محدود</td><td>✓ لكل المعلمين</td><td>عرض تقارير الابن</td></tr>
      <tr><th scope="row">مفتاح الإجابة التفصيلي + بنك أسئلة المعلم الخاص</th><td>—</td><td>✓ متاح</td><td>✓ لكل المعلمين</td><td>—</td></tr>
      <tr><th scope="row">المساعد الذكي للمعلم (اقتراح الاختبارات والخطط)</th><td>—</td><td>✓ متاح</td><td>✓ لكل المعلمين</td><td>—</td></tr>
      <tr><th scope="row">لوحة جاهزية المدرسة + قياس التحسن (قبل ← بعد)</th><td>—</td><td>مشاركة النتائج</td><td>✓ كامل للقائد</td><td>—</td></tr>
      <tr><th scope="row">ملف نافس المدرسي (١٤ قسمًا A4) + ترحيل خطة الأسبوعين</th><td>وضع محلي</td><td>وضع محلي</td><td>✓ مزامنة وحفظ سحابي</td><td>—</td></tr>
      <tr><th scope="row">بوابة متابعة الأسرة وربط ولي الأمر برمز آمن</th><td>—</td><td>إصدار دعوة</td><td>✓ متاح</td><td>✓ متاح</td></tr>
     </tbody>
    </table>
   </div>
  </section>

  <section class="sub-faq" aria-labelledby="sub-faq-title">
   <h2 id="sub-faq-title">أسئلة شائعة حول التفعيل والاستحقاق</h2>
   <div class="sub-faq-grid">
    <div class="sub-faq-item">
     <h3>كيف أفعّل الاشتراك خلال دقائق؟</h3>
     <p>للمعلمين: اطلب الرمز عبر <a href="https://t.me/upgrade_sa_academic" target="_blank" rel="noopener noreferrer">تيليجرام المنصة</a> أو البريد الإلكتروني ثم أدخله مباشرة في <a href="/activation">صفحة تفعيل اشتراك المعلم</a>. للمدارس والأسر: تواصل عبر البريد <a href="mailto:upgrade.sa.academic@gmail.com"><bdi dir="ltr">upgrade.sa.academic@gmail.com</bdi></a> لتفعيل مقاعد المدرسة مباشرة.</p>
    </div>
    <div class="sub-faq-item">
     <h3>هل يوجد خصم تلقائي أو التزام خفي؟</h3>
     <p>لا. جميع التفعيلات محددة المدة بالأيام وعدد المقاعد، ولا تطلب المنصة بطاقة بنكية للتجديد التلقائي، وتبقى بياناتك وتقاريرك محفوظة.</p>
    </div>
    <div class="sub-faq-item">
     <h3>هل تمثل مؤشرات المنصة درجة اختبار نافس الوطني؟</h3>
     <p>لا. منصة نافس للتدريب والاختبارات مبادرة تدريبية مستقلة؛ جميع المؤشرات ونسب التحسن تقيس أداء التدريب الصفي الداخلي لمساعدة المعلم والمدرسة على سد الفجوات قبل الاختبار الوطني.</p>
    </div>
   </div>
  </section>
 </main>
</body>
</html>`, {
 header: {active: '/subscribe', mode: 'public', skipTarget: '#main-content', navLabel: 'التنقل الرئيسي'},
 footer: true,
});
