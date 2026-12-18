# تشغيل وتطوير منصة «وِساع» (`v5.0`)

هذا المجلد (`project/`) هو المصدر الفعلي لمنصة **«وِساع» v5.0** على Cloudflare Workers + D1 + Static Assets. راجع [دليل التسليم الشامل](../WISAA_HANDOFF_V5_AR.md) و[تعليمات الوكلاء](AGENTS.md) و[دليل التشغيل](docs/wisaa/OPERATIONS_AR.md).

## التثبيت والبناء والتشغيل المحلي

يتطلب **Node.js `>= 22.13.0`**:

```bash
npm ci
node scripts/build-public81-draft.mjs --static-snapshot static-snapshot
node scripts/dev-public81-draft.mjs --no-build --host 127.0.0.1 --port 8787 --teacher-qa --plan-qa
```

- الواجهة الرئيسية: `http://127.0.0.1:8787/wisaa`
- حسابات التجربة المحلية: `http://127.0.0.1:8787/qa-teacher.html`

## أوامر البناء والتحقق

| الغرض | الأمر |
|---|---|
| بناء حزمة Cloudflare Workers الإنتاجية | `node scripts/build-public81-draft.mjs --static-snapshot static-snapshot` |
| تشغيل البناء الجاهز محليًا | `npm start -- --host 127.0.0.1 --port 8787` |
| فحوص المنصة والأنواع والصوتيات وOMR | `node scripts/check-wisaa-platform.mjs` · `check-wisaa-question-types.mjs` · `check-wisaa-initiatives-audio.mjs` · `check-wisaa-omr.mjs` |
| فحوص التكامل والمرحلة 4 والعمليات | `node scripts/check-wisaa-complete.mjs` · `check-wisaa-phase4.mjs` · `check-wisaa-rc-ops.mjs` · `check-wisaa-integration.mjs` |
| تمرين الترقية والتراجع والاستعادة | `node scripts/rehearse-wisaa-release-recovery.mjs` |
| فحوص المتصفح والمرئيات (Chrome CDP) | `node scripts/check-wisaa-browser-e2e.mjs` · `node scripts/capture-wisaa-visual.mjs <URL> --strict` |
| فحص مستندات Word/PDF (Windows + Word 16) | `node scripts/check-wisaa-documents.mjs` |

## ضوابط أساسية
- الإبقاء على حجم `dist/public-draft/worker.js` المضغوط (`gz9`) `<= 2.75 MiB`.
- عدم تعديل وحدات `cloudflare/published81/modules/` الـ 14 المجمّدة.
- عدم كتابة أي مفاتيح API أو أسرار في الملفات المتتبّعة.
