# دليل التسليم الشامل — منصة «وِساع» (`v5.0`)

> **حالة المستودع (`main`):** جاهز برمجيًا وهندسيًا وأمنيًا بنسبة **100%** (اجتاز **13/13** بوابة تحقق بعد مراجعة متعددة الوكلاء بـ 8 وكلاء متخصصين).
> **المستودع الرسمي المستقل:** https://github.com/anas8273/wisaa- (الفرع الرئيسي: `main`).

---

## 1. ما هي منصة «وِساع»؟

**«وِساع»** منصة تعليمية سعودية متكاملة للمعلمين والمدارس والأسر، مبنية فوق حزمة Cloudflare Workers + D1 + Static Assets (`Swiss-Saudi Couture`، تخطيط عربي كامل `dir="rtl" lang="ar"`، خط `Sakkal Majalla` / `Traditional Arabic` في Word وطباعة A4)، وتضم:

- **مكتبة وبنك اختبارات وأنشطة (`/wisaa/browse`)**: 326 نموذجًا عبر المراحل والصفوف الـ 12 مع محرك بحث عربي موحّد وتطبيع دقيق للهمزات والسوابق والمواد والموضوعات.
- **معالج إنشاء الاختبارات وجدول المواصفات (`/wisaa/create`, `/wisaa/blueprint`)**: توليد اختبارات وتوزيع بلوم، وتصدير **A4 طباعة** و**Word (`.docx`)** و**Excel (`.xlsx`)** و**ZIP** و**نماذج Forms**.
- **نظام التصحيح الضوئي OMR (`/wisaa/omr`)**: أوراق تظليل A4 (1-up و2-up أفقي) مع مسح بالكاميرا (`0` أخطاء واثقة، `19/19 PASS`).
- **الشهادات والخطط العلاجية و«تميّز» والمبادرات الصوتية (`/wisaa/certificates`, `/wisaa/initiatives`, `/wisaa/wordlab`, `/wisaa/school`)**: 200 شهادة بدفعة واحدة مع دعم التاريخ الهجري والميلادي، 12 مقطعًا صوتيًا MP3 للمبادرات، ودورة الاعتماد المدرسي والأسري.
- **نواة «نافس» المعزولة**: محفوظة في 14 وحدة مجمّدة مطابقة بالبايت دون أي تعديل (`FROZEN_DIFF_LEN = 0`).

---

## 2. خريطة المستودع

| المسار | الدور |
|---|---|
| `project/cloudflare/published81/wisaa/` | الشيفرة الأساسية لمنصة وِساع (API، صفحات، بحث عربي، DOCX/OMR/شهادات، CSS/JS، أصول صوتية وبصرية) |
| `project/cloudflare/published81/modules/` | 14 وحدة أساسية مجمّدة لـ «نافس» ومختومة بالبصمات في `module-manifest.json` — **يُمنع تعديلها** |
| `project/cloudflare/migrations/` | ترحيلات D1 الإنتاجية (`0001..0014`، آخرها `0012..0014` لجداول وِساع — إجمالي 72 جدولًا) |
| `project/drizzle/` | ترحيلات المعاينة الخاصة (`0000..0009` ببادئة `review81_`) |
| `project/static-snapshot/` | لقطة الأصول الثابتة الموثّقة بالبصمات (بما فيها ملفات PDF الأربعة للمناهج) |
| `project/scripts/` | سكربتات البناء (`build-public81-draft.mjs`, `build-review-site.mjs`) وبوابات التحقق الـ 13 |
| `project/docs/wisaa/` | التوثيق المرجعي (الهوية، التشغيل، النموذج التجاري، القرارات، التغطية، وإيصالات `.json` في `evidence/`) |

> **ملاحظة حول الملفات غير الموجودة في `main`:** استُبعدت مجلدات الأرشيف التاريخي الثقيل لمشروع «نافس» السابق (`handoff/`, `project/docs/nafes-audit/`, `project/docs/quality/`, واللقطات/الـ ZIP الكبيرة) للحفاظ على مستودع إنتاجي خفيف ونظيف، بينما تبقى محفوظة محليًا على فرع الأرشيف `archive-full-history`. لا تحاول البحث عنها عند تطوير «وِساع».

---

## 3. الثوابت الهندسية الصارمة (يُمنع كسرها في أي تعديل)

1. **ميزانية حجم Cloudflare Worker:** يجب أن يبقى `dist/public-draft/worker.js` مضغوطًا (`gzip -9`) **أقل من `2.75 MiB`** (الحالي: **`2.7196 MiB`** / `2,851,657 B`، وسقف Cloudflare هو `2.92 MiB`).
2. **تجميد وحدات «نافس» الـ 14:** يجب أن تظل ملفات `project/cloudflare/published81/modules/` مطابقة بالبايت لـ `module-manifest.json` (`FROZEN_DIFF_LEN = 0`).
3. **إحداثية OMR الثابتة:** الإبقاء على `studentY0 = 72` في `omr-sheet.mjs` لضمان نجاح `check-wisaa-omr.mjs` (`19/19`).
4. **ميزانية المبادرات الصوتية:** الحجم المضغوط المشترك لملفات المبادرات يجب أن يبقى **أقل من `48 KiB`** (الحالي: `47.9 KiB`).
5. **أمان CSP والتصدير:**
   - يمنع تمامًا `<script>` مضمّن أو `eval` أو `innerHTML` مع مدخلات غير موثوقة.
   - يمنع جلب أي SVG خارجي أو عبر `//` أو `..` في `docx-export.mjs` و`feature-create.mjs`.
   - يمنع استخدام تعابير نمطية عرضة لـ ReDoS في `doc-math-qr.mjs`.
   - يمنع تفعيل `WISAA_TEST_CLOCK` في أي بيئة مستضافة.
6. **عزل الهوية والطباعة:** صفر ترويسات ثابتة لـ `وزارة التعليم` في أوراق الطباعة؛ ويجب الحفاظ على تباين `@media print` ونسخة الكاش `ASSET_VER` / `CACHE_NAME` (`20261218a` أو أحدث عند تعديل أصول المتصفح).
7. **حماية الأسرار:** يُمنع كتابة أي مفتاح API أو سر في الشيفرة أو المستندات أو `.env` المتتبّعة. تُدار مفاتيح `GEMINI_API_KEY` و`GEMINI_API_KEY_2` و`GEMINI_API_KEY_3` (مع التبديل التلقائي عند `429` / `400 API_KEY_INVALID`) عبر Cloudflare Secrets أو متغيرات البيئة فقط.

---

## 4. أوامر البناء والتشغيل والتحقق

جميع الأوامر تُنفّذ من داخل مجلد `project/` باستخدام **Node.js `>= 22.13.0`**:

```bash
cd project
npm ci
node scripts/build-public81-draft.mjs --static-snapshot static-snapshot
```

### تشغيل المعاينة المحلية:
```bash
node scripts/dev-public81-draft.mjs --no-build --host 127.0.0.1 --port 8787 --teacher-qa --plan-qa
```
ثم افتح `http://127.0.0.1:8787/wisaa` (ولحسابات الاختبار المحلية: `http://127.0.0.1:8787/qa-teacher.html`).

### بوابات التحقق المتوافقة مع Linux (مثالية لـ ChatGPT Online / Codex / CI):
```bash
node scripts/check-wisaa-platform.mjs
node scripts/check-wisaa-question-types.mjs
node scripts/check-wisaa-initiatives-audio.mjs
node scripts/check-wisaa-omr.mjs
node scripts/check-wisaa-complete.mjs
node scripts/check-wisaa-phase4.mjs
node scripts/check-wisaa-rc-ops.mjs
node scripts/check-wisaa-integration.mjs
node scripts/rehearse-wisaa-release-recovery.mjs
```

### بوابات إضافية تتطلب متصفح Chrome أو Windows + Microsoft Word:
- `node scripts/check-wisaa-browser-e2e.mjs` (34/34 — Chrome CDP)
- `node scripts/capture-wisaa-visual.mjs <URL> --strict` (183/183 — Chrome CDP)
- `node scripts/check-wisaa-documents.mjs` (11/11 — يتطلب Windows + Microsoft Word 16 COM + Chrome)

---

## 5. قائمة الإطلاق التجاري العام (`EB-01..EB-07`)

كل ما يخص البرمجيات والأمان والبحث والمخرجات مكتمل 100%. البنود التشغيلية/القانونية الخارجية للإطلاق العام:

1. **`EB-01` — النطاق والهوية التواصلية:** حجز النطاق الرسمي (مثل `wisaa.sa`) وربط DNS وبريد وواتساب أعمال رسمي.
2. **`EB-02` — النشر على Cloudflare Workers:** نشر `dist/public-draft` وقاعدة `D1` (مع تفعيل `D1 Time Travel` والمراقبة والتنبيهات) وضبط `WISAA_PUBLIC_ORIGIN` و`CLASSROOM_ORIGIN`.
3. **`EB-03` — اعتماد Google OAuth الإنتاجي:** إعداد `GOOGLE_CLIENT_ID` و`GOOGLE_CLIENT_SECRET` المرتبطَين بالنطاق الرسمي.
4. **`EB-04` — أسرار Gemini API في Cloudflare Secrets:** ضبط `GEMINI_API_KEY` و`GEMINI_API_KEY_2` و`GEMINI_API_KEY_3` كـ Cloudflare Secrets.
5. **`EB-05` — بوابة الدفع السعودية:** ربط `مدى / Apple Pay` (`Moyasar` أو `HyperPay`) واعتماد تسعير الباقات.
6. **`EB-06` — الاعتماد القانوني (`PDPL`):** مراجعة واعتماد سياسة الخصوصية والشروط باسم الكيان التجاري السعودي.
7. **`EB-07` — التحكيم التربوي والتجربة الميدانية:** اعتماد عينات البنك عبر `/wisaa/review` وتجربة طباعة ورقة OMR ومسحها فعليًا على طابعة وهاتف حقيقيين.
