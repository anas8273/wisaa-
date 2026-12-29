# وِساع | الاختبارات والمكتبة التعليمية

تفتح المنصة على /wisaa/home. يبدأ المحرّر في /wisaa/create بمسودة عامة، وتتوفر عينة العلوم اختياريًا لمن يملك صلاحية التعليم. يعمل الموقع خلف بوابة المالك الخاصة فقط مع قاعدة DB. لا ترفع هذه النسخة إلى نطاق مفتوح.

تحتاج إعادة البناء إلى المجلد المحلي static-snapshot المطابق لـ static-source.json. شغّل بالترتيب

```sh
node scripts/prepare-private-teacher-sample.mjs
node scripts/build-public81-draft.mjs --static-snapshot static-snapshot
node scripts/build-wisaa-private-v28.mjs
node scripts/check-private-teacher-sample.mjs --built
node scripts/check-unified-host35.mjs
node scripts/check-client-expansion-v35.mjs dist
node scripts/check-science-packaged-v35.mjs
```

تستخدم الفحوص قاعدة منعزلة. يفحص /__wisaa_status اتصال DB وملفات الواجهة وبصمة أداة المعلّم من دون إنشاء حساب أو حفظ إجابات. تتطلب الأداة بيئة بايثون ولينكس رسومية ومتصفحًا متوافقًا وتسجيل دخول معلّم في Microsoft. لا يثبت الفحص المحلي نجاح الإنشاء في حساب Microsoft فعلي.
