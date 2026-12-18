# مصفوفة التتبع والأدلة الشاملة (`R01–R46`) — «وِساع — من Upgrade» (مرشح الإطلاق النهائي RC-20261204)

- **تاريخ التحديث:** 5 ديسمبر 2026
- **الفرع ومساحة العمل:** `wip/wisaa-20261130` في `C:\Users\ANAS\Downloads\NAFES\wisaa-wip\project` (مرشح الإطلاق النهائي فوق `6064a74`، ومتقدمًا فوق خط أساس نافس `023b119` وخط أساس المرحلة الرابعة `3b9d73f`).
- **سلامة حدود نافس المجمّدة:** جميع الوحدات الـ14 المجمّدة في `cloudflare/published81/modules/` مطابقة بالبايت (`FROZEN_DIFF_LEN=0`، `originalModulesPreserved: 14`)، و**565 / 565** أصلًا في `static-snapshot/assets/` لم تُمسّ (وتُبنى مع أصول الملف المدرسي و`pdfjs-dist` والـ12 ملف MP3 الصوتي في `assets/wisaa-audio/` إلى **649 أصلًا مجمّعًا**)، دون أي مساس بـ`nafes-next` أو الموقع العام `https://upgrade-nafes.top/`.
- **الملفات الآلية المطابقة (JSON):** [r01-r46-audit-matrix.json](evidence/r01-r46-audit-matrix.json) · [requirements-registry.json](requirements-registry.json) · [recon-and-traceability.json](evidence/rc-20261204/recon-and-traceability.json).
- **المراجعة التاريخية للمرحلة الرابعة (محفوظة):** [review-20261202-p4/REVIEW_AR.md](review-20261202-p4/REVIEW_AR.md) (`VERDICT: LOCALLY_SOUND`)، تلتها جولة التدقيق المستقل العمياء لمرشح الإطلاق النهائي وإغلاق ملاحظاتها الـ4 في البناء النهائي (`docs/wisaa/evidence/rc-20261204/`).

---

## 1. الأحكام الثلاثة المنفصلة (لا تُستنتج من عدد `PASS`)

> [!IMPORTANT]
> التزامًا بقواعد الإنصاف في مراجعة `R01–R46`، يُفصل الحكم إلى 3 أحكام مستقلة ولا يُستنتج أي منها من عدد نجاح الاختبارات الآلية:

1. **حكم اكتمال الميزة برمجيًا (Feature Completeness — Local Software):**
   - **متحقق محليًا:** **25** متطلبًا (`R02, R06, R07, R09, R11, R13–R16, R19, R22–R24, R27–R33, R35, R36, R40, R41, R46`).
   - **منفذ يحتاج قبولًا بشريًا/بصريًا:** **4** متطلبات (`R03` اعتماد الاسم التجاري والشعار المصقول، `R04` القبول البصري البشري لنموذجي الاتجاه والمقارنة مع مرجع مفيد، `R05` قبول معمارية التنقل مع مستخدمين حقيقيين، `R34` فحص الطباعة الورقية الفعلية بعد تحقق Word 16 COM والطباعة الرمادية ومسح QR بـOpenCV وChrome PDF).
   - **جزئي لعائق خارجي محدد (تحكيم محتوى بشري / استضافة / عتاد فعلي):** **15** متطلبًا (`R01, R08, R10, R12, R17, R18, R20, R21, R25, R26, R37, R38, R39, R42, R45`).
   - **غير منفذ (تحصيل حي غير مفوض):** **1** متطلب (`R43` بوابة الدفع والتحصيل الحي — بينما محرك الاستحقاقات والباقات وتداخل المدرسة/الفرد وحماية القراءة والتصدير بعد الانتهاء منفذة ومختبرة محليًا في `COM-08`, `R3-FIX-11`, `REL-05`).
   - **متعذر التحقق في هذه البيئة:** **1** متطلب (`R44` دليل القيمة التجارية المقاسة ميدانيًا ومقارنة المعلمين الحقيقيين والاستعداد للدفع).
   - **المجموع:** `25 + 4 + 15 + 1 + 1 = 46` متطلبًا (دون إسقاط أي متطلب ودون تحويل عوائق خارجية إلى ادعاء اكتمال).

2. **حكم جاهزية التشغيل (Operational Readiness):**
   - **الحكم:** **جاهز برمجيًا محليًا بالكامل (`15/15` حزمة + تمرين تعافي محلي بـ`RTO=5.07s` و`dataLoss=0`)، وغير جاهز للإطلاق العام المباشر (`NO-GO` للإطلاق العام المباشر)** حتى إغلاق العوائق الخارجية غير القابلة للإغلاق محليًا:
     1. مصادقة `Google OAuth` الحقيقية وقاعدة `Cloudflare D1` المستضافة وتمرين استعادة `D1 Time Travel` ونشر `wrangler versions deploy/rollback` على الحساب المستضاف.
     2. ربط مزود `Workers AI` حي ومنظومة رصد أخطاء واختبار حمل مستضاف.
     3. تحكيم مختصين بشريين للبنوك الـ9 (`0/3,086` معتمد بشريًا حتى الآن، مع جاهزية `/wisaa/review`) وتأليف/ترخيص `TIMSS/PIRLS/PISA` (`0` فقرات) وتسجيلات صوتية بشرية نهائية.
     4. قرار مفوض لتفعيل بوابة دفع إلكتروني حية (`R43`).
     5. اختبارات عتاد حقيقي: تصوير أوراق OMR وبطاقات الكاميرا بهاتف فعلي، قارئ شاشة عربي على هاتف فعلي، وطباعة ورقية فعلية.

3. **حكم دليل القيمة التجارية المدفوعة (Commercial Value Evidence):**
   - **الحكم:** **غير مثبت تجاريًا بعد (`متعذر لسبب محدد`).**
   - لا يوجد مستخدمون دافعون فعليون ولا دراسة مقارنة ميدانية مع معلمين حقيقيين؛ لذلك لا يُدّعى تفوق تجاري أو استعداد للدفع استنادًا إلى نجاح الاختبارات الآلية.

---

## 2. إغلاق الفروق الجوهرية ومكاسب مرشح الإطلاق النهائي (`RC-20261204`)

| # | المجال | كيف أُغلق وبأي دليل؟ |
|---|---|---|
| **1** | **رحلة التعلم والمبادرات التفاعلية والصوت المسموع** | فصل `/wisaa/learn` (21 نوعًا، دفتر أخطاء، مراجعة متباعدة، تمايز ثلاثي، مدرب كتابة 6 مراحل) وإضافة محرك المبادرات التفاعلية `/wisaa/initiatives` (مبادرتا «لغز المخطوطة الضائعة» و«مهمة ترشيد المياه» المتمايزتان بصريًا وصوتيًا + استئناف D1 عبر متصفح جديد + تقرير شواهد بلا اختبار) مع **12 ملف MP3 عصبي** (`9` مبادرات + `3` STEP) مُثبتة بالتقاط صوتي حي غير مكتوم (`audio-proof/live-audible-proof.json` و`check-wisaa-initiatives-audio` و`E2E-09i`). |
| **2** | **استوديو التقارير المستقل والاقتران العلاجي** | استوديو `/wisaa/reports` بـ4 مداخل + مدخل تقرير المبادرة الخالي من الاختبار `/api/wisaa/reports/from-initiative` + `UX-A` (اقتران النموذج `أ/ب/ج/د` بمفتاحه المطابق مباشرة قبل التنزيل) + `UX-B` (نقل المهارات المفقودة مباشرةً إلى تدخل علاجي قابل للتعديل بموعد إعادة قياس، `check-wisaa-rc-ops` 8/8). |
| **3** | **صحة الإحصاءات والمقامات المختلطة واللقطات المعتمدة** | فصل المتوسط متساوي الوزن عن النسبة المجمّعة للنقاط (مثل `8/10` و`10/20` -> `65%` مقابل `60%`، `18/30`) وفصل الغائب وغير المرصود في التحليل وإعادة القياس وDOCX (`P4-01`, `P4-05`, `check-wisaa-rc-ops`)، مع تتبّع طالب واحد ودرجة واحدة من التسليم حتى Word المعتمد. |
| **4** | **المستندات والطباعة والهوية المصقولة** | شعار وِساع SVG المصقول (سطح مكتب/جوال/طباعة أحادية اللون) بترويسة `<=76px` وتباين وضع فاتح/داكن `142/142` (`capture-wisaa-visual --strict`)، وترقية Word 16 RTL (`compatibilityMode="15"` بمحاذاة `start/end` الصحيحة، كسور ومصفوفات، نصوص إنجليزية طويلة، خطة بمقامات مختلطة، OpenCV QR، وطباعة رمادية في `docs/wisaa/evidence/rc-20261204/docs-after/`). |
| **5** | **الأمان والأدوار الخمسة وتمرين التعافي (القسم 6)** | مصفوفة مدرستين × 5 أدوار شاملة لوحة إشراف المنصة الخالية من PII `/api/wisaa/admin/overview` وإلغاء العضوية الفوري (`403` على جميع نقاط التصدير) وتمرين `rehearse-wisaa-release-recovery.mjs` (`7/7`: تثبيت نظيف `14+10` ترحيل، ترقية مملوءة، تراجع `102ms`، استعادة تلف `5.07s` بـ`dataLoss=0`، تعافي فشل سير العمل، أداء 200 شهادة، ودورة الاستحقاقات). |
| **6** | **OMR وبطاقات الكاميرا وMicrosoft Forms** | فصل تام ومثبت: OMR الورقي (`18/18` سيناريو + 10 فك PNG)، بطاقات الكاميرا الصفية (`classroom-cards.mjs` + `P4-03`)، وجسر Microsoft Forms (`Quick Import` + قوالب + كشف الانجراف + مطابقة النتائج، `COM-05`/`IMP-02`). |

---

## 3. مصفوفة التتبع الكاملة (`R01–R46`)

| المعرف | المتطلب | الحالة الدقيقة | المسارات البرمجية الأساسية | الاختبارات والأدلة المرتبطة | العائق الخارجي / المتبقي المحدد |
|---|---|---|---|---|---|
| **R01** | التكافؤ مع ميزات مفيد المثبتة بالجرد | جزئي | `docs/wisaa/REQUIREMENTS_AND_PARITY_REGISTRY_AR.md`, `docs/wisaa/R01_R46_TRACEABILITY_AR.md`, `wisaa/feature-initiatives.mjs` | `rc-ops (8/8)`, `initiatives-audio (7/7)`, `phase4 (9/9)`, `complete (17/17)`, `integration (28/28)`, `browser-e2e (22/22)` | تحكيم بشري للبنوك الـ9 (`0/3,086` معتمد بشريًا)، `TIMSS/PIRLS/PISA = 0`، استضافة حية، وعتاد فعلي. |
| **R02** | الاحتفاظ بالمتطلبات السابقة والتفريق بين الدفعة والمنتج | متحقق محليًا | `docs/wisaa/requirements-registry.json`, `docs/quality/acceptance.json` | `check-release (86/86, inputsUnchanged=true)`, `FROZEN_DIFF_LEN=0` | — |
| **R03** | اسم وهوية أصلية وأصول شعار | منفذ يحتاج قبولًا | `wisaa/brand-assets.mjs`, `wisaa/wisaa-shell.mjs`, `wisaa/wisaa-ui.css`, `docs/wisaa/BRAND_GUIDELINES_AR.md` | `check-wisaa-platform`, `capture-wisaa-visual --strict (142/142)`, `rc-20261204/brand/` | الاعتماد التجاري والقانوني البشري للاسم المرشح («وِساع») والهوية النهائية. |
| **R04** | تصميم بمستوى المرجع ومقارنة متجاورة | منفذ يحتاج قبولًا | `wisaa/wisaa-app.css`, `wisaa/wisaa-ui.css`, `wisaa/wisaa-pages.mjs` | `visual-20261201-cdp (142/142)`, `rc-20261204/prototypes/` (الاتجاهان A/B) | القبول البصري البشري والمقارنة المباشرة مع مستخدمين حقيقيين. |
| **R05** | إزالة التكرار وإعادة تنظيم الوجهات | منفذ يحتاج قبولًا | `wisaa/wisaa-shell.mjs`, `wisaa/site-pages.mjs`, `wisaa/wisaa-pages.mjs` | `browser-e2e (22/22)`, `visual-20261201-cdp (142/142)` | قبول تجربة المستخدم البشرية لمعمارية التنقل مع معلمين وطلاب حقيقيين. |
| **R06** | غلاف وتصميم موحد لكل الأدوار والحالات | متحقق محليًا | `wisaa/wisaa-shell.mjs`, `wisaa/wisaa-app.css`, `wisaa/wisaa-ui.css`, `wisaa/wisaa-client.js` | `capture-wisaa-visual --strict (142/142)`, `browser-e2e (22/22)` | — |
| **R07** | بدء الطالب مباشرة والاستئناف والنتيجة والخطوة التالية | متحقق محليًا | `wisaa/wisaa-learning.mjs`, `wisaa/feature-initiatives.mjs`, `wisaa/wisaa-client.js` | `LRN-01`, `COM-10`, `E2E-05`, `E2E-09i`, `initiatives-audio (7/7)` | — |
| **R08** | محتوى حقيقي للمسارات والتغطية والمراجعة والحقوق | جزئي | `wisaa/content-engine.mjs`, `wisaa/catalog-data.mjs`, `wisaa/feature-review.mjs`, `wisaa/language-lab-data.mjs` | `P4-09`, `question-types (34/34)`, `E2E-09h`, `CONTENT_COVERAGE_AR.md`, `content-coverage.json` | 9 مسارات معبّأة محليًا (`326` نموذجًا / `3,086` فقرة كتالوج + `2,562` نافس) لكن **0 اعتماد مختص بشري**؛ `TIMSS/PIRLS/PISA = 0`؛ حقوق ومواءمة كتب اللغة الـ4. |
| **R09** | أنواع الأسئلة الـ25 من التأليف إلى التصدير | متحقق محليًا | `wisaa/content-engine.mjs`, `wisaa/grading-engine.mjs`, `wisaa/wisaa-assessments.mjs`, `wisaa/wisaa-client.js` | `question-types (34/34)`, `COM-03/10/11`, `E2E-03/04b`, `wisaa-25-question-types-ar.docx` | — |
| **R10** | مداخل إنشاء اختبار وورقة وخطة وأسئلة من نص/صورة واستيراد | جزئي | `wisaa/content-engine.mjs`, `wisaa/feature-create.mjs`, `wisaa/feature-blueprint.mjs`, `wisaa/wisaa-imports.mjs` | `COM-03`, `IMP-01/02`, `E2E-02/09d/09g` | استخراج أسئلة من صورة كتاب عبر Vision OCR حي يحتاج `Workers AI` مستضافًا (النص/DOCX/XLSX/CSV/JSON محققة). |
| **R11** | مخطط مواصفات ونماذج ثابتة ومفاتيح وأوراق صحيحة | متحقق محليًا | `wisaa/feature-blueprint.mjs`, `wisaa/content-engine.mjs`, `wisaa/wisaa-assessments.mjs` | `question-types (34/34)`, `COM-03`, `RC-06 (UX-A)`, `E2E-02/09g` | — |
| **R12** | توليد داخلي وخارجي وتأليف يدوي عند الفشل | جزئي | `wisaa/wisaa-workflow.mjs`, `wisaa/content-engine.mjs` | `OPS-01..03`, `AI-01`, `REL-04` (فشل مزود محاكى واستئناف وتراجع صادق إلى `template`) | ربط مزود `Workers AI` الحي المستضاف (`hosted-identity`). |
| **R13** | توصيات وتدخلات مبنية على أدلة كافية | متحقق محليًا | `wisaa/wisaa-assessments.mjs`, `wisaa/wisaa-learning.mjs` | `COM-04/11`, `P4-01/05`, `RC-02 (UX-B)` | — |
| **R14** | دفتر أخطاء ومراجعة متباعدة | متحقق محليًا | `wisaa/wisaa-learning.mjs` | `LRN-01`, `R2-FIX-03`, `E2E-05` | — |
| **R15** | مراجعة المحاولة ومدرب كتابة عربي | متحقق محليًا | `wisaa/wisaa-lang-writing.mjs`, `wisaa/wisaa-client.js` | `COM-07`, `R3-FIX-06`, `E2E-05` | — |
| **R16** | نسخ تعليمية متدرجة ودعم قراءة | متحقق محليًا | `wisaa/wisaa-lang-writing.mjs`, `wisaa/wisaa-ui.css` | `COM-07`, `E2E-05`, `visual (142/142)` | — |
| **R17** | مختبر لغة بوسائط ودروس وتقدم واستئناف | جزئي | `wisaa/feature-wordlab.mjs`, `wisaa/audio-studio.mjs`, `wisaa/wisaa-lang-writing.mjs`, `wisaa/language-lab-data.mjs` | `COM-06`, `E2E-06/09e/09h`, `audio-verification.json` (`1,728` كلمة / `35` مستوى + `3` STEP MP3) | مراجعة حقوق ومواءمة كتب اللغة الـ4 وتسجيلات صوتية بشرية عبر استوديو الصوت/R2 (`subject-review`). |
| **R18** | الفصول والقوائم والواجبات والتعيينات | جزئي | `wisaa/wisaa-assessments.mjs`, `modules/classroom.js` | `COM-03/11`, `RC-01/02`, `E2E-02/03`, `check-release (86/86)` | بوابة `assignment-report` المدرسية المستضافة بهوية Google الحقيقية (`hosted-identity`). |
| **R19** | جلسات حية متعددة الأطراف | متحقق محليًا | `wisaa/wisaa-live.mjs`, `wisaa/wisaa-client.js` | `LIVE-01`, `COM-10 (R2-17)`, `P4-04`, `E2E-09` | — |
| **R20** | بطاقات إجابة صفية بالكاميرا (مستقلة عن OMR) | جزئي | `wisaa/classroom-cards.mjs`, `wisaa/wisaa-api.js` | `P4-03`, `P4-09` | اختبار تصوير كاميرا هاتف حقيقي على بطاقات ورقية مطبوعة في الفصل (`physical-device`). |
| **R21** | OMR الورقي من التصدير حتى النتيجة | جزئي | `wisaa/omr-sheet.mjs`, `wisaa/omr-image.mjs` | `check-wisaa-omr (18/18)`, `OMR-01`, `R2-FIX-02/04` | تصوير أوراق OMR مطبوعة بكاميرا هاتف حقيقي (`physical-device`). |
| **R22** | تصحيح المقالي والمركّب والمراجعة والاعتراض | متحقق محليًا | `wisaa/wisaa-assessments.mjs`, `wisaa/wisaa-client.js` | `COM-11`, `E2E-04b`, `P4-01`, `RC-02` | — |
| **R23** | صحة الدرجات والمقامات والحالات الجزئية | متحقق محليًا | `wisaa/analytics-engine.mjs`, `wisaa/wisaa-assessments.mjs` | `check-wisaa-platform`, `P4-01/05`, `RC-04` (مقامات مختلطة `8/10` و`10/20`) | — |
| **R24** | بطاقة نافس الرسمية ومصادر التقويم الأخرى | متحقق محليًا | `result-card-model.mjs`, `school-plan-page.mjs`, `wisaa/wisaa-assessments.mjs` | `check-release (86/86)`, `COM-04` | — |
| **R25** | نور وملفات XLSX الفعلية | جزئي | `wisaa/xlsx-reader.mjs`, `wisaa/wisaa-imports.mjs`, `wisaa/analytics-engine.mjs` | `check-wisaa-documents (XLSX)`, `IMP-01`, `RC-05` | اختبار ملف مُصدَّر فعليًا من حساب مدرسة حي على نظام نور (`external-field`). |
| **R26** | مسارات Microsoft Forms المتمايزة | جزئي | `wisaa/wisaa-forms-bridge.mjs`, `wisaa/wisaa-imports.mjs` | `COM-05`, `IMP-02`, `R3-FIX-02/04`, `RC-05` | استيراد فعلي لحزمة Quick Import داخل حساب Microsoft Forms حي (`external-tenant`). |
| **R27** | دورة الخطة العلاجية والتحسينية والإثرائية والشاملة | متحقق محليًا | `wisaa/wisaa-assessments.mjs`, `wisaa/analytics-engine.mjs` | `COM-04`, `P4-05`, `RC-02 (UX-B)`, `E2E-04c` | — |
| **R28** | أدوات المعلم وملف الأداء والشواهد | متحقق محليًا | `wisaa/wisaa-teacher-tools-service.mjs`, `portfolio-card-activity.mjs` | `COM-02`, `R3-FIX-03`, `E2E-07`, `check-release (86/86)` | — |
| **R29** | الأسرة والعلاقة بالطالب والإشعارات | متحقق محليًا | `wisaa/wisaa-family.mjs`, `wisaa/wisaa-pages.mjs`, `family-api.js` | `P4-07`, `RC-02`, `E2E-08b`, `check-release (family-flow)` | — |
| **R30** | استوديو تقارير مستقل بأربعة مداخل (+ تقرير المبادرة) | متحقق محليًا | `wisaa/wisaa-reports.mjs`, `wisaa/feature-initiatives.mjs`, `wisaa/wisaa-client.js` | `RPT-01..04`, `P4-06`, `RC-03`, `E2E-08/09i` | — |
| **R31** | محرر مستندات وحفظ وإصدارات | متحقق محليًا | `wisaa/wisaa-reports.mjs`, `wisaa/wisaa-client.js` | `RPT-02`, `P4-06`, `E2E-08` | — |
| **R32** | مراجعة واعتماد وأرشفة وتقارير ثابتة الإصدار | متحقق محليًا | `wisaa/wisaa-reports.mjs`, `wisaa/wisaa-assessments.mjs` | `RPT-01/03`, `P4-01/06`, `RC-02/05`, `REL-02` | — |
| **R33** | مصدر القالب والهوية والمحتوى والاعتماد | متحقق محليًا | `wisaa/wisaa-reports.mjs`, `wisaa/docx-export.mjs` | `RPT-01/03`, `R2-FIX-04`, `E2E-08` | — |
| **R34** | تنزيلات فردية وجماعية وWord/PDF قابل للاستخدام | منفذ يحتاج قبولًا | `wisaa/docx-export.mjs`, `wisaa/certificates.mjs`, `wisaa/wisaa-assessments.mjs` | `check-wisaa-documents (11/11 — Word 16 COM + Chrome PDF)`, `rc-20261204/docs-after/` (Word 16 RTL + OpenCV QR + رمادي + تحرير Word) | فحص الطباعة الورقية الفعلية على طابعة مكتبية (`physical-device`). |
| **R35** | شهادات فردية وجماعية | متحقق محليًا | `wisaa/certificates.mjs` | `check-wisaa-documents (11/11 — 200 certs)`, `CERT-01`, `REL-05` (`92ms` DOCX / `351ms` ZIP) | — |
| **R36** | مكتبة ومجتمع ونسخ ونشر ومراجعة | متحقق محليًا | `wisaa/wisaa-library.mjs`, `wisaa/wisaa-api.js` (`/api/wisaa/admin/overview`) | `COM-01`, `R3-FIX-07`, `RC-01`, `E2E-07` | — |
| **R37** | مساعد ينشئ أعمالًا محفوظة مترابطة | جزئي | `wisaa/wisaa-workflow.mjs` | `OPS-01..03`, `AI-01`, `RC-05`, `REL-04` | تفعيل مزود `Workers AI` الحي المستضاف (`hosted-identity`). |
| **R38** | الحفظ الدائم والاتصال الضعيف والجهاز المشترك | جزئي | `wisaa/wisaa-offline-sync.mjs`, `wisaa/feature-initiatives.mjs`, `private-review-adapter.js` | `DUR-01`, `COM-09/10`, `RC-05/07`, `E2E-09i`, `check-public81-private (13/13)` | اختبار انقطاع شبكة فعلي على هاتف حقيقي مشترك (`physical-device`). |
| **R39** | العزل والصلاحيات والملفات والمهام المؤجلة | جزئي | `wisaa/wisaa-http.mjs`, `wisaa/wisaa-school-lifecycle.mjs`, `wisaa/wisaa-api.js` | `ID-01..04`, `RC-01/08` (مدرستان × 5 أدوار + `403` فوري على التصدير), `P4-06..08` | اختبار Google OAuth الحقيقي في بيئة مستضافة (`hosted-identity`). |
| **R40** | إصدارات السؤال والمفتاح وتتبّع أثر التصحيح | متحقق محليًا | `wisaa/wisaa-assessments.mjs` | `P4-02`, `RC-05` (إعادة مفتاح نصي `TEXT_TYPES`) | — |
| **R41** | المعمارية والدمج والحفاظ على الأصل | متحقق محليًا | `review-entry.js`, `wisaa-app-router.mjs`, `0012..0014`, `0007..0009` | `npm run build`, `build-public81-draft` (`2.908 MiB` gzip, `FROZEN_DIFF_LEN=0`), `REL-00..01`, `check-release (86/86)` | — |
| **R42** | الاعتمادية والأداء والإتاحة والتعافي | جزئي | `docs/wisaa/OPERATIONS_AR.md`, `scripts/rehearse-wisaa-release-recovery.mjs`, `RELEASE_RECOVERY_RUNBOOK_AR.md` | `REL-00..05 (7/7, RTO 5.07s, dataLoss=0)`, `visual (142/142)`, `P4-09` | اختبار حمل حي وتمرين `Cloudflare D1 Time Travel` مستضاف وقارئ شاشة عربي على هاتف فعلي. |
| **R43** | الاشتراك والاستحقاقات والتحصيل عند إتاحته | غير منفذ (التحصيل الحي) | `wisaa/wisaa-entitlements.mjs`, `plans-api.js`, `docs/wisaa/COMMERCIAL_MODEL_AR.md` | `COM-08`, `R3-FIX-11`, `REL-05` (`free->teacher->renew->school->expired`), `check-release` | بوابة الدفع والتحصيل الإلكتروني الحي غير منفذة عمدًا دون تفويض نشر/تحصيل (محرك الاستحقاقات مختبر محليًا بالكامل). |
| **R44** | التكلفة وقيمة الاشتراك والتميز المقاس | متعذر لسبب محدد | `docs/wisaa/COMMERCIAL_MODEL_AR.md` | — | يتطلب تجربة ميدانية مع معلمين حقيقيين ومقارنة جودة وزمن وتكلفة واستعداد للدفع. |
| **R45** | دورة المدرسة السنوية والدعم والتشغيل | جزئي | `wisaa/wisaa-school-lifecycle.mjs`, `school-readiness-api.js`, `docs/wisaa/OPERATIONS_AR.md` | `P4-08`, `RC-08`, `REL-04`, `check-release` | دعوة المعلمين بـGoogle OAuth الحي وقناة دعم ورصد أخطاء مستضافة. |
| **R46** | تسليم موحد يربط الرحلات والبوابات بالإصدار | متحقق محليًا | `R01_R46_TRACEABILITY_AR.md`, `r01-r46-audit-matrix.json`, `requirements-registry.json`, `rc-20261204/recon-and-traceability.json` | جميع حزم التحقق المحلية الـ15 + المراجعات المستقلة | — |

---

## 4. فهرس ملفات الأدلة المرجعية المولّدة آليًا

- **سجل الاستطلاع والتتبع الكامل لمرشح الإطلاق:** [evidence/rc-20261204/recon-and-traceability.json](evidence/rc-20261204/recon-and-traceability.json)
- **إيصال تمرين الإطلاق والترقية والتراجع والتعافي (`7/7`):** [evidence/rc-20261204/release-recovery-rehearsal.json](evidence/rc-20261204/release-recovery-rehearsal.json) · [RELEASE_RECOVERY_RUNBOOK_AR.md](evidence/rc-20261204/RELEASE_RECOVERY_RUNBOOK_AR.md)
- **دليل التشغيل الصوتي الحي المسموع في Chrome (`12/12` MP3):** [evidence/rc-20261204/audio-proof/live-audible-proof.json](evidence/rc-20261204/audio-proof/live-audible-proof.json)
- **أدلة المستندات والطباعة قبل/بعد (`Word 16 COM` + `Chrome PDF` + `OpenCV QR`):** `docs/wisaa/evidence/rc-20261204/docs-after/`
- **مانيفست اللقطات البصرية الصارمة (`142/142` لـ44 صفحة × 3 مقاسات + 10 وضع داكن):** [evidence/visual-20261201-cdp/manifest.json](evidence/visual-20261201-cdp/manifest.json)
- **سجل المتصفح التفاعلي الحقيقي Chrome CDP (`22/22`):** `scripts/check-wisaa-browser-e2e.mjs`
- **إيصال المستندات الأساسية (`11/11` — Word 16 COM + Chrome PDF لـ200 شهادة):** [evidence/documents-20261201/receipt.json](evidence/documents-20261201/receipt.json)
- **إيصال OMR (`18/18`، 0 خطأ واثق):** [evidence/omr-20261201/receipt.json](evidence/omr-20261201/receipt.json)
- **سجل تغطية المحتوى الآلي:** [content-coverage.json](content-coverage.json) · [CONTENT_COVERAGE_AR.md](CONTENT_COVERAGE_AR.md)
- **حزمة عدم التراجع الكاملة لنافس (`86/86`, `inputsUnchanged: true`):** `.sites-runtime/release-checks/release-checks.json` (ومرجع المرحلة الرابعة التاريخي محفوظ في [release-86-phase4.log](evidence/release-20261201-r3/release-86-phase4.log)).
