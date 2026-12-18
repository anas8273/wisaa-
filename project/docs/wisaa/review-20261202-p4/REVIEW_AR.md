# المراجعة المستقلة الخامسة (فروق المرحلة الرابعة — إغلاق مصفوفة `R01–R46`)

- **تاريخ المراجعة:** 2 ديسمبر 2026
- **المراجع:** وكيل مراجعة عدائي مستقل (`Independent Phase-4 Diff Reviewer`، قراءة فقط دون أي تعديل على الملفات).
- **نطاق الفحص:** جميع التعديلات والملفات الجديدة فوق الالتزام الأساسي `3b9d73f` على الفرع `wip/wisaa-20261130` (`classroom-cards.mjs`, `wisaa-family.mjs`, `wisaa-school-lifecycle.mjs`, `wisaa-schema-v3.sql`, `0014_wisaa_lifecycle.sql`, `0009_review81_wisaa_lifecycle.sql`, `analytics-engine.mjs`, `wisaa-assessments.mjs`, `wisaa-reports.mjs`, `wisaa-workflow.mjs`, `wisaa-api.js`, `wisaa-pages.mjs`, `wisaa-client.js`, `review-entry.js`, `private-review-adapter.js`, `local-teacher-qa.mjs`, `check-wisaa-phase4.mjs`, `check-wisaa-complete.mjs`, `check-wisaa-integration.mjs`).
- **الحكم النهائي بعد الجولة الثالثة من إعادة التدقيق:** **`VERDICT: LOCALLY_SOUND`** (`0 BLOCKER`, `0 HIGH`, `0 MEDIUM`, `0 LOW` متبقية).

---

## ملخص الجولات الثلاث (22 ملاحظة تراكمية أُغلقت بالكامل)

| الجولة | الحكم | الملاحظات المرصودة | النتيجة بعد الإصلاح |
|---|---|---|---|
| الجولة الأولى | `FIXES_REQUIRED` | 3 `BLOCKER` (`B-01..B-03`)، 6 `HIGH` (`H-01..H-06`)، 7 `MEDIUM` (`M-01..M-07`)، 3 `LOW` (`L-01..L-03`) | أُصلحت جميعها مع اختبارات استرجاعية غير حشوية |
| الجولة الثانية | `FIXES_REQUIRED` | أُغلقت جميع الموانع الـ3 والعاليات الـ6؛ رُصدت 2 `MEDIUM` (`N-01`, `N-02`) و1 `LOW` (`N-03`) | أُصلحت جميعها وفُحصت استرجاعيًا |
| الجولة الثالثة | **`LOCALLY_SOUND`** | **0** ملاحظات متبقية؛ التحقق الكامل من سلامة الحدود المجمدة ونقاء Workers ESM والقياس الحقيقي لـ200 شهادة | **مُعتمد محليًا (`LOCALLY_SOUND`)** |

---

## سجل الملاحظات المغلقة وأدلة الإغلاق

### الموانع (`BLOCKER` — 3/3 مغلقة)
1. **`B-01` (بوابة الأسرة — منع تسريب الزملاء وإخفاء درجة الاختبار المقيد):** تقييد الاستعلام بـ`(s.scope_id, a.owner_id)`، اشتراط تطابق الاسم المُطبّع والمعرّف الفريد معًا عند ربط `student_ref` (منع التسريب عند إدخال اسم فصل ومنع السقوط للاسم فقط)، منع دمج الأسماء المتشابهة ذات المعرّفات المختلفة أو الفراغ (`__blank__`)، وإخفاء الدرجة ومهارات الضعف بالكامل متى كان `policy.restricted` أو `revealScoreOnSubmit === false` (`wisaa-family.mjs`، اختبار `P4-07`).
2. **`B-02` (حماية الدرجات اليدوية والمركبة عند إعادة ضبط المفتاح `rekeyAssessmentQuestion`):** رفض إعادة ضبط المفتاح على الأسئلة المقالية/اليدوية والمركّبة (`422`)، تخطي أي بند حالته `graded_manual`، تمرير كامل `gradingPolicy`، التحقق من خيارات `multi_select`، تقسيم الصفحات بدفعات 500، وفحص سقوف `400KB`/`100KB` مسبقًا قبل أي كتابة (`wisaa-assessments.mjs`، اختبار `P4-02`).
3. **`B-03` (منع DoS فك ضغط PNG في بطاقات الكاميرا الصفية):** سقف 1 ميجابايت للصورة و6 ميجابايت للدفعة وفحص أبعاد `IHDR` (`<= 1200×1200` و`<= 1M` بكسل) قبل استدعاء `decodePng()`، وعزل أخطاء base64/الحجم لكل بطاقة داخل `needsReview` دون إجهاض الدفعة (`classroom-cards.mjs`، اختبار `P4-03`).

### العاليات (`HIGH` — 6/6 مغلقة)
4. **`H-01` (العزل الأفقي بين معلمي المدرسة نفسها):** فرض `owner_id === actor.teacherId || actor.role === 'director'` عبر قراءة التقارير والإصدارات والاستعادة والتصدير والكيانات وكراسات التدخل (`wisaa-reports.mjs`, `wisaa-workflow.mjs`، اختبارات `P4-05`, `P4-06`, `R2-FIX-04`).
5. **`H-02` (منع تزوير الأقسام المحسوبة المقفلة `computed: true`):** تجريد `computed` و`sourceRef` افتراضيًا على `POST /api/wisaa/reports` (`allowComputed = false`)، وقصر السماح بـ`allowComputed = true` على المنتجين الخادميين الموثوقين فقط (`generateConnectedInterventionBundle`) (`wisaa-reports.mjs`, `wisaa-assessments.mjs`، اختبار `P4-06`).
6. **`H-03` (سد سباق تسليم إدارة المدرسة `handoverSchoolDirector`):** تحديثان متبادلان مشروطان داخل `db.batch` يمنعان الوصول إلى 0 مدير أو مديرَين متزامنَين (`wisaa-school-lifecycle.mjs`، اختبار `P4-08`).
7. **`H-04` (فك بطاقات SVG المطبوعة الفعلية مع حروف `أ/ب/ج/د` والإطار المتقطع):** استبدال الصندوق المحيط العام بتحليل المكونات المتصلة (`findCandidateCardBoxes`) لفصل المربع الأسود 8×8 عن حروف الأطراف ورقم البطاقة (`classroom-cards.mjs`، اختبار `P4-03` مع `withSvgChrome: true` للاتجاهات الأربعة).
8. **`H-05` (إزالة ReDoS التربيعي وتفعيل CSRF على `/api/wisaa/reports/parse-upload`):** تفعيل `assertClassroomWrite` (`true`)، استبدال Regex بمحلل XML خطي `O(N)` يدعم الوسوم ذاتية الإغلاق (`<w:p/>`) وفك كيانات XML بمرور واحد، وسقوف 1.5 ميجابايت للـXML و200 ألف حرف للنص (`wisaa-reports.mjs`, `wisaa-api.js`، اختبار `P4-06`).
9. **`H-06` (تصحيح قياس أداء 200 شهادة حقيقية):** تمرير `certVal.items` بدل `certVal.validRows` غير المعرّف وإثبات حجم ملف DOCX الحقيقي (`1,072,966` بايت، >50KB) في `docs/wisaa/evidence/perf-20261202/benchmark.json` (`check-wisaa-phase4.mjs` `P4-09`).

### المتوسطات والمنخفضات وجولة الإغلاق (`M-01..M-07`, `L-01..L-03`, `N-01..N-03` — 13/13 مغلقة)
- **`M-01` & `N-03`:** تحقق `expectedVersion` و`changes` (`409`) وتحديث `content_status` و`facts` عند التحديث المتكرر وتنبيه `graded === 0 && grading > 0` وتقليم `revisionHistory` بسقف 200KB (`fitReportPayloadJson`).
- **`M-02` & `N-02`:** معالجة صارمة في `analyzePrePostMatched` و`remeasureRemedialPlan` للأرقام العربية المشرقية (`١٤`) ومنع تحويل الفراغ (`'   '`) أو `null` أو السالب أو `Infinity` إلى درجات صفرية، ومنع إعادة قياس الخطط المؤرشفة (`409`) وتجاهل العناصر غير الكائنية.
- **`M-03` & `N-01`:** تطابق إلغاء العضوية مع دلالات نافس (`active=0, auto_share=0` وحذف `nafs_school_assignments`)، وتنفيذ التحقق الشرطي الذري قبل إدراج أحداث التدقيق أو الإصدار الثاني بحيث لا تُدرج أي سجلات يتيمة عند رفض `404`/`409`.
- **`M-04`:** منع إعادة إصدار أو تعديل سؤال موقوف (`deprecated -> 409`) وسقف 60KB وعزل قائمة الاختبارات المرتبطة بالمالك.
- **`M-05`:** ترويسة `Content-Security-Policy: default-src 'none'; sandbox` وقص العنوان على `/api/wisaa/live/cards.svg`.
- **`M-06`:** ضمان تفرد معرّفات الأقسام (`usedIds`) عند الترتيب والإضافة.
- **`M-07`:** استكمال اختبارات العزل الأفقي، `keep_historical`، وربط كوكي `__Host-review81_wisaa_guardian` بـ`user_key` وإلغائها على الخادم عند الخروج (`R3-FIX-12`).
- **`L-01..L-03`:** دمج التفضيلات الجزئية، توقيت `HH:MM` صالح، حالة `expired`، إخفاء زر المساعد العائم في `/wisaa/family`، توحيد تسمية معرّف الطالب، إزالة تكرار سطر الإصدار المعتمد، ربط زر تحديث المؤشرات من الاختبار، إرجاع `413` لـ`zip_bomb`، إغلاق الجلسات الحية عند أرشفة الفصل، وتحديث `updated_at` عند الخروج.

---

## التحقق من الحدود المجمّدة
- **الوحدات الـ14 المجمّدة (`cloudflare/published81/modules/`):** 0 تعديلات (`originalModulesPreserved: 14`).
- **الأصول الثابتة (`static-snapshot/assets/`):** 0 تعديلات (`637` ملفًا، `verified: true`).
- **نقاء بيئة Cloudflare Workers:** 0 استيرادات `node:` في كامل `cloudflare/published81/**`.
