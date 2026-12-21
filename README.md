# منصة «وِساع» (`v6` — فرع المراجعة الخاصة)

المستودع الرسمي لمنصة **«وِساع»** التعليمية السعودية (اختبارات، جدول مواصفات، طباعة A4 وتصدير Word `.docx`، تصحيح ضوئي OMR، شهادات، خطط علاجية، مبادرات صوتية، وتقارير مدرسية وأسرية) مبنية على **Cloudflare Workers + D1 + Static Assets**.

> **حالة النشر العام:** `PUBLIC RELEASE AUTHORIZATION = NOT AUTHORIZED` — الفرع الحالي **`review/wisaa-v6-exams-overhaul`** مخصّص للمراجعة المستقلة والمعاينة المحلية المعزولة فقط (انطلاقًا من خط الأساس `47c7156` لنسخة `v5.0` على `main`).

## وثائق المراجعة الخاصة (`v6`)

| المستند | الغرض |
|---|---|
| [REVIEW-GUIDE.md](REVIEW-GUIDE.md) | خريطة المراجعة المستقلة وأهم المجالات والثوابت الهندسية |
| [LOCAL-SETUP.md](LOCAL-SETUP.md) | خطوات الاستنساخ والبناء والتشغيل المحلي المعزول وحسابات الاختبار الاصطناعية |
| [CHANGELOG-V6.md](CHANGELOG-V6.md) | سجل تغييرات `v6` الكامل منذ خط الأساس `47c7156` |
| [TESTING-GUIDE.md](TESTING-GUIDE.md) | حزم الاختبارات الآلية والتحقق السلبي واختبارات المتصفح والمستندات |
| [ARCHITECTURE.md](ARCHITECTURE.md) | المعمارية، فصل المحتوى عن الإخراج الطباعي، وخريطة الوحدات والترحيلات |
| [KNOWN-LIMITATIONS.md](KNOWN-LIMITATIONS.md) | القيود المعروفة وبوابات التحقق الخارجية (`EXT-01..03`) والإطلاق العام (`EB-01..07`) |
| [.env.example](.env.example) | قائمة المتغيرات البيئية والاختيارية بقيم نموذجية آمنة فقط (صفر أسرار) |

- **توثيق الأساس (`v5.0`):** [WISAA_HANDOFF_V5_AR.md](WISAA_HANDOFF_V5_AR.md)
- **تعليمات الوكلاء والمطورين:** [AGENTS.md](AGENTS.md) · [project/AGENTS.md](project/AGENTS.md)
- **توثيق التشغيل والتصميم:** [project/docs/wisaa/OPERATIONS_AR.md](project/docs/wisaa/OPERATIONS_AR.md) · [project/docs/wisaa/BRAND_GUIDELINES_AR.md](project/docs/wisaa/BRAND_GUIDELINES_AR.md)

## البدء السريع للمعاينة المحلية المعزولة (Node.js `>= 22.13.0`)

```bash
cd project
npm ci
node scripts/build-public81-draft.mjs --static-snapshot static-snapshot
node scripts/dev-public81-draft.mjs --no-build --host 127.0.0.1 --port 8787 --teacher-qa --plan-qa --teacher-bank-qa
```

- يعمل الخادم على قاعدة **D1/SQLite محلية مؤقتة ومعزولة** دون أي بيانات إنتاج أو مفاتيح سرية.
- افتح `http://127.0.0.1:8787/wisaa/home` (ولحسابات الاختبار الاصطناعية المحلية فقط: `http://127.0.0.1:8787/qa-teacher.html`).
- لا يُنشر هذا الفرع عامًا (`wrangler deploy` محظور دون تفويض صريح من المالك).

## بنية المستودع

| المسار | الوصف |
|---|---|
| `project/cloudflare/published81/wisaa/` | شيفرة منصة وِساع (API، واجهات، محرك بحث عربي، محرر طبيعي، DOCX/OMR/شهادات/Forms، أصول صوتية وبصرية) |
| `project/cloudflare/published81/modules/` | 14 وحدة أساسية مجمّدة لـ «نافس» محفوظة بالبايت (`FROZEN_DIFF_LEN = 0` — لا تُعدّل) |
| `project/cloudflare/migrations/` | ترحيلات قاعدة D1 غير الهدّامة (`0001..0015`) |
| `project/static-snapshot/` | لقطة الأصول الثابتة الموثّقة بالبصمات ومناهج PDF |
| `project/scripts/` | سكربتات البناء وبوابات الاختبار والتحقق |
| `project/docs/wisaa/` | المراجع المعمارية والتجارية وإيصالات التحقق (`.json`) |

## التحقق السريع

من داخل `project/` بعد البناء:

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

للتفاصيل الكاملة حول اختبارات المتصفح (Chrome CDP)، وإعادة فتح `.docx` عبر Microsoft Word 16 COM، والاختبارات السلبية، راجع [TESTING-GUIDE.md](TESTING-GUIDE.md).
