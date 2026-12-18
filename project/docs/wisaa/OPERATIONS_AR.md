# تشغيل وِساع محليًا وإعداده والترحيل والاستعادة — مرشح الإطلاق (5 ديسمبر 2026)

> **دليل الترقية والتراجع والاستعادة التفصيلي بالإيصال الآلي:** [RELEASE_RECOVERY_RUNBOOK_AR.md](evidence/rc-20261204/RELEASE_RECOVERY_RUNBOOK_AR.md) · [release-recovery-rehearsal.json](evidence/rc-20261204/release-recovery-rehearsal.json).

## 1. البيئة الفعلية وسلسلة البناء
- **العامل:** Cloudflare Workers (`compatibility_date 2026-05-22`, `nodejs_compat`)، قاعدة `D1` بالربط `DB`، أصول ثابتة بالربط `ASSETS` (تضم **649** أصلًا منها 565 أصل نافس ثابت غير معدّل + 12 ملف MP3 صوتي تحت `assets/wisaa-audio/` دون زيادة حجم `worker.js`).
- **مساحة العمل النشطة:** `C:\Users\ANAS\Downloads\NAFES\wisaa-wip\project` على الفرع `wip/wisaa-20261130` (مع بقاء `nafes-next` والموقع العام `https://upgrade-nafes.top/` دون أي مساس).
- **أوامر البناء القياسية:**
  ```powershell
  cd C:\Users\ANAS\Downloads\NAFES\wisaa-wip\project
  npm run build
  node scripts/build-public81-draft.mjs --static-snapshot static-snapshot
  ```
- **حالة الإطلاق الفعلية:** محلي فقط (`publicDeployment: false`, `gitPushed: false`).

## 2. التشغيل والمعاينة المحلية الآمنة
```powershell
node scripts/dev-public81-draft.mjs --no-build --host 127.0.0.1 --port 8787 --teacher-qa --plan-qa
```
- افتح `http://127.0.0.1:8787/wisaa` أو `http://127.0.0.1:8787/wisaa/home`.
- للدخول بأدوار محلية اصطناعية: `http://127.0.0.1:8787/qa-teacher.html` (معلم / قائد مدرسة / مشرف / طالب) ثم عُد إلى `/wisaa`.
- يدعم خادم المعاينة المحلي الآن أنواع MIME الصوتية (`.mp3/.ogg/.webm/.wav/.m4a`)، والترويسات المشروطة `ETag / 304 Not Modified` على الأصول الثابتة، وتوجيهًا نظيفًا `302` لتوحيد عنوان الحلقة المحلية عند التشغيل على `0.0.0.0` (مع الإبقاء على `404` للطلبات غير المحلية).

## 3. حزم التحقق المعتمدة (15 حزمة محلية — 100% PASS)

| الأمر | ما يثبته | نوع الدليل |
|---|---|---|
| `node scripts/rehearse-wisaa-release-recovery.mjs` | تمرين القسم 6 الكامل: تثبيت نظيف (`14` إنتاج + `10` مراجعة)، ترقية على قاعدة مملوءة، تراجع تطبيق (`RTO 116 ms`)، استعادة تلف قاعدة (`RTO 4.45s`، `dataLoss=0`)، تعافي فشل سير العمل + `503`، أداء 200 شهادة (`115ms` DOCX / `497ms` ZIP)، والاستحقاقات (`7/7`) | خادم محلي معزول (Miniflare + SQLite D1) |
| `node scripts/capture-wisaa-visual.mjs http://127.0.0.1:8796 --strict` | `142/142` (`44` صفحة × `3` مقاسات + `10` وضع داكن WCAG شاملة `/wisaa/initiatives` والمبادرتين، `0` فائض، `0` أخطاء) | Chrome CDP حقيقي |
| `node scripts/check-wisaa-browser-e2e.mjs` | `22/22` رحلة تفاعلية كاملة شاملة `E2E-04b` التصحيح اليدوي، `E2E-09h` التحكيم واستماع STEP، و`E2E-09i` المبادرات التفاعلية والصوت والاستئناف وتقرير بلا اختبار | Chrome CDP حقيقي |
| `node scripts/capture-initiative-audio-proof.mjs` | التقاط حي غير مكتوم لصوت المبادرتين في Chrome (`AudioContext` + `.wav`/`.mp4` + استئناف بملف متصفح جديد + حجب التشغيل التلقائي) | Chrome صوتي حي + `ffmpeg`/`faster-whisper` |
| `node scripts/check-wisaa-rc-ops.mjs` | `9/9`: مدرستان × 5 أدوار، لوحة المشرف الخالية من PII والعدّادات الحية، اقتران النموذج بالمفتاح (`UX-A`)، نقل المهارة المفقودة لتدخل (`UX-B`)، المقامات المختلطة، حصانة D1 ضد حد 50 بايت (`UUID` وبحث عربي)، وإلغاء العضوية الفوري (`403`) | Miniflare + D1 حقيقي |
| `node scripts/check-wisaa-initiatives-audio.mjs` | `7/7`: المبادرتان، الـ12 ملف MP3، نقاط الحفظ والاستئناف في D1، وتقرير المبادرة دون اختبار | Miniflare + D1 + static assets |
| `node scripts/check-wisaa-documents.mjs` | `11/11`: XLSX، ZIP، DOCX، 200 شهادة، فتح وتصدير PDF عبر Microsoft Word 16 COM وChrome PDF | Word 16 + Chrome حقيقيان |
| `node scripts/check-wisaa-question-types.mjs` | `34/34`: الأنواع الـ25، ثبات المفاتيح في 4 نماذج، ومصفوفة التغطية | محركات |
| `node scripts/check-wisaa-omr.mjs` | `18/18` سيناريو صور OMR اصطناعية + 10 فحوص فك PNG (`0` خطأ واثق) | محركات + صور اصطناعية |
| `node scripts/check-wisaa-platform.mjs` | محركات الحساب والدرجات والهوية ومختبر اللغة | محركات |
| `node scripts/check-wisaa-integration.mjs` | `28/28`: الهوية، العزل، الديمومة، التقارير، العمليات، الجلسات الحية، التعلم، الاستيراد، OMR، الشهادات، CSP | Miniflare + D1 |
| `node scripts/check-wisaa-complete.mjs` | `17/17`: المكتبة، أدوات المعلم، بنك الأسئلة، Forms، الكتابة، الاستحقاقات، المزامنة دون اتصال، و`R3-FIX-01..12` | Miniflare + D1 |
| `node scripts/check-wisaa-phase4.mjs` | `9/9`: العينة الجزئية `1/30` ولقطات `v1/v2`، إصدارات السؤال وإعادة المفتاح، بطاقات الكاميرا، الجلسة الحية، الخطة، التقارير، الأسرة، ودورة المدرسة | Miniflare + D1 |
| `node scripts/check-public81-private.mjs` | `13/13`: محول المعاينة الخاصة وربط الكوكيز بـ`user_key` | Miniflare + D1 |
| `node scripts/check-local-teacher-qa.mjs` | `8/8`: أمن بوابة الاختبار المحلية واستبعادها التام من حزم البناء | اختبارات وحدة/أمن |
| `node scripts/check-release.mjs` | `86/86` مجموعة عدم التراجع الكاملة لنافس مع `inputsUnchanged: true` وحفظ `14/14` وحدة مجمّدة | حزمة نافس المرجعية |

## 4. الترحيل والتراجع والاستعادة
- **ترحيلات الإنتاج (14 ملفًا في `cloudflare/migrations/`):** `0001..0014` (تشمل `0012_wisaa_platform.sql`, `0013_wisaa_expansion.sql`, `0014_wisaa_lifecycle.sql` بإجمالي **72 جدولًا** — جميع ترحيلات وِساع إضافية غير هدّامة `CREATE TABLE/INDEX IF NOT EXISTS`).
- **ترحيلات المعاينة الخاصة (10 ملفات في `drizzle/`):** `0000..0009` (آخرها `0009_review81_wisaa_lifecycle.sql` بإجمالي **74 جدولًا** ببادئة `review81_`).
- **التراجع البرمجي (App Rollback):** غير هدّام (`wrangler rollback <PREV_VERSION_ID>` مع بقاء جداول وِساع ساكنة + سكربت `cloudflare/migrations/rollback/rollback-activation-account-binding.sql` مختبَر في `REL-03A` بزمن `116 ms` و`dataLoss=0`).
- **استعادة قاعدة البيانات:** مُختبرة محليًا بنسخة SQLite ثنائية بعد تلف محاكى (`REL-03B`: `RTO = 4,449 ms`, `dataLoss = 0`). في البيئة المستضافة تُستخدم نقاط استعادة `wrangler d1 time-travel info` و`wrangler d1 time-travel restore --bookmark=<ID>` (تمرين مستضاف خارجي مطلوب قبل النشر العام).

## 5. الإعدادات (متغيرات وروابط العامل)

| الاسم | الغرض | الافتراضي / القيد |
|---|---|---|
| `DB` | قاعدة Cloudflare D1 (إلزامي؛ غيابه = `503 storage_unavailable`) | — |
| `ASSETS` | أصول Cloudflare Workers الثابتة (تشمل `/wisaa-audio/*.mp3` الـ12) | إلزامي في البناء |
| `CLASSROOM_ORIGIN` | أصل الطلبات المقبول للكتابة (`Origin` / `Sec-Fetch-Site`) | `https://upgrade-nafes.top` |
| `CLASSROOM_ENABLED`, `CLASSROOM_PLANS_ENABLED`, `CLASSROOM_SCHOOL_ENABLED`, `CLASSROOM_FAMILY_ENABLED` | أعلام تفعيل النواة والباقات والمدارس والأسرة | `'1'` في التهيئة الكاملة |
| `CLASSROOM_ADMIN_EMAIL` | بريد مشرف المنصة للوحة `/api/wisaa/admin/overview` ومراجعة المجتمع | إلزامي للإشراف |
| `AI` (ربط Workers AI) | مزود المساعد؛ غيابه يتراجع بصدق إلى `provider: template` | غير مربوط محليًا |
| `WISAA_AI_MODEL` | نموذج المساعد | `@cf/google/gemma-4-26b-a4b-it` |
| `WISAA_AI_LIMIT_FREE` / `_TEACHER` / `_SCHOOL` / `_EXPIRED` / `WISAA_AI_DAILY_LIMIT` | حصص المساعد اليومية حسب الباقة | `3` / `20` / `60` / `0` (والحد العام `20`) |
| `WISAA_CERT_LIMIT_FREE` / `_TEACHER` / `_SCHOOL` / `_EXPIRED` | حدود دفعات الشهادات حسب الباقة | `30` / `200` / `500` / `30` |
| `WISAA_AUDIO_BUCKET` / `WISAA_AUDIO_BASE_URL` | ربط R2 اختياري لاستبدال المقاطع المولّدة بتسجيلات بشرية فورًا دون تعديل شيفرة | احتياطي تلقائي عبر `env.ASSETS` للـ12 ملف MP3 |
| `WISAA_REVIEW_INTERVALS_MS` | فواصل المراجعة المتباعدة | يوم، 3 أيام، 7 أيام |
| `WISAA_ALLOW_SELF_APPROVAL` | السماح للمدير باعتماد تقريره | معطل افتراضيًا (وقاية مقصودة) |
| `WISAA_TEST_CLOCK` | **للاختبار المحلي فقط** (`X-Wisaa-Test-Clock`) | **محظور في أي بيئة مستضافة** (مفحوص في `ID-04`) |

## 6. الدعم والبلاغات وحدود التشغيل المستضاف
- كل فشل مزود يترك العملية بحالة `partial` مع حفظ رمز الخطأ في `wisaa_operations.last_error` وإتاحة استئناف آمن بنفس `operationId` دون تكرار أي ملف أو مسودة (`REL-04`).
- لوحة إشراف المنصة `GET /api/wisaa/admin/overview` تعرض مؤشرات التشغيل وطابور مراجعة المجتمع والمحتوى فقط (`piiFreePolicyAr` — خالية تمامًا من بيانات الطلاب ودرجاتهم).
- **متبقيات مستضافة خارجية (غير منفذة محليًا):** رصد أخطاء وتنبيه حي، استعادة `D1 Time Travel` الحية، Google OAuth الإنتاجي، ربط `Workers AI` الحي، واختبار الحمل المستضاف.
