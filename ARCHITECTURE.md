# المعمارية الهندسية — منصة «وِساع» (`v6`) (`ARCHITECTURE.md`)

## 1. نظرة عامة على البنية التقنية

منصة **«وِساع»** مبنية فوق حزمة **Cloudflare Workers + Cloudflare D1 (SQLite) + Workers Static Assets** بدون أطر عمل ثقيلة في الواجهة (Pure ESM + Semantic HTML5 + Vanilla CSS Tokens + Web Components/Dialogs)، مع تصميم عربي كامل (`dir="rtl" lang="ar"`) ومعمارية تفصل بين:

1. **نواة «نافس» المجمّدة (`project/cloudflare/published81/modules/`):**
   - 14 وحدة مجمّدة محمية ببصمات SHA-256 في `module-manifest.json` (`FROZEN_DIFF_LEN = 0`).
   - تُحفظ بالبايت تمامًا لضمان عدم التراجع في الوظائف الأصلية.
2. **حزمة «وِساع» الخادمية داخل Worker (`project/cloudflare/published81/wisaa/*.mjs`):**
   - تُجمع بواسطة `scripts/build-public81-draft.mjs` داخل `dist/public-draft/worker.js` تحت سقف صارم `<= 2.75 MiB` بعد الضغط (`gzip -9`) مقابل حد Cloudflare البالغ `2.92 MiB`.
3. **أصول المتصفح المفصولة (`WISAA_OFFLOADED_ASSETS`):**
   - تُخدّم مباشرة عبر ربط `env.ASSETS` (ملفات JS/CSS الخاصة بمعالج الإنشاء، الطباعة، الكليشة، بطاقة المشاركة، نظام التصميم، وملفات الصوت MP3 الـ 12 للمبادرات) بحيث تضيف **0 بايت** إلى حجم `worker.js`.
   - يُدار إبطال الكاش الموحد عبر `ASSET_VER` / `CACHE_NAME` عبر `wisaa-shell.mjs` و`wisaa-sw.js` و`feature-create.mjs` و`omr-sheet.mjs` و`wisaa-api.js`.

---

## 2. فصل إصدار المحتوى عن إصدار الإخراج الطباعي (Architectural Invariant)

لتفادي فقد قرارات المعلم أو إعادة التوليد عند تبديل القالب الطباعي، تعتمد المنصة نموذجًا ثنائي المعرّفات:

- **`content_version_id` (إصدار المحتوى المعتمد):**
  - يُثبّت البنود، البدائل، الدرجات، الأوزان، القطع، الرسوم، ومفتاح الإجابة.
  - أي تعديل على سؤال أو وزنه يفتح مسودة محتوى جديدة ويُلغي اعتماد النسخة المعدلة لحين إعادة المراجعة.
- **`render_job_id` (عملية الإخراج الطباعي):**
  - يرتبط بمعرّف المحتوى المعتمد + القالب (`detailed` 5A/5AK أو `compact`) + الخط + الهوامش + صيغة التذكير/التأنيث المستقلة للطالب والمعلم (`studentGender`, `staffGender`) + نوع المستفيد (`student` مقابل `teacher_key`) + صيغة الملف (`docx` / `pdf` / `omr`).
  - تبديل القالب بين «المفصّل» و«المختصر» لا يغيّر الأسئلة أو المفاتيح ولا يستدعي الذكاء الاصطناعي مجددًا.

---

## 3. خريطة الوحدات الرئيسية (`project/cloudflare/published81/wisaa/`)

| المجال | الملفات المحورية | المسؤولية |
|---|---|---|
| **النواة والتوجيه والغلاف** | `wisaa-app-router.mjs`, `wisaa-shell.mjs`, `wisaa-http.mjs`, `wisaa-pages.mjs`, `wisaa-entitlements.mjs` | التوجيه تحت `/wisaa/*`، سياسات CSP، التحقق من الجلسات والباقات، الحماية ضد CSRF (`Origin`/`Sec-Fetch-Site`) |
| **البحث والبنك والتغطية** | `wisaa-search-engine.mjs`, `catalog-data.mjs`, `catalog-expanded.mjs`, `catalog-lib.mjs`, `catalog-api.mjs`, `content-engine.mjs` | محرك بحث عربي صارم (`parseTeacherIntent`)، التطبيع العربي، 11 عائلة اختبار سعودية، 6 مسارات ثانوية، واجهة `/api/wisaa/coverage` الصادقة |
| **الاختبارات والذكاء الاصطناعي والتحرير الطبيعي** | `wisaa-assessments.mjs`, `wisaa-workflow.mjs`, `feature-create.mjs`, `feature-blueprint.mjs`, `wisaa-api.js`, `create-wizard.js` | إنشاء الاختبارات (الطلب المباشر والذكي واليدوي)، 25 نوع سؤال، المحرر الطبيعي (14 أمرًا + تراجع + فض غموض)، حكم التكافؤ A/B، حجر المراجع، ومؤقت الخادم بمهلة 15 ثانية |
| **الكليشة والطباعة وWord وPDF وOMR** | `docx-export.mjs`, `create-paper.js`, `create-print.js`, `create-print.css`, `omr-sheet.mjs`, `omr-image.mjs`, `doc-math-qr.mjs`, `zip.mjs` | القالبان (`detailed` 5A/5AK بدقة `±2mm` و`compact`)، وسم «للمعلم فقط» في الفراغ الآمن، تحديث حقول Word، قياس الصفحات الفعلي، حقيبة المدرسة PDF برموز QR مستقلة، وأوراق OMR (`studentY0 = 72`) |
| **Forms والاستيراد** | `wisaa-forms-bridge.mjs`, `wisaa-imports.mjs`, `xlsx-reader.mjs` | جسر Microsoft Forms Quick Import (`<= 10 MB`) مع تقرير الفجوات قبل التصدير، مولّد Google Forms Apps Script (`.gs`)، استيراد CSV بالدرجات الكسرية وكشف التكرار وانجراف الترتيب |
| **التصحيح والتحليلات والتقارير** | `grading-engine.mjs`, `analytics-engine.mjs`, `wisaa-reports.mjs`, `wisaa-school-lifecycle.mjs`, `wisaa-family.mjs` | التصحيح الآلي واليدوي بالكسور وسجل المراجعة، التحليل المهاري (>200 طالب / 500 صف)، مطابقة القبلي والبعدي بمعرف الطالب، والخطط العلاجية والإثرائية |
| **الشهادات والمبادرات ومختبر اللغة** | `certificates.mjs`, `feature-initiatives.mjs`, `audio-studio.mjs`, `wordlab-*.mjs` | دفعات 200 شهادة هجري/ميلادي، المبادرات الصوتية (ميزانية `< 48 KiB` gzip + 12 ملف MP3)، ومختبر الكتابة واللغة |

---

## 4. طبقة البيانات والترحيلات (Cloudflare D1)

- **ترحيلات الإنتاج (`project/cloudflare/migrations/`):** 15 ترحيلًا إضافيًا غير هدّام (`0001_content_review.sql` .. `0015_wisaa_exam_sessions.sql`)؛ أحدثها `0015_wisaa_exam_sessions.sql` لجلسات الاختبار والاستعادة وإصدارات الإخراج والربط المركب لنتائج القنوات الخارجية.
- **ترحيلات المعاينة الخاصة (`project/drizzle/`):** `0000..0009` ببادئة معزولة `review81_`.
- **الاستعادة والتراجع:** جميع ترحيلات وِساع تستخدم `CREATE TABLE/INDEX IF NOT EXISTS` مما يتيح تراجع التطبيق دون فقد بيانات (`dataLoss = 0`).

---

## 5. حدود الأمان والخصوصية المعمارية

- **CSP صارمة:** لا `<script>` مضمّن، لا `eval`، لا `innerHTML` لمدخلات غير موثوقة، ولا جلب SVG عبر روابط خارجية أو `//` أو `..`.
- **عزل مفاتيح الإجابة والتكييفات:** لا تُرسل الإجابات الصحيحة أو `rubric` في JSON الطالب أو تخزين المتصفح، ولا تُكشف تشخيصات التكييف.
- **عزل المدارس والأدوار:** التحقق من نطاق المدرسة وصلاحية العضوية في كل طلب مع إلغاء فوري (`403`)، ولوحة إشراف المنصة خالية تمامًا من PII.
- **حماية الأسرار:** عدم تضمين أي مفتاح API أو سر OAuth في الكود؛ وتدوير تلقائي لمفاتيح Gemini من متغيرات البيئة فقط.
- **منع `WISAA_TEST_CLOCK` في الاستضافة:** مفحوص آليًا لمنع التلاعب بالزمن في البيئات المستضافة.
