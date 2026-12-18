# منصة «وِساع» (`v5.0`) — المستودع المستقل

المستودع الرسمي لمنصة **«وِساع»** التعليمية السعودية (اختبارات، جدول مواصفات، طباعة A4 وتصدير Word `.docx`، تصحيح ضوئي OMR، شهادات، خطط علاجية، مبادرات صوتية، وتقارير مدرسية وأسرية) مبنية على **Cloudflare Workers + D1 + Static Assets**.

- **الفرع الرئيسي:** `main`
- **توثيق التسليم والحالة الكاملة (`v5.0`):** [WISAA_HANDOFF_V5_AR.md](WISAA_HANDOFF_V5_AR.md)
- **تعليمات الوكلاء والمطورين:** [AGENTS.md](AGENTS.md) · [project/AGENTS.md](project/AGENTS.md)
- **توثيق التشغيل والتصميم:** [project/docs/wisaa/OPERATIONS_AR.md](project/docs/wisaa/OPERATIONS_AR.md) · [project/docs/wisaa/BRAND_GUIDELINES_AR.md](project/docs/wisaa/BRAND_GUIDELINES_AR.md)

## البدء السريع (Node.js `>= 22.13.0`)

```bash
cd project
npm ci
node scripts/build-public81-draft.mjs --static-snapshot static-snapshot
node scripts/dev-public81-draft.mjs --no-build --host 127.0.0.1 --port 8787 --teacher-qa --plan-qa
```

افتح `http://127.0.0.1:8787/wisaa` (وللدخول بحسابات اختبار محلية: `http://127.0.0.1:8787/qa-teacher.html`).

## بنية المستودع

| المسار | الوصف |
|---|---|
| `project/cloudflare/published81/wisaa/` | شيفرة منصة وِساع (API، واجهات، محرك بحث عربي، DOCX/OMR/شهادات، أصول صوتية وبصرية) |
| `project/cloudflare/published81/modules/` | 14 وحدة أساسية مجمّدة لـ «نافس» محفوظة بالبايت (لا تُعدّل) |
| `project/cloudflare/migrations/` | ترحيلات قاعدة D1 (`0001..0014`) |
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

للتفاصيل الكاملة حول الثوابت التقنية وقائمة الإطلاق التجاري (`EB-01..EB-07`) راجع [WISAA_HANDOFF_V5_AR.md](WISAA_HANDOFF_V5_AR.md).
