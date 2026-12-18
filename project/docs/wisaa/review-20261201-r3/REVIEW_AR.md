# تقرير التدقيق الأمني والهندسي المستقل — الجولة الثالثة (Round-3 Adversarial Audit)
**المشروع:** «وِساع — من Upgrade» (`Wisa'a`)  
**الالتزام المفحوص (Commit):** `e45a2ca` (الفرع `wip/wisaa-20261130`، الفارق `daf224a..e45a2ca` مع كافة الملفات المضافة)  
**المراجع:** مراجع الإصدار المستقل #2 (تدقيق هجومي مستقل دون تعديل أي ملف مصدر أو اختبار)  
**الحكم النهائي:** **موقوف للإصلاح (`BLOCKED`)** — لا يُعتمد الإطلاق المحلي قبل إغلاق ثغرتَي الإيقاف (`R3-01` و`R3-02`) والنتائج عالية الخطورة (`R3-03` إلى `R3-08`).

---

## ملخص النتائج حسب الخطورة

| الخطورة | العدد | المعرّفات |
|---|---:|---|
| **BLOCKER** | **2** | `R3-01`, `R3-02` |
| **HIGH** | **6** | `R3-03`, `R3-04`, `R3-05`, `R3-06`, `R3-07`, `R3-08` |
| **MEDIUM** | **6** | `R3-09`, `R3-10`, `R3-11`, `R3-12`, `R3-13`, `R3-14` |
| **LOW** | **1** | `R3-15` |
| **الإجمالي** | **15** | جميعها مُحقَّقة في الشيفرة ومُعاد إنتاجها تجريبيًا على `Node` و`Miniflare D1` |

---

## ١. النتائج الموقِفة للإطلاق (`BLOCKER`)

### `R3-01` — إفساد صامت لمفتاح الإجابة في محلل الأسئلة النصية (`parseExternalAiResponse`) يطال مثال الاستوديو الافتراضي
- **الموضع:** [content-engine.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/content-engine.mjs#L304-L307) و [content-engine.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/content-engine.mjs#L338-L345) مع [wisaa-pages.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-pages.mjs#L138-L144).
- **إعادة الإنتاج (مُحقَّقة عمليًا):** إرسال النص الافتراضي المعبّأ أصلًا داخل `/wisaa/studio` (`ما حل المعادلة 2س + 3 = 11؟`، الخيارات `أ) 3` `ب) 4` `ج) 5` `د) 7`، `الإجابة: 4`) إلى `POST /api/wisaa/content/parse`. لأن `optionLetterToIndex('4')` تُستدعى **قبل** التحقق من مطابقة نص الإجابة لأحد الخيارات وتُحوّل `'4'` إلى الفهرس `3`، يُستبدل `answerKey` صامتًا من `'4'` إلى `options[3]` أي **`'7'`** (`opt_4` / `د`)!
- **الأثر:** إفساد صامت لمفاتيح التصحيح والنماذج المتعددة وأوراق OMR وملفات Word لأي سؤال اختيار من متعدد تكون إجابته الرقمية `1`–`6` أو حرفًا مفردًا، بما في ذلك أول سؤال تجريبي يراه المعلم في `/wisaa/studio`.
- **التوصية:** عدم استدعاء `optionLetterToIndex` إذا كان `answerKey` يطابق نص أحد الخيارات حرفيًا، وتقييد تحويل الأرقام `1..6` إلى فهارس خيارات حين لا تكون الخيارات نفسها أرقامًا.

### `R3-02` — تعطيل خدمة CPU فوري دون مصادقة (`O(N×M)`) في `forms/drift-check` وتضخيم DOCX غير مقيّد في `forms/export-package`
- **الموضع:** [wisaa-forms-bridge.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-forms-bridge.mjs#L654-L764) و [wisaa-forms-bridge.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-forms-bridge.mjs#L190-L346) و [wisaa-api.js](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-api.js#L453-L489).
- **إعادة الإنتاج (مُحقَّقة عمليًا):**
  1. طلب `POST /api/wisaa/forms/drift-check` بلا مصادقة بحجم **90 كيلوبايت** فقط (أقل من سقف 128 KB) يحوي `1200` عنصرًا في `questionMap` و`1200` عنوان عمود غير مطابق في `headers` يُنفّذ `1,440,000` استدعاءً لـ `tokenSimilarity()` وقد استغرق **32,212 مللي ثانية (32.2 ثانية)** من وحدة المعالجة المتزامنة — ما يُسقط Cloudflare Worker فورًا بمهلة CPU.
  2. طلب `POST /api/wisaa/forms/export-package` بلا مصادقة بحجم **199 كيلوبايت** (4,000 سؤال مصغّر) يُكدّس كافة الفقرات في قسم DOCX واحد (متجاوزًا حد 100 قسم في `docx-export.mjs`) ليولّد ملف DOCX بحجم **3.9 ميجابايت** (~5.2 MB بصيغة Base64؛ ويصل إلى ~10+ MB عند حد 512 KB).
- **التوصية:** فرض سقف صارم للمدخلات (`<= 200` لسؤال/عمود في `detectFormsMapDrift` مع تجهيز التقطيع مرة واحدة خارج الحلقة المزدوجة، و`<= 200` سؤالًا و`<= 300` بندًا مُخرَجًا في `buildFormsInterchangePackage`) مع سقف إجمالي للفقرات وحجم XML داخل `buildArabicDocx`.

---

## ٢. النتائج عالية الخطورة (`HIGH`)

### `R3-03` — تسريب أفقي لسجلات المعلمين واختطاف الوقائع السلوكية داخل نطاق المدرسة
- **الموضع:** [wisaa-teacher-tools-service.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-teacher-tools-service.mjs#L413-L441) و [wisaa-teacher-tools-service.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-teacher-tools-service.mjs#L207-L218).
- **التحقق العملي (Miniflare D1):** أنشأ المعلم `T1` داخل المدرسة `school:sch_X` شاهد أداء وظيفي (`performance_evidence` مع `qrUrl`) وواقعة سلوكية (`behavior_incident`). استدعى المعلم `T2` (`role='teacher'` وليس مديرًا) المسار `GET /api/wisaa/teacher/records` فاسترجع جميع سجلات `T1` كاملةً (في تناقض مباشر مع `exportPerformancePortfolioDocx` في السطور `469` و`519–522` التي أعادت `404` للمعلم `T2` على الشاهد نفسه)، ثم نجح `T2` بإنشاء `behavior_referral` مرتبط برقم واقعة `T1` (`HTTP 201`).
- **التوصية:** تقييد `listTeacherRecords` وربط `incidentId` في `behavior_referral` بشرط `owner_id=?` متى لم يكن `actor.role === 'director'`.

### `R3-04` — نشر مجتمعي عام غير خاضع للمراجعة في قوالب Microsoft Forms بلا صلاحية مدير ولا فحص PII
- **الموضع:** [wisaa-forms-bridge.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-forms-bridge.mjs#L514-L558) و [wisaa-forms-bridge.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-forms-bridge.mjs#L565-L592).
- **التحقق العملي (Miniflare D1):** أرسل معلم خارجي في مساحة شخصية (`OUTSIDER`) طلب `POST /api/wisaa/forms/templates` مع `visibility: "community"` ورابط `forms.office.com` عشوائي، فقُبل بـ `HTTP 201` وظهر فورًا في `GET /api/wisaa/forms/templates` لمعلم آخر في مدرسة منفصلة تمامًا، بلا `pending_review` ولا فحص `actor.admin` ولا تنقية لبيانات الطلاب.
- **التوصية:** إضافة `review_status` إلى `wisaa_forms_templates` وتطبيق نفس سياسة المراجعة (`pending_review` لغير المدير، و`published` للمدير فقط، ورفض `school` دون `actor.schoolId`) وتنقية `questionMap` من بيانات الطلاب.

### `R3-05` — تسريب 100% من مفاتيح الإجابة في جولة مختبر اللغة (`GET /api/wisaa/language/round`)
- **الموضع:** [wisaa-lang-writing.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-lang-writing.mjs#L226-L324) و [language-lab-data.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/language-lab-data.mjs#L59-L121).
- **التحقق العملي:** يُرجع المسار الأنشطة الثلاثة للمفردات نفسها في حمولة JSON واحدة: يعرض `wordToArabic` الكلمة `wordEn` مع جملتها الكاملة `example` غير مقنّعة (`Hello, my name is Sami.`)، بينما يعرض `reverseFlashcard` و`spellingScramble` المعنى `meaningAr` مع الجملة المقنّعة `maskedExample` (`____, my name is Sami.`) و`scrambledLetters`. بمطابقة `example` مع `maskedExample` (أو بفرز حروف `wordEn` مقابل `scrambledLetters`) تم استرجاع **16 من 16 إجابة (100%)** عبر الكتب الأربعة (`we-can`, `top-goal`, `super-goal`, `mega-goal`).
- **التوصية:** إرجاع نشاط واحد فقط في كل طلب، أو حذف `example`/`maskedExample` ومنع جمع `wordEn` مع `meaningAr`+`scrambledLetters` للمجموعة نفسها في استجابة واحدة.

### `R3-06` — تعطل 3 ميزات أساسية في واجهة `/wisaa/learn` بسبب عدم تطابق العقود بين `wisaa-client.js` والخادم
- **الموضع:** [wisaa-api.js](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-api.js#L517) و [wisaa-client.js](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-client.js#L813-L853) و [wisaa-lang-writing.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-lang-writing.mjs#L1152-L1534) و [wisaa-lang-writing.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-lang-writing.mjs#L1792-L1810) و [wisaa-lang-writing.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-lang-writing.mjs#L1887-L2053).
- **التحقق العملي:**
  1. `GET /api/wisaa/writing/drafts`: يغلّف `wisaa-api.js:517` الناتج مرتين (`{drafts: {learnerId, count, drafts: [...]}}`) بينما يفحص العميل `r.data.drafts.length` (`undefined`)، فتظهر دائمًا رسالة «لا توجد مسودات محفوظة بعد» ويستحيل فتح أي مسودة محفوظة.
  2. `POST /api/wisaa/writing/evaluate`: يقرأ العميل `c.labelAr || c.criterion` و`c.noteAr || c.suggestionAr` بينما يعيد الخادم `c.nameAr` و`c.feedbackAr`، فيعرض المتصفح حرفيًا `• undefined: ` لكل المعايير الخمسة!
  3. `POST /api/wisaa/differentiate`: يقرأ العميل `d.policyNoteAr` (غير موجود؛ الصحيح `d.disclaimerAr`) و`v.scaffolds?.length` (`v.scaffolds` كائن وليس مصفوفة؛ الخطوات في `v.steps`)، فيُخفي إخلاء المسؤولية الإلزامي (عدم ادعاء التكافؤ السيكومتري وعدم تطبيق صيغ المقروئية الإنجليزية على العربية) ويُخفي جميع خطوات التمايز.
- **التوصية:** إزالة التغليف المزدوج في `wisaa-api.js:517`، ومواءمة أسماء الحقول في `wisaa-client.js:820,848,852`.

### `R3-07` — إخفاء فوري لموارد المكتبة المجتمعية ببلاغ واحد، وتسريب معرّف المُبلِّغ، وتجاوز خصوصية المسودات الخاصة
- **الموضع:** [wisaa-library.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-library.mjs#L349), [wisaa-library.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-library.mjs#L446), [wisaa-library.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-library.mjs#L522-L566).
- **التحقق العملي (Miniflare D1):**
  1. بلاغ واحد (`POST /api/wisaa/library/:id/flag`) من أي معلم عادي يُغيّر فورًا `review_status='flagged'` لمورد مجتمعي معتمد من المدير، فيختفي المورد من `GET /api/wisaa/library?visibility=community` ويعيد `/copy` حالة `404` لجميع المستخدمين (تخريب فوري لكامل المكتبة).
  2. يُخزَّن `{by: actor.teacherId, reason, at}` داخل `payload._reviewFlags` ولا يُحذف عند العرض المدرسي أو إعادة النشر (`republishedLeaksReporterId: true`).
  3. يتمكن مدير المدرسة (`role='director'`) من نشر مسودة `visibility='private'` لمعلم آخر (`HTTP 200`) رغم عدم ظهوره له في القائمة.
- **التوصية:** عدم إسقاط المورد المجتمعي تلقائيًا من بلاغ واحد مع منع تكرار البلاغ من نفس المعلم، فصل سجل البلاغات عن `payload_json` أو إخفاء `_reviewFlags` لغير المدير، وحصر نشر ومقارنة المسودات `private` بصاحبها فقط.

### `R3-08` — إتاحة الاختبارات المسوّدة (`draft`) للطلاب ووجود Oracle لاستخراج مفاتيح الاختبارات المقيدة (`restricted`)
- **الموضع:** [wisaa-assessments.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-assessments.mjs#L384-L386), [wisaa-assessments.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-assessments.mjs#L645-L685), [wisaa-assessments.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-assessments.mjs#L741-L748), [wisaa-assessments.mjs](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-assessments.mjs#L913-L975).
- **التحقق العملي (Miniflare D1):**
  1. اختبار بحالة `draft` و`policy: {restricted: true}` أُعيد كاملًا بـ `HTTP 200` عبر `GET /api/wisaa/assessments/join/:code` مع إرجاع **جميع النماذج الأربعة** (`formsReturnedCount: 4`).
  2. لأن `revealScoreOnSubmit` افتراضيًا `true` فإن `hideScore` يصبح `false` حتى مع `restricted: true`، فأعاد `POST .../submit` حقل `isCorrect` لكل سؤال (`probe1IsCorrect: false`, `probe2IsCorrect: true`) دون أي حد للمحاولات أو مصادقة طالب.
- **التوصية:** رفض `status !== 'assigned'`، وإرجاع `selectedForm` فقط، وإخفاء `isCorrect`/`earnedPoints` على مستوى البند (أو كليًا) في الوضع `restricted: true`، وربط التسليم بجلسة/قفل محاولة لمنع التخمين الآلي وتلويث جدول التسليمات.

---

## ٣. النتائج متوسطة ومنخفضة الخطورة (`MEDIUM` / `LOW`)

- **`R3-09` [MEDIUM] — تزييف الإتقان المستقل بين كتب مختبر اللغة وخلل `itemKey` وسباق الكوكيز في الواجهة** ([wisaa-lang-writing.mjs:644](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-lang-writing.mjs#L644), [wisaa-client.js:595-599](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-client.js#L595-L599)): إرسال إجابات `we-can` مع `itemKey: 'round:mega-goal:mg-u1'` سُجّل كـ `independent_mastery` لكتاب `mega-goal`! وفي العميل، نقر الأصوات المتقاربة والمفردات يرسل `word:<word>` بلا `bookId`/`unitId`/`phonics:` فلا تُحتسب في ملخصاتها، مع إطلاق `viewed` و`listened` متزامنين قبل حفظ كوكي المتعلم.
- **`R3-10` [MEDIUM] — تيتم مسودات الكتابة المتزامنة بلا إنترنت وسباق تكرار المزامنة** ([wisaa-offline-sync.mjs:48-90](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-offline-sync.mjs#L48-L90)): تُحفظ `writing_draft` بمعرّف `learner_id = actor.teacherId` فتُرجع `PATCH /api/wisaa/writing/drafts/:id` حالة `404` حتى بعد `/api/wisaa/learn/claim` (الذي يحتفظ بمعرّف `lrn_...`). كما أن فحص `SELECT` قبل الإدراج يسمح بتكرار السجلات عند إرسال دفعتين متزامنتين بنفس `clientSyncId`.
- **`R3-11` [MEDIUM] — تصنيف وضع `free` (`expires_at = 0`) في المعاينة الخاصة خطأً كاشتراك منتهٍ (`expired`)** ([wisaa-entitlements.mjs:114](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-entitlements.mjs#L114), [private-review-adapter.js:149](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/private-review-adapter.js#L149)): لأن `0 <= now` يُعدّ `expired: true`، يُقفل المساعد الذكي بـ `403` بدل منح حصة الباقة المجانية (`3`).
- **`R3-12` [MEDIUM] — عدم ربط كوكيز وِساع في المعاينة الخاصة بـ `user_key` وعدم إبطالها على الخادم عند تسجيل الخروج** ([private-review-adapter.js:166-180](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/private-review-adapter.js#L166-L180), [review-entry.js:416-421](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/review-entry.js#L416-L421)): على خلاف كوكي الطالب المربوط بـ `review81_native_student_owners`، تُمرَّر كوكيز `wisaa_learner` و`wisaa_live` لأي مستخدم Sites يشارك المتصفح، ولا تُبطل الرموز في D1 عند الخروج.
- **`R3-13` [MEDIUM] — تسريب الإجابات نصيًا داخل `media.alt` في 3 بنود تفاعلية من `/api/wisaa/learn/start`** ([question-samples.mjs:156-189](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/question-samples.mjs#L156-L189), [wisaa-learning.mjs:40-47](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-learning.mjs#L40-L47)): بنود `smp-word-image` (`(شمس)`، `(شجرة)`، `(سمكة)`) و`smp-image-labeling` (`A عند الزهرة، B عند الساق، C عند الجذور`) و`smp-counting` (`سبع دوائر`) تذكر الإجابة نصًا داخل `alt`.
- **`R3-14` [MEDIUM] — أخطاء ربط وصدق إضافية في الاستوديو وأدوات المعلم** ([wisaa-client.js:251](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-client.js#L251), [wisaa-client.js:515-518](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-client.js#L515-L518), [wisaa-pages.mjs:318-341](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-pages.mjs#L318-L341)): يعرض «اعرض بنكي الدائم» المعرّف الخام `bq_...` بدل `q.stem` (لأنه يقرأ `q.payload?.stem`)؛ كما يُثبّت زر الحضور في أدوات المعلم سجلًا وهميًا `{studentRef: 'طالب 1', state: 'present'}` دون إدخال المعلم، ولا يوجد حقل `incidentId` للإحالة السلوكية.
- **`R3-15` [LOW] — غياب `LIMIT` في استعلامات المتعلم، ونقص قائمة مفاتيح PII، وعدم تطبيع العربية قبل فحص التشخيص السريري** ([wisaa-lang-writing.mjs:738,1796](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-lang-writing.mjs#L1796), [wisaa-library.mjs:22-49](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-library.mjs#L22-L49), [wisaa-teacher-tools-service.mjs:106](file:///c:/Users/ANAS/Downloads/NAFES/wisaa-wip/project/cloudflare/published81/wisaa/wisaa-teacher-tools-service.mjs#L106)).

---

## ٤. عناصر التحقق التي اجتازت التدقيق بنجاح
- **الملفات المجمّدة (`14` ملفًا وما حولها في `cloudflare/published81/modules/` و`static-snapshot/assets/`):** سليمة 100% دون أي تعديل (`git diff 023b119..e45a2ca` فارغ).
- **توافق Cloudflare Workers:** صفر استيرادات `node:*` في شيفرة التشغيل تحت `cloudflare/published81/`.
- **الحماية من SQLi وXSS وCSRF:** جميع استعلامات SQL مُقيَّدة بـ `.bind()`، ولا يوجد أي `innerHTML`/`outerHTML`/`eval` في `wisaa-client.js` أو `wisaa-pages.mjs`، وجميع مسارات الكتابة للمعلمين تفرض `Origin` + `Sec-Fetch-Site` + `X-CSRF-Token`، ومسارات الكوكيز تفرض `sameOriginCookieWrite`.
- **حماية قفل الأقسام المحسوبة وكراسة الطالب وانتهاء الباقة:** `PATCH /api/wisaa/reports/:id` يمنع تعديل أو حذف الأقسام `computed: true`؛ كراسة الطالب `.docx` خالية من أسماء الزملاء ومفاتيح الإجابة؛ وانتهاء الباقة (`expired`) يمنع التوليد الجديد مع إبقاء القراءة وتصدير `.docx` متاحَين.
- **مخططا القاعدة:** `0013_wisaa_complete.sql` و`drizzle/0008_review81_wisaa_complete.sql` متطابقان ومتوافقان مع `review81-database.js`.

---

## التحقق اللاحق بعد الإصلاح (Re-Verification)

**الحكم النهائي بعد إعادة التحقق:** **`LOCALLY_SOUND` (سليم محليًا — لا توجد عوائق BLOCKER أو HIGH متبقية)**

أُجري تدقيق هجومي مستقل على كامل الفارق `git diff e45a2ca` (17 ملف تشغيل ومخطط قاعدة بيانات) مع إعادة تشغيل اختبارات الاستغلال السابقة ومحاولات الالتفاف تجريبيًا على `Node` و`Miniflare D1`:

### ١. حالة إغلاق النتائج (`R3-01` .. `R3-15`)
- **`R3-01` [BLOCKER] — مغلق:** يتحقق `parseExternalAiResponse` من المطابقة النصية المباشرة للخيارات قبل تحويل الحروف، وأُزيلت الأرقام `'1'..'6'` من `OPTION_LETTER_INDEX`؛ مثال الاستوديو الافتراضي يُنتج الآن `answerKey: '4'` و`الإجابة: ب` تُنتج `'الرياض'`.
- **`R3-02` [BLOCKER] — مغلق:** `detectFormsMapDrift` يرفض `> 200` عنصر (`422 forms_drift_input_too_large`) مع حساب التقطيع مسبقًا (زمن أسوأ حالة `200×200` هبط من **32,212 ms** إلى **33 ms**)؛ `buildFormsInterchangePackage` يرفض `> 200` سؤال و`> 300` بند مولّد (حتى مع 50,000 `subQuestions` يرفض بـ `422` قبل بناء DOCX)؛ و`buildArabicDocx` يفرض حدًا أقصى `2500` فقرة (`413 docx_limit_exceeded`).
- **`R3-03` [HIGH] — مغلق:** `listTeacherRecords` وربط `incidentId` في `behavior_referral` يفرضان `owner_id=?` لغير مدير المدرسة (تأكيد عملي: `t2SeesT1Records: false`, `t2HijackStatus: 404`, `dirSeesT1Records: true`).
- **`R3-04` [HIGH] — مغلق:** أُضيف عمود `review_status` وفهرسه في `0013_wisaa_complete.sql` و`wisaa-schema-v2.sql` و`0008_review81_wisaa_complete.sql`؛ النطاق `school` بلا مدرسة يُرفض (`403`)، و`questionMap` الحاوي على مفاتيح PII يُرفض (`422`)، ونشر غير المدير في `community` يُقيَّد بـ `pending_review` ولا يظهر عالميًا.
- **`R3-05` [HIGH] — مغلق:** أُزيل `example` من `wordToArabic`، ويعيد `GET /api/wisaa/language/round` نشاطًا واحدًا فقط في كل استجابة دون إقران `wordEn` بـ `maskedExample`/`scrambledLetters`.
- **`R3-06` [HIGH] — مغلق:** أُزيل التغليف المزدوج في `GET /api/wisaa/writing/drafts` (`isArrayDrafts: true`)، وطُوبقت حقول `wisaa-client.js` مع `nameAr`/`feedbackAr` و`disclaimerAr`/`readabilityFormulaPolicy.noteAr`/`steps`/`hint`.
- **`R3-07` [HIGH] — مغلق:** بلاغ واحد من معلم عادي لا يُخفي المورد المجتمعي المعتمد (`flag1Delisted: false`, `copyAfter1FlagStatus: 201`) مع منع تكرار البلاغ من نفس المعلم والإحالة للمراجعة عند 3 بلاغات مميزة أو بلاغ مدير؛ `_reviewFlags` مخفية لغير المدير وتُحذف عند إعادة النشر؛ ولا يملك المدير نشر أو فحص مسودة `private` لزميل (`404`).
- **`R3-08` [HIGH] — مغلق:** تُرفض المسودات (`404`) ويُمنع البحث بـ `id` الداخلي (`shareCodeOnly: true` -> `404`)؛ يُرجع `join` النموذج المختار فقط دون `forms[]`؛ وفي الوضع `restricted: true` تُحجب `isCorrect`/`earned`/`autoGradedPoints` كليًا (`null`) ويُمنع تكرار تسليم الطالب نفسه (`409`).
- **`R3-09` [MEDIUM] — مغلق:** يُشتق `itemKey` لـ `round_completed` حصريًا على الخادم (`round:${book.id}:${unit.id}` -> فشل تزييف `mega-goal`)، وأُضيفت `data-item-key`/`data-book-id`/`data-unit-id` مع `await` لـ `viewed` قبل `speak`.
- **`R3-10` [MEDIUM] — مغلق:** تحفظ `writing_draft` المتزامنة تحت `lrn_...` مربوط بـ `claimed_by` مع إتاحة الوصول عبر `resolveWritingLearner` (`syncedDraftListed: true`, `syncedDraftPatchStatus: 200`)، ويُحجز مفتاح المزامنة ذريًا قبل التنفيذ (`concurrentReportRowsCreated: 1`).
- **`R3-11` [MEDIUM] — مغلق:** معاملة `expires_at <= 0` كوضع مجاني أعادت `tier: 'free'` (`aiDailyLimit: 3`).
- **`R3-12` [MEDIUM] — مغلق:** رُبطت كوكيز وِساع في المعاينة الخاصة ببادئة `user_key` لمنع التوارث بين حسابات Sites، وأُضيف إبطال `token_hash` في D1 عند الخروج في المسارين الرسمي والمعاينة الخاصة (`afterLogoutReplayStatus: 401`).
- **`R3-13` [MEDIUM] — مغلق:** استُبدلت نصوص `media.alt` الكاشفة للإجابة في العينات الأربع بأوصاف محايدة.
- **`R3-14` [MEDIUM] — مغلق:** يعرض بنك الاستوديو `q.stem`، وأُزيل الحضور الافتراضي الوهمي `طالب 1` لصالح إدخال صريح إلزامي مع حقل `tr-incident-id` للإحالة السلوكية.
- **`R3-15` [LOW] — مغلق:** أُضيفت `LIMIT 500` / `LIMIT 50`، ووُسّعت `FORBIDDEN_NORM_KEYS`، وطُبّعت العربية قبل فحص التشخيص السريري (`إكتئاب/توحّد/فَصام` -> `422`).

### ٢. فحص عدم إدخال عيوب جديدة
- الملفات المجمّدة في `cloudflare/published81/modules/` و`static-snapshot/assets/` ما زالت دون أي تعديل (`git diff e45a2ca` فارغ).
- صفر استيرادات `node:*` في شيفرة التشغيل، وصفر `innerHTML` أو استعلامات SQL غير مُقيَّدة.
- **ملاحظتان ثانويتان (`LOW` غير معطّلتين للتحسين المستقبلي فقط):** (أ) إعادة تصفير `flags_count = 0` عند إعادة نشر المدير لمورد مكتبي في `publishLibraryItem`، (ب) فحص حد `questionMapEntries.length > 300` داخل حلقة `subQuestions` للرفض الفوري في `< 1 ms` بدل `408 ms`.
