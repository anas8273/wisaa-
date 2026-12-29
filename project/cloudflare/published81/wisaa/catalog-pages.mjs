// Wisa'a catalog pages (SSR). Every count comes from catalog-lib.mjs (Nafes + Wisa'a original bank) or WISAA_TRACKS.
import {appLayout, esc, svg, ico, breadcrumbs, banner, AR_DIGITS, WISAA_CONTACT, ASSET_VER} from './wisaa-shell.mjs';
import {WISAA_TRACKS} from './content-engine.mjs';
import {
  learnerView, STAGES, GRADES, SUBJECTS, TERM_AR, SOURCE_AR, WISAA_ORIGINAL_SOURCE_AR, sourceLabelFor, EXAM_TYPES, EXAM_TYPE_AR, EXAM_TYPE_FULL_AR,
  TOTAL_MODELS, TOTAL_ITEMS, gradeById, stageById, subjectById, modelById, modelsWhere, unitsFor,
  gradesWithModels, modelStats, publicItems, passageById, KIND_AR, normAr, FORM_LABELS, firstStem, pageEstimate, nPages, COMMUNITY_SOURCE_AR, COMMUNITY_TYPE_AR, catalogCoverage, catalogScopeRequest, ACTIVE_EDITION,
} from './catalog-lib.mjs';
import {
  WISAA_MONO_PRINT_SVG, renderMathHtml, isEnglishModel, isMostlyLatin, optionLettersFor, optionLayoutKind,
} from './doc-math-qr.mjs';

const AR = n => AR_DIGITS(n);
export const nQ = n => (n === 1 ? 'سؤال واحد' : n === 2 ? 'سؤالان' : n >= 3 && n <= 10 ? `${AR(n)} أسئلة` : `${AR(n)} سؤالًا`);
export const nM = n => (n === 0 ? 'لا نماذج بعد' : n === 1 ? 'نموذج واحد' : n === 2 ? 'نموذجان' : (n % 100 >= 3 && n % 100 <= 10) ? `${AR(n)} نماذج` : `${AR(n)} نموذجًا`);
const nG = n => (n === 1 ? 'صف واحد' : n === 2 ? 'صفّان' : n <= 10 ? `${AR(n)} صفوف` : `${AR(n)} صفًا`);
const nU = n => (n === 1 ? 'وحدة واحدة' : n === 2 ? 'وحدتان' : n <= 10 ? `${AR(n)} وحدات` : `${AR(n)} وحدة`);
const STYLES = ['/wisaa/catalog.css'];
const APP_JS = ['/wisaa/catalog-app.js'];
const chev = `<span class="wisaa-chev">${svg('chevron', 20)}</span>`;
const subCls = m => 'wisaa-sub-' + (subjectById(m.subject)?.sub || 'other');
const enc = encodeURIComponent;
const gradeHref = g => '/wisaa/browse/grade/' + enc(g);
const subjHref = (g, s) => gradeHref(g) + '/' + enc(s);

function page(o) { return appLayout({styles: STYLES, scripts: APP_JS, context: 'teacher', ...o}); }

const clipText = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const isMostlyLatinStr = s => {
  const t = String(s || '');
  const latin = (t.match(/[A-Za-z]/g) || []).length;
  const arabic = (t.match(/[\u0600-\u06FF]/g) || []).length;
  return latin > arabic * 2 && latin > 6;
};
export function modelCard(m, {source = false} = {}) {
  m=learnerView(m);
  const et = m.examType || 'nafes';
  const etLabel = m.practiceOnly ? 'تدريب إضافي' : EXAM_TYPE_AR[et] || TERM_AR[m.term] || '';
  const termLabel = TERM_AR[m.term] || '';
  const extraSyns = [
    m.term === 1 ? 'ف1 الفترة الاولى الفصل الاول' : m.term === 2 ? 'ف2 الفترة الثانية الفصل الثاني' : '',
    m.subject === 'reading' ? 'عربي عربية لغتي قراءة كفايات' : '',
    m.subject === 'english' || m.subject === 'step_en' ? 'انجليزي انقليزي english' : '',
    m.track === 'step' || et === 'step' ? 'ستيب step قياس' : '',
    m.track === 'qudrat' || et === 'qudrat' ? 'قدرات قياس كمي لفظي' : '',
    m.track === 'tahsili' || et === 'tahsili' ? 'تحصيلي قياس' : '',
    m.track === 'nafes' || et === 'nafes' ? 'نافس' : '',
    m.track === 'professional-license' || et === 'license' ? 'رخصة مهنية قياس' : '',
    m.track === 'mawhiba' || et === 'mawhiba' ? 'موهبة قياس' : '',
  ];
  const text = normAr([m.title, m.unitAr, m.gradeAr, m.subjectAr, etLabel, termLabel, ...(m.skills || []), ...extraSyns].filter(Boolean).join(' '));
  const pages = pageEstimate(m.count);
  const kinds = Object.keys(modelStats(m).kinds || {}).join(',');
  const srcKey = m.community ? 'community' : m.source === 'wisaa_original_bank' ? 'wisaa' : 'nafes';
  const firstIt = publicItems(m)[0] || null;
  const stem = clipText(firstIt?.q || firstStem(m), 74);
  const ltrStem = isEnglishModel(m) || isMostlyLatinStr(stem);
  const miniLets = optionLettersFor(ltrStem);
  const opts = Array.isArray(firstIt?.o) && firstIt.o.length ? firstIt.o.slice(0, 4) : ['', '', '', ''];
  const optsHtml = opts.map((o, k) => `<span class="wc-mini-opt"><b>${miniLets[k] || ''}</b><span class="wc-mini-ot">${renderMathHtml(clipText(o, 16) || '···', {ltrParagraph: ltrStem})}</span></span>`).join('');
  const stageBucket = m.gradeId ? m.stage : 'general';
  return `<a class="wisaa-mcard ${subCls(m)} wc-mcard" href="/wisaa/model/${enc(m.id)}" data-id="${esc(m.id)}" data-stage="${esc(stageBucket)}" data-grade="${esc(m.gradeId)}" data-subject="${esc(m.subject)}" data-unit="${esc(m.unitId)}" data-term="${esc(m.term)}" data-exam-type="${esc(et)}" data-count="${esc(m.count)}" data-pages="${pages}" data-kinds="${esc(kinds)}" data-text="${esc(text)}" data-src="${srcKey}">
 <div class="wisaa-mthumb"><span class="wisaa-mbadge wisaa-mbadge--count">${esc(nQ(m.count))}</span><span class="wisaa-mbadge wisaa-mbadge--tag">${esc(et === 'nafes' ? (TERM_AR[m.term] || etLabel) : etLabel)}</span><div class="wisaa-mthumb-paper wc-mini wc-a4-mini" aria-hidden="true"><div class="wc-mini-hdr"><span class="wc-mini-gov">${ltrStem ? 'Exam Sheet' : 'نموذج اختبار'}</span><span class="wc-mini-pill">${esc(clipText(m.subjectAr, 16))}</span><span class="wc-mini-grd">${esc(clipText(m.gradeAr, 16))}</span></div><div class="wc-mini-q"${ltrStem ? ' dir="ltr"' : ''}><span class="wc-mini-qn">${ltrStem ? '1' : '١'}</span><b class="wc-mini-stem">${renderMathHtml(stem, {ltrParagraph: ltrStem})}</b></div><div class="wc-mini-opts"${ltrStem ? ' dir="ltr"' : ''}>${optsHtml}</div></div><span class="wisaa-mbadge wc-mbadge-pages" title="عدد صفحات الطباعة التقريبي">${esc(nPages(pages))}</span></div>
 <div class="wisaa-mbody"><strong>${esc(m.title)}</strong><div class="wisaa-mtags"><span>${esc(m.gradeAr)}</span><span>${esc(m.subjectAr)}</span><span>${esc(m.unitAr)}</span></div>${source ? `<span class="wisaa-mmeta">${esc(sourceLabelFor(m))}</span>` : ''}</div>
</a>`;
}

function stageGridHtml(fullNames = false) {
  const counts = STAGES.map(s => modelsWhere({stage: s.id}).filter(m => m.gradeId).length);
  const stageTotal = counts.reduce((a, b) => a + b, 0);
  const qiyasCount = TOTAL_MODELS - stageTotal;
  const qiyasTracks = new Set(modelsWhere({}).filter(m => !m.gradeId).map(m => m.track).filter(Boolean)).size;
  const cards = STAGES.map((s, idx) => {
    const grades = GRADES.filter(g => g.stage === s.id).length;
    const count = counts[idx];
    return `<a class="wc-stage-tile wc-stage-tile--${s.tone}" href="/wisaa/browse/${s.id}" data-stage-card="${s.id}" data-reveal data-tilt><div class="wc-stage-top"><span class="wc-stage-ico">${svg(s.icon, 22)}</span><span class="wc-stage-dot" aria-hidden="true"></span></div><strong>${esc(fullNames ? s.full : s.ar)}</strong><small>${esc(nG(grades))} · ${esc(count ? nM(count) : 'قريبًا')}</small><span class="wc-stage-foot"><span>استعرض الصفوف</span>${chev}</span></a>`;
  }).join('');
  const qiyasCard = `<a class="wc-stage-tile wc-stage-tile--amber" href="/wisaa/category/qiyas" data-stage-card="qiyas" data-reveal data-tilt><div class="wc-stage-top"><span class="wc-stage-ico">${svg('target', 22)}</span><span class="wc-stage-dot" aria-hidden="true"></span></div><strong>اختبارات قياس والقدرات</strong><small>${esc(AR(qiyasTracks))} مسارات · ${esc(nM(qiyasCount))}</small><span class="wc-stage-foot"><span>قدرات · تحصيلي · STEP</span>${chev}</span></a>`;
  return {html: cards + qiyasCard, counts, stageTotal, qiyasCount};
}

// ---------- 1. App home (Calm 3-Zone Executive Teacher Cockpit) ----------
function curatedHomeModels() {
  const picks = [
    modelsWhere({gradeId: 'm3', subject: 'math'})[0],
    modelsWhere({gradeId: 'p6', subject: 'math'})[0],
    modelsWhere({gradeId: 's1', subject: 'physics'})[0],
    modelsWhere({track: 'nafes', subject: 'science'})[0] || modelsWhere({track: 'nafes'})[0],
    modelsWhere({track: 'qudrat'})[0],
    modelsWhere({track: 'tahsili'})[0],
  ].filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const m of [...picks, ...modelsWhere({})]) {
    if (!m || seen.has(m.id)) continue;
    seen.add(m.id);
    out.push(m);
    if (out.length >= 6) break;
  }
  return out;
}

export function renderHome() {
  const nafesCount = modelsWhere({track: 'nafes'}).length;
  const sg = stageGridHtml(false);
  const featuredModel = curatedHomeModels()[0];
  const quickLaunches = [
    ['/wisaa/create', 'spark', true, 'أنشئ اختبارًا', 'من طلبك، أو نصّك، أو بنك الأسئلة'],
    ['/wisaa/student', 'play', false, 'تدرّب على مهارة', 'اختر نموذجًا وابدأ التدريب'],
    ['/wisaa/browse', 'bookOpen', false, 'استكشف المكتبة', 'نماذج حسب الصف والمادة والمسار'],
  ];
  const loopStages = [
    ['/wisaa/blueprint', '٠١', 'المواصفات', 'توزيع الأوزان وبلوم'],
    ['/wisaa/create', '٠٢', 'التصميم والطباعة', 'راجع ورقتك ومفتاحها'],
    ['/wisaa/grading', '٠٣', 'التطبيق والتصحيح', 'OMR وجلسة صفية'],
    ['/wisaa/analytics', '٠٤', 'التحليل والعلاج', 'نور · خطط · شهادات'],
  ];
  const stageJumps = [
    ['/wisaa/browse/primary', 'الابتدائية', sg.counts[0], false],
    ['/wisaa/browse/middle', 'المتوسطة', sg.counts[1], false],
    ['/wisaa/browse/secondary', 'الثانوية', sg.counts[2], false],
    ['/wisaa/category/qiyas', 'قياس ونافس', sg.qiyasCount + nafesCount, true],
  ];
  const curatedCards = curatedHomeModels().map(m => `<article class="wisaa-card wh-curated-card">
   <div class="wh-curated-top"><span class="wh-curated-tag">${esc(m.subjectAr)}</span><span class="wh-curated-count">${esc(nQ(m.count))}</span></div>
   <h3>${esc(m.title)}</h3>
   <p class="wisaa-muted">${esc([m.gradeAr, m.unitAr].filter(Boolean).join(' · '))}</p>
   <div class="wh-curated-acts">
    <a class="wisaa-btn wisaa-btn-primary" href="/wisaa/model/${enc(m.id)}/play">ابدأ التدريب</a>
    <a class="wisaa-btn wisaa-btn-ghost" href="/wisaa/model/${enc(m.id)}">تفاصيل</a>
   </div>
  </article>`).join('');
  return page({active: '/wisaa/home', title: 'الرئيسية', description: 'وِساع: مساحة لإنشاء الاختبارات ومراجعة أسئلتها، واستكشاف نماذج المكتبة والتدريب عليها.', page: 'hub', body: `
<section class="wh-zone wh-header" aria-labelledby="wh-h1">
 <div class="wh-header-top">
  <div class="wh-greeting">
   <span class="wh-kicker">${svg('spark', 15)} وِساع · مساحة الاختبارات والتعلّم</span>
   <h1 class="wh-h1" id="wh-h1">فكرة الاختبار منك.<br><span>ابدأ ترتيبها هنا.</span></h1>
   <p class="wh-sub">حدّد ما تريد تقويمه، راجع أسئلتك، ثم جهّز ورقتك. أو ابدأ من نموذج في المكتبة وامنح تعلّمك خطوة جديدة.</p>
   <div class="wh-workflow-note"><span>حدّد السياق</span><i aria-hidden="true"></i><span>راجع الأسئلة</span><i aria-hidden="true"></i><span>جهّز المخرجات</span></div>
  </div>
  ${featuredModel ? `<aside class="wh-featured-preview" aria-label="سؤال من نموذج في مكتبة وِساع"><div class="wh-featured-label"><span>${svg('doc', 16)} من المكتبة</span><span>معاينة سؤال</span></div>${modelCard(featuredModel, {source: true})}<p>افتح النموذج للاطلاع على تفاصيله قبل استخدامه.</p></aside>` : ''}
 </div>
 <div class="wh-launch-grid" aria-label="الإجراءات الرئيسة">
  ${quickLaunches.map(([href, iconName, isPrimary, title, sub]) => `<a class="wh-launch-tile${isPrimary ? ' wh-launch-tile--primary' : ''}" href="${href}">
   <span class="wh-launch-ico" aria-hidden="true">${svg(iconName, 20)}</span>
   <span class="wh-launch-txt"><strong>${esc(title)}</strong><small>${esc(sub)}</small></span>
   ${chev}
  </a>`).join('')}
 </div>
</section>

<section class="wh-zone wh-search-zone" aria-labelledby="wc-search-h">
 <div class="wh-search-head">
  <div><span class="wh-section-eyebrow">ابدأ من محتوى موجود</span><h2 id="wc-search-h">ابحث عن نموذج في المكتبة</h2><p>ابحث بالصف والمادة أو المهارة، وافتح تفاصيل النموذج لمراجعة ملاءمته.</p></div>
  <a class="wh-browse-all" href="/wisaa/browse">استكشف المكتبة ${svg('chevron', 16)}</a>
 </div>
 <form id="wisaa-smart-search-form" class="wh-search-bar" role="search">
  <label class="wisaa-sr-only" for="wisaa-smart-search-input">وصف ما تبحث عنه</label>
  <input type="search" id="wisaa-smart-search-input" class="wisaa-input" placeholder="مثال: اختبار رياضيات ثالث متوسط الفترة الأولى" data-sample="اختبار رياضيات ثالث متوسط الفترة الأولى">
  <button type="button" class="wisaa-btn wisaa-btn-ghost" data-fill-sample="wisaa-smart-search-input">مثال</button>
  <button type="submit" class="wisaa-btn wisaa-btn-primary">بحث</button>
 </form>
 <div id="wisaa-search-filters" class="wisaa-chips wh-search-filters" aria-live="polite"></div>
 <div id="wisaa-search-results" class="wh-search-results"><div class="wh-curated-grid">${curatedCards}</div></div>
 <div id="wisaa-resume" class="wc-resume" hidden></div>
</section>

<section class="wh-zone wh-loop-zone" aria-label="أدوات مساندة ومراحل دراسية">
 <div class="wh-section-caption"><span>أكمل ما تحتاجه</span><a href="/wisaa/tools">كل أدوات المعلم ${svg('chevron', 15)}</a></div>
 <nav class="wh-loop-track" aria-label="مراحل دورة التقويم الأربع">
  ${loopStages.map(([href, num, title, sub]) => `<a class="wh-loop-step" href="${href}"><span class="wh-loop-num">${num}</span><span class="wh-loop-body"><strong>${esc(title)}</strong><small>${esc(sub)}</small></span></a>`).join('')}
 </nav>
 <nav class="wh-stage-strip" aria-label="وصول سريع للمراحل الدراسية">
  <span class="wh-stage-label">انتقل إلى مرحلتك:</span>
  <div class="wh-stage-pills">
   ${stageJumps.map(([href, lbl, cnt, isOchre]) => `<a class="wh-stage-pill${isOchre ? ' wh-stage-pill--ochre' : ''}" href="${href}"><span>${esc(lbl)}</span><b>${esc(AR(cnt))}</b></a>`).join('')}
  </div>
 </nav>
</section>`});
}

// ---------- 1b. Warm, Tactile Student Learning Studio (/wisaa/student) ----------
export function renderStudentSpace() {
  const nafesCount = modelsWhere({track: 'nafes'}).length;
  const qiyasCount = TOTAL_MODELS - STAGES.reduce((acc, s) => acc + modelsWhere({stage: s.id}).filter(m => m.gradeId).length, 0);
  const clusters = [
    {
      id: 'daily',
      label: 'التدريب اليومي ونافس',
      icon: 'zap',
      items: [
        ['/wisaa/learn', 'play', 'emerald', 'تدرّب كل يوم بخطوات سريعة', 'أسئلة قصيرة على مستواك مع دفتر يراجع أخطاءك تلقائيًا ومدرب كتابة عربي وإنجليزي.', 'ابدأ التدريب'],
        ['/wisaa/category/nafes', 'zap', 'ochre', 'تحدّيات اختبارات نافس', `${nM(nafesCount)} ممتعة في الرياضيات والعلوم والقراءة للصفوف الثالث والسادس والثالث متوسط.`, 'تدرّب على نافس'],
        ['/wisaa/library', 'library', 'pine', 'إنجازاتي وسجل نقاطي', 'شاهد اختباراتك التي أنجزتها وأعلى درجاتك وسلسلة أيامك المتتالية على جهازك.', 'افتح سجلّي'],
      ],
    },
    {
      id: 'curriculum',
      label: 'المناهج والصفوف',
      icon: 'bookOpen',
      items: [
        ['/wisaa/browse', 'bookOpen', 'pine', 'استكشف صفك وموادك الدراسية', 'جميع الصفوف الـ ١٢: اختر صفك ومادتك والوحدة التي تذاكرها وجرّب الحل الفوري.', 'تصفّح الصفوف'],
        ['/wisaa/live/join', 'radio', 'emerald', 'شارك في مسابقة الفصل الحية', 'اكتب رمز الجلسة الذي يعرضه معلمك على السبورة ونافس زملاءك مباشرة من جهازك.', 'انضم للجلسة'],
        ['/wisaa/exam', 'clipboard', 'ochre', 'افتح اختبارًا برمز من معلمك', 'لديك رمز اختبار؟ أدخله هنا لحل الأسئلة وتسليم إجابتك بخطوات واضحة.', 'أدخل الرمز'],
      ],
    },
    {
      id: 'qiyas',
      label: 'قياس والقدرات',
      icon: 'target',
      items: [
        ['/wisaa/category/qiyas', 'target', 'pine', 'محاكاة القدرات والتحصيلي وSTEP', `${nM(qiyasCount)} للتدريب المفتوح أو المحاكاة بالوقت مع تقرير فوري لمهاراتك.`, 'ابدأ المحاكاة'],
        ['/wisaa/category/qiyas/qudrat', 'calc', 'emerald', 'القدرات العامة — كمي ولفظي', 'جولات مركّزة بشروحات واضحة وميزة إعادة حل الأخطاء فقط حتى تتقنها.', 'تدرّب على القدرات'],
        ['/wisaa/category/qiyas/tahsili', 'award', 'ochre', 'التحصيلي العلمي والأدبي', 'تغطية شاملة لمواد المرحلة الثانوية بالوقت أو التدريب التفاعلي الحر.', 'تدرّب على التحصيلي'],
      ],
    },
    {
      id: 'lab',
      label: 'مختبر الكلمات والمبادرات',
      icon: 'abc',
      items: [
        ['/wisaa/language-lab', 'abc', 'emerald', 'مختبر الكلمات الإنجليزية — ١٦ وحدة', 'تعلّم ٢٦ حرفًا و٤٤ صوتًا و١٬٧٢٨ مفردة بالنطق والألعاب التفاعلية السريعة.', 'افتح المختبر'],
        ['/wisaa/initiatives', 'spark', 'ochre', 'مغامرات وقصص تفاعلية بالصوت', 'عِش رحلات قصصية بقرارات متفرعة وشاهد أثر اختيارك البصري فورًا.', 'استكشف القصص'],
        ['/wisaa/family', 'users', 'pine', 'ركن متابعة الأسرة', 'مساحة لولي الأمر لمتابعة تقدمك الأسبوعي وخطوة الدعم المنزلية عبر رمز مؤقت.', 'بوابة الأسرة'],
      ],
    },
  ];
  const flameSvg = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c.5 3.5-2 5.5-2 8.5a4 4 0 0 0 8 0c0-3.5-3-6.5-6-8.5z"/><path d="M12 18a2 2 0 0 1-2-2c0-1.5 1.5-2.5 2-3.5.5 1 2 2 2 3.5a2 2 0 0 1-2 2z"/></svg>';
  return appLayout({
    active: '/wisaa/student',
    title: 'مساحة الطالب',
    description: 'مساحة الطالب في وِساع: تحدّي الدقيقة الواحدة، لوحة الإتقان اليومية، نافس والقدرات والتحصيلي، ومختبر الكلمات دون تسجيل حساب.',
    page: 'student-space',
    context: 'learner',
    styles: STYLES,
    scripts: APP_JS,
    body: `
${breadcrumbs([['/wisaa', 'وِساع'], [null, 'مساحة الطالب']], '/wisaa')}
<section class="wstu-studio-head" aria-labelledby="stu-h1">
 <div class="wstu-studio-copy">
  <span class="wstu-studio-eyebrow">${svg('spark', 14)} مساحة الطالب · تعلّم بتركيز ودون تسجيل</span>
  <h1 id="stu-h1">مساحتك اليومية للتحدّي وإتقان مهاراتك</h1>
  <p>جرّب تحدّي الدقيقة الواحدة الآن، أو اختر مسارك في نافس والمناهج وقياس ومختبر الكلمات.</p>
 </div>
 <div class="wstu-code-strip" aria-label="دخول برمز من المعلم">
  <a class="wstu-code-pill" href="/wisaa/live/join">${svg('radio', 16)}<span>انضم لجلسة حية برمز</span></a>
  <a class="wstu-code-pill" href="/wisaa/exam">${svg('clipboard', 16)}<span>افتح اختبارًا برمز</span></a>
 </div>
</section>

<section id="wc-student-cockpit" class="wstu-cockpit is-fresh" aria-labelledby="wstu-cockpit-h">
 <div class="wstu-cockpit-main">
  <div class="wstu-ring-wrap">
   <div class="wstu-ring" id="wstu-ring" role="img" aria-label="المستوى ١ — بداية الرحلة">
    <svg viewBox="0 0 88 88" width="88" height="88" aria-hidden="true">
     <circle class="wstu-ring-track" cx="44" cy="44" r="36" fill="none" stroke-width="7"/>
     <circle class="wstu-ring-fill" id="wstu-ring-arc" cx="44" cy="44" r="36" fill="none" stroke-width="7" stroke-dasharray="226.2" stroke-dashoffset="208"/>
    </svg>
    <div class="wstu-ring-val"><small>المستوى</small><b id="wstu-lvl">١</b></div>
   </div>
   <div class="wstu-level-info">
    <div class="wstu-level-top">
     <h2 id="wstu-cockpit-h">ابدأ أول تحدٍّ اليوم — ٣ دقائق</h2>
     <span class="wstu-streak-pill" id="wstu-streak-pill" title="سلسلة الأيام المتتالية">${flameSvg}<b id="wstu-streak">جديد</b><span id="wstu-streak-lbl">ابدأ سلسلتك</span></span>
    </div>
    <p class="wstu-xp-line" id="wstu-xp-line"><strong id="wstu-xp">خطوتك الأولى</strong> · <span id="wstu-xp-next">كل إجابة صحيحة تمنحك +١٠ نقاط خبرة</span></p>
    <a class="wstu-due-badge" id="wstu-due-link" href="/wisaa/learn">${svg('target', 14)}<span id="wstu-due-text">التدريب اليومي · جولة سريعة ٣ دقائق</span></a>
   </div>
  </div>
  <div class="wstu-fresh-pills" id="wstu-fresh-pills" aria-label="مزايا البداية السريعة">
   <span class="wstu-fresh-pill">${svg('zap', 14)} <span>تحدّي ٣ دقائق</span></span>
   <span class="wstu-fresh-pill">${svg('check', 14)} <span>تصحيح وشرح فوري</span></span>
   <span class="wstu-fresh-pill">${svg('star', 14)} <span>نقاطك تُحفظ هنا</span></span>
  </div>
  <div class="wstu-stats" id="wstu-stats-grid" aria-label="إحصاءات تقدمك" hidden>
   <div class="wstu-stat"><b id="wstu-tests">٠</b><span>اختبار منجَز</span></div>
   <div class="wstu-stat wstu-stat--ok"><b id="wstu-best" class="wstu-pct" dir="rtl">—</b><span>أفضل نتيجة</span></div>
   <div class="wstu-stat wstu-stat--words"><b id="wstu-words">٠</b><span>مفردة وجولة</span></div>
  </div>
 </div>
 <div class="wstu-cockpit-cta">
  <a class="wstu-resume-btn" id="wstu-resume-btn" href="/wisaa/learn">
   <span class="wstu-resume-ico" aria-hidden="true">${svg('play', 18)}</span>
   <span class="wstu-resume-txt"><strong id="wstu-resume-title">ابدأ أول تحدٍّ اليوم — ٣ دقائق</strong><small id="wstu-resume-sub">جولة سريعة بلا تسجيل دخول مع نقاط فورية</small></span>
   ${chev}
  </a>
 </div>
</section>

<section id="wstu-daily-mount" class="wstu-daily-card" aria-label="تحدّي الدقيقة الواحدة">
 <div class="wstu-daily-fallback">
  <span class="wstu-daily-badge">تحدّي الدقيقة الواحدة</span>
  <p>جارٍ تجهيز سؤال اليوم التفاعلي…</p>
  <a class="wisaa-btn wisaa-btn-primary" href="/wisaa/learn">ابدأ التدريب الفوري</a>
 </div>
</section>

<section class="wstu-paths-sec" aria-labelledby="wstu-paths-h">
 <div class="wisaa-sec-h"><h2 id="wstu-paths-h">اختر مسارك التفاعلي</h2><span class="wisaa-count">${esc(nM(TOTAL_MODELS))} متاحة مجانًا</span></div>
 <div class="ws-tabs-wrap" data-ws-tabs="student-paths">
  <div class="ws-tabs-bar wstu-tabs-bar" role="tablist" aria-label="مسارات تعلّم الطالب">
   ${clusters.map((cl, idx) => `<button type="button" class="ws-tab-btn${idx === 0 ? ' is-active' : ''}" role="tab" aria-selected="${idx === 0 ? 'true' : 'false'}" data-tab-target="${cl.id}">${svg(cl.icon, 16)}<span>${esc(cl.label)}</span></button>`).join('')}
  </div>
  ${clusters.map((cl, idx) => `<div class="ws-tab-panel${idx === 0 ? ' is-active' : ''}" role="tabpanel" data-tab-id="${cl.id}" aria-hidden="${idx === 0 ? 'false' : 'true'}">
   <div class="wstu-cluster-grid">${cl.items.map(([href, icon, tone, title, desc, cta]) => `<a class="wstu-path-card wstu-path--${tone}" href="${href}">
    <div class="wstu-path-top"><span class="wstu-path-ico" aria-hidden="true">${svg(icon, 21)}</span><span class="wstu-path-cta">${esc(cta)} ←</span></div>
    <strong>${esc(title)}</strong>
    <p>${esc(desc)}</p>
   </a>`).join('')}</div>
  </div>`).join('')}
 </div>
</section>`,
  });
}

// ---------- 2. Browse (Sleek Segmented Stage Switcher) ----------
export function renderBrowse() {
  const sg = stageGridHtml(true);
  const coverage = catalogCoverage();
  const coverageHtml = `<details class="wisaa-card wc-coverage" id="catalog-coverage"><summary>ما المتاح فعلًا؟ مصفوفة الصفوف والمواد والمراجعة</summary><p>هذه أعداد الفهرس الحالي: ${esc(nM(coverage.modelCount))}، و${esc(nQ(coverage.questionCount))}. وجود نموذج لا يعني اكتمال منهج أو تغطية جميع الاختبارات. الصف والمادة والفصل ومصدر كل نموذج تُراجع قبل الاستخدام. عدد الأسئلة ذات الفصل والطبعة المثبتين في الفهرس: ${AR(coverage.provenCurriculumQuestionCount)}؛ وإثبات التصنيف لا يعني تحكيم مختص.</p><p>هناك ${AR(coverage.missingCells)} خانة بلا نموذج في تصنيفات الفهرس. تصنيفات المواد هنا ليست شهادة بأن المادة مقررة لكل صف. تجميعات المجتمع تعرض حالة مصدرها منفصلة.</p>${[...STAGES.map(s => ({id:s.id,title:s.full})),{id:'tracks',title:'مسارات التدريب'}].map(stage => `<details><summary>${esc(stage.title)}</summary><div class="wc-coverage-scroll" tabindex="0" role="region" aria-label="مصفوفة ${esc(stage.title)}"><table><caption>المتوفر والناقص في ${esc(stage.title)}</caption><thead><tr>${['الصف / المادة','النماذج / الأسئلة','توثيق الفصل والطبعة','المهارات المعلنة','مراجعة مختص'].map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${coverage.rows.filter(row => row.stage === stage.id).map(row => `<tr><th scope="row">${row.gradeId ? `<a href="${subjHref(row.gradeId,row.subject)}">${esc(row.gradeAr)} / ${esc(row.subjectAr)}</a>` : `${esc(row.gradeAr)} / ${esc(row.subjectAr)}`}</th><td>${row.modelCount ? `${AR(row.modelCount)} / ${AR(row.questionCount)}` : 'لا نماذج؛ افتح المادة لإضافة مرجع أو استيراد أسئلتك'}</td><td>${row.semesterCoverage.length ? row.semesterCoverage.map(v => `الفصل ${AR(v.semester)}: ${AR(v.questionCount)} سؤالًا · طبعة ${esc(AR(v.edition))}`).join('<br>') : 'لا أسئلة مثبتة الفصل والطبعة'}${row.unknownSemesterCount ? `<br>${AR(row.unknownSemesterCount)} نموذجًا بلا فصل مثبت` : ''}<br>${row.editions.length ? 'الطبعات المذكورة في بيانات النماذج: ' + row.editions.map(esc).join('، ') : 'لا طبعة مذكورة'}</td><td>${row.skills.length ? `<details><summary>${AR(row.skills.length)} مهارة</summary>${row.skills.map(esc).join('، ')}</details>` : 'غير محددة'}</td><td>${row.humanReviewedCount ? `${AR(row.humanReviewedCount)} نموذجًا` : 'لم يُثبت تحكيم مختص'}</td></tr>`).join('')}</tbody></table></div></details>`).join('')}<p>تكرار المهارة وصف لهذا الفهرس فقط؛ لا يحسب احتمال ظهور سؤال قادم ولا يضمن محتوى أي اختبار.</p></details>`;
  const qiyasDefs = [
    ['qudrat', 'target', 'قدرات عامة · كمي ولفظي'],
    ['tahsili', 'award', 'تحصيلي علمي وأدبي'],
    ['step', 'abc', 'كفايات اللغة الإنجليزية STEP'],
    ['professional-license', 'shield', 'الرخصة المهنية — التربوي العام'],
    ['mawhiba', 'star', 'مقياس موهبة والمرونة العقلية'],
    ['foundational', 'layers', 'التأسيس وتشخيص الفاقد التعليمي'],
  ];
  const qiyasCards = qiyasDefs.map(([tid, iconName, sub]) => {
    const tr = WISAA_TRACKS.find(x => x.id === tid);
    const c = modelsWhere({track: tid}).length;
    if (!tr || !c) return '';
    return `<a class="wb-grade-card wb-grade-card--ochre" href="${TRACK_HREF[tid] || '/wisaa/category/qiyas'}"><span class="wb-grade-num">${svg(iconName, 20)}</span><span class="wb-grade-body"><strong>${esc(tr.nameAr)}</strong><small>${esc(sub)} · ${esc(nM(c))}</small></span>${chev}</a>`;
  }).join('');
  const stageTabs = [
    {id: 'primary', label: 'الابتدائية', count: sg.counts[0]},
    {id: 'middle', label: 'المتوسطة', count: sg.counts[1]},
    {id: 'secondary', label: 'الثانوية', count: sg.counts[2]},
    {id: 'qiyas', label: 'قياس وتأسيس', count: sg.qiyasCount},
  ];
  const stagePanels = STAGES.map((st, idx) => {
    const gs = gradesWithModels(st.id);
    const cards = gs.map(g => `<a class="wb-grade-card${g.count ? '' : ' wisaa-soon'}" href="${gradeHref(g.id)}"><span class="wb-grade-num">${AR(g.n)}</span><span class="wb-grade-body"><strong>${esc(g.ar)}</strong><small>${g.count ? esc(nM(g.count)) : 'قريبًا'}</small></span>${chev}</a>`).join('');
    return `<section class="wb-stage-panel${idx === 0 ? ' is-active' : ''}" id="wb-panel-${st.id}" data-wb-panel="${st.id}" role="tabpanel" aria-labelledby="wb-tab-${st.id}"${idx === 0 ? '' : ' hidden'}>
  <div class="wb-panel-head">
   <div><h2>${esc(st.full)}</h2><p class="wisaa-muted">${esc(nG(gs.length))} · ${esc(nM(sg.counts[idx]))} في الفهرس</p></div>
   <a class="wb-stage-all" href="/wisaa/browse/${st.id}">عرض المرحلة كاملة ←</a>
  </div>
  <div class="wb-grade-grid">${cards}</div>
 </section>`;
  }).join('');
  const qiyasPanel = `<section class="wb-stage-panel" id="wb-panel-qiyas" data-wb-panel="qiyas" role="tabpanel" aria-labelledby="wb-tab-qiyas" hidden>
  <div class="wb-panel-head">
   <div><h2>قياس والقدرات والتأسيس</h2><p class="wisaa-muted">${esc(nM(sg.qiyasCount))} في مسارات التدريب؛ راجع نطاق كل نموذج قبل البدء.</p></div>
   <a class="wb-stage-all" href="/wisaa/category/qiyas">بوابة قياس الكاملة ←</a>
  </div>
  <div class="wb-grade-grid">${qiyasCards}</div>
 </section>`;
  return page({active: '/wisaa/browse', title: 'مكتبة النماذج', description: 'استكشف مكتبة وِساع حسب الصف والمادة والمسار. افتح النموذج لمراجعة أسئلته ومصدره، ثم ابدأ التدريب أو جهّز نسختك.', page: 'catalog-browse', body: `
${breadcrumbs([['/wisaa/home', 'الرئيسية'], [null, 'مكتبة النماذج']], '/wisaa/home')}
<section class="wc-page-head wc-resource-hero" aria-labelledby="wc-resource-title"><div class="wc-resource-copy"><span class="wh-section-eyebrow">مكتبة وِساع</span><h1 id="wc-resource-title">اعثر على نموذج.<br><span>وابدأ منه.</span></h1><p class="wisaa-muted">اختر صفّك ومادتك، أو ابحث عن مهارة. راجع محتوى النموذج ومصدره، ثم استخدمه بالطريقة المناسبة لك.</p><div class="wc-resource-meta">${svg('library', 17)}<span>${esc(nM(TOTAL_MODELS))} في الفهرس</span><span class="wc-resource-meta-dot" aria-hidden="true"></span><span>تعليم عام ومسارات تدريب</span></div><a href="#catalog-coverage">راجع تغطية الفصول والطبعات وحالة تحكيم المحتوى</a></div><nav class="wc-resource-shortcuts" aria-label="مجموعات المكتبة"><a href="/wisaa/category/finals">${svg('clipboard', 20)}<span><strong>نماذج الاختبارات</strong><small>نهائي وفتري</small></span>${chev}</a><a href="/wisaa/community">${svg('users', 20)}<span><strong>تجميعات المجتمع</strong><small>استكشف المشاركات المنشورة</small></span>${chev}</a><a href="/wisaa/my">${svg('book', 20)}<span><strong>نماذجي المحفوظة</strong><small>عد إلى ما حفظته</small></span>${chev}</a></nav></section>
<section class="wisaa-card wc-browse-bar" aria-label="بحث وتصفية في المنهج">
 <div class="wc-search-heading"><label for="wc-browse-q">ما الذي تبحث عنه؟</label><span>صف، مادة، أو مهارة</span></div>
 <form class="wc-browse-search" id="wc-browse-form" role="search">
  <label class="wc-searchbox wc-searchbox--grow">${svg('search', 20)}<span class="wisaa-sr-only">ابحث في المنهج والنماذج</span><input type="search" id="wc-browse-q" placeholder="مثال: كسور سادس ابتدائي، أو قدرات كمي" aria-describedby="wc-browse-hint"></label>
  <button type="button" class="wisaa-btn wisaa-btn-ghost" id="wc-browse-clear" hidden>مسح</button>
 </form>
 <p class="wc-browse-hint" id="wc-browse-hint">تظهر النتائج أثناء الكتابة. ويمكنك التصفّح حسب المرحلة أدناه.</p>
 <div id="wc-browse-live" class="wc-browse-live" hidden aria-live="polite">
  <div class="wc-result-row"><strong id="wc-browse-live-count"></strong><button type="button" class="wc-linkbtn" id="wc-browse-live-close">إخفاء النتائج</button></div>
  <div class="wisaa-mcard-grid" id="wc-browse-live-grid"></div>
 </div>
</section>
<div class="wb-switcher-wrap">
 <div class="wb-seg-bar" id="wc-browse-stage-pills" role="tablist" aria-label="اختر المرحلة الدراسية أو المسار">
  ${stageTabs.map((t, idx) => `<button type="button" id="wb-tab-${t.id}" class="wb-seg-btn${idx === 0 ? ' is-active' : ''}" role="tab" data-bfilter="${t.id}" aria-selected="${idx === 0 ? 'true' : 'false'}" aria-pressed="${idx === 0 ? 'true' : 'false'}" aria-controls="wb-panel-${t.id}"><span>${esc(t.label)}</span><span class="wb-seg-count">${AR(t.count)}</span></button>`).join('')}
 </div>
</div>
<div class="wb-panels" id="wc-browse-panels">${stagePanels}${qiyasPanel}</div>
${coverageHtml}
<nav class="wb-hubs-strip" aria-label="مجموعات إضافية">
 <a class="wb-hub-link" href="/wisaa/category/finals">${svg('clipboard', 16)}<span>الاختبارات النهائية والفترية</span>${chev}</a>
 <a class="wb-hub-link" href="/wisaa/category/nafes">${svg('zap', 16)}<span>تدريب اختبارات نافس</span>${chev}</a>
 <a class="wb-hub-link" href="/wisaa/teachers">${svg('users', 16)}<span>البنك الشامل ونماذج المعلمين</span>${chev}</a>
</nav>`});
}

export function renderStage(stageId) {
  const s = stageById(stageId);
  if (!s) return null;
  const grades = gradesWithModels(s.id);
  const total = grades.reduce((a, g) => a + g.count, 0);
  const list = grades.map(g => `<a class="wisaa-list-card${g.count ? '' : ' wisaa-soon'}" href="${gradeHref(g.id)}"><span class="wisaa-num-tile">${AR(g.n)}</span><span><strong>${esc(g.ar)}</strong><small>${g.count ? esc(nM(g.count)) : '<span class="wisaa-soon-tag">قريبًا</span>'}</small></span>${chev}</a>`).join('');
  return page({active: '/wisaa/browse', canonicalPath: '/wisaa/browse/' + enc(s.id), title: s.full, description: `نماذج ${s.full} في منصة وِساع — اختبارات تدريبية وفترية ونهائية جاهزة للحل التفاعلي والطباعة.`, page: 'catalog-browse', body: `
${breadcrumbs([['/wisaa/browse', 'المنهج'], [null, s.ar]], '/wisaa/browse')}
${banner({icon: s.icon, title: s.full, sub: nG(grades.length), count: total ? nM(total) : 'قريبًا', tone: s.tone === 'amber' ? 'amber' : s.tone})}
<div class="wisaa-list-cards wc-grid-list">${list}</div>`});
}

export function renderGrade(gradeId) {
  const g = gradeById(gradeId);
  if (!g) return null;
  const s = stageById(g.stage);
  const stageSubjects = SUBJECTS.filter(sub => (Array.isArray(sub.stages) && sub.stages.includes(g.stage)) || modelsWhere({gradeId: g.id, subject: sub.id}).length > 0);
  const cards = stageSubjects.map(sub => {
    const count = modelsWhere({gradeId: g.id, subject: sub.id}).length;
    const label = (sub.id === 'reading' && g.stage === 'secondary') ? 'الكفايات اللغوية' : (sub.id === 'digital' && g.stage === 'secondary') ? 'التقنية الرقمية' : sub.ar;
    const inner = `<span class="wc-subj-ico">${svg(sub.icon, 26)}</span><strong>${esc(label)}</strong><small>${count ? esc(nM(count)) : 'لا نماذج في الفهرس'}</small>`;
    return `<a class="wc-subj-card wc-tone-${sub.tone}" href="${subjHref(g.id, sub.id)}">${inner}${count ? '' : '<small>افحص النطاق أو أضف مرجعك</small>'}</a>`;
  }).join('');
  const total = modelsWhere({gradeId: g.id}).length;
  return page({active: '/wisaa/browse', canonicalPath: '/wisaa/browse/grade/' + enc(g.id), title: g.ar, description: `نماذج ${g.ar} في منصة وِساع — حل تفاعلي، محاكاة بالوقت، وأوراق عمل واختبارات قابلة للطباعة.`, page: 'catalog-browse', body: `
${breadcrumbs([['/wisaa/browse', 'المنهج'], ['/wisaa/browse/' + s.id, s.ar], [null, g.ar]], '/wisaa/browse/' + s.id)}
<div class="wc-page-head">${ico('layers', 'soft-sky')}<div><h1>${esc(g.ar)}</h1><p class="wisaa-muted">${total ? esc(nM(total)) + ' متاحة للحل التفاعلي والمحاكاة والطباعة (تشخيصي · فتري · نهائي · مركزي).' : 'لا نماذج بعد لهذا الصف — يمكنك إنشاء نموذجك الآن.'}</p></div></div>
<div class="wisaa-card-grid-3 wc-subj-grid">${cards}</div>
${total ? '' : `<p class="wc-center"><a class="wisaa-btn wisaa-btn-primary" href="/wisaa/create">${svg('spark', 18)} أنشئ نموذجًا لهذا الصف</a></p>`}`});
}

function subjectBanner(g, sub, count) {
  return banner({icon: sub.icon, title: sub.ar, sub: g.ar, count: count ? nM(count) + ' في الفهرس' : 'لا نماذج في الفهرس', tone: sub.tone === 'emerald' ? 'emerald' : sub.tone === 'teal' ? 'teal' : sub.tone === 'indigo' ? 'indigo' : sub.tone === 'amber' ? 'amber' : sub.tone === 'rose' ? 'rose' : 'sky'});
}

export function renderCatalogScopePanel(gradeId, subjectId, url) {
  const state = catalogScopeRequest({gradeId, subjectId, semester: url.searchParams.get('semester'), edition: url.searchParams.get('edition'), count: url.searchParams.get('count')});
  const semester = state.scope.semester;
  const edition = String(url.searchParams.get('edition') || '').slice(0, 24);
  const pending = state.status === 'pending';
  return `<section class="wisaa-card wc-scope-check" id="wc-scope-check" data-state="${state.status}" data-requested-count="${state.requestedCount}"${pending ? ` data-bank-request="${esc(JSON.stringify(state.request))}"` : ''}>
 <h2>هل يكفي البنك لاختبارك؟</h2>
 <p>عدد النماذج في الفهرس منفصل عن الأسئلة التي تثبت مطابقتها للفصل والطبعة. افحص بنك الاختيار المتعدد لكل وحدات هذه المادة، ثم اضبط الوحدة وتوزيع الأنواع في المعالج.</p>
 <form class="wc-scope-form" method="get" action="${subjHref(gradeId, subjectId)}#wc-scope-check">
  ${url.searchParams.get('u') ? `<input type="hidden" name="u" value="${esc(url.searchParams.get('u'))}">` : ''}
  ${url.searchParams.get('t') ? `<input type="hidden" name="t" value="${esc(url.searchParams.get('t'))}">` : ''}
  <label class="wc-field" for="wc-scope-semester"><span>الفصل الدراسي</span><select class="wisaa-input" name="semester" id="wc-scope-semester" required><option value="">اختر الفصل</option><option value="1"${semester === 1 ? ' selected' : ''}>الفصل الأول</option><option value="2"${semester === 2 ? ' selected' : ''}>الفصل الثاني</option></select></label>
  <label class="wc-field" for="wc-scope-edition"><span>طبعة مرجع الأسئلة</span><input class="wisaa-input" name="edition" id="wc-scope-edition" inputmode="numeric" maxlength="4" pattern="[0-9٠-٩۰-۹]{4}" placeholder="مثل ${esc(ACTIVE_EDITION)}" value="${esc(edition)}" required></label>
  <label class="wc-field" for="wc-scope-count"><span>عدد الأسئلة المطلوب</span><input class="wisaa-input" name="count" id="wc-scope-count" type="number" min="4" max="60" value="${state.requestedCount}" required></label>
  <button class="wisaa-btn wisaa-btn-secondary" type="submit">افحص نفس نطاق المنشئ</button>
 </form>
 <p class="wisaa-muted">عام الترويسة مستقل عن طبعة مرجع الأسئلة. تصنيف الفهرس للطبعة ${esc(AR(ACTIVE_EDITION))} لا يثبت مطابقته تلقائيًا لطبعة أحدث. إثبات الفصل لا يعني تحكيم مختص.</p>
 <div id="wc-scope-result" role="status" aria-live="polite"><strong id="wc-scope-summary">${pending ? 'جارٍ فحص بنك الاختيار المتعدد…' : 'حدّد الفصل والطبعة لعرض التوفر؛ لم يُحسب بعد.'}</strong><p id="wc-scope-detail">${pending ? 'ستظهر النتيجة من نفس خدمة تجميع البنك التي يستخدمها منشئ الاختبار.' : 'لن نعرض صفرًا أو نعدك باكتمال الأسئلة قبل اكتمال النطاق.'}</p></div>
 <div class="wisaa-actions-row"><a class="wisaa-btn wisaa-btn-primary" id="wc-scope-create" href="${esc(state.createHref)}">افتح المعالج بهذا النطاق</a><a class="wisaa-btn wisaa-btn-secondary" href="${state.sourceHref}">أضف مرجعًا في مصادري</a><button class="wisaa-btn wisaa-btn-ghost" id="wc-scope-retry" type="button" hidden>أعد فحص التوفر</button></div>
 <p class="wisaa-muted">عند النقص: أضف مرجعك في «مصادري» أو استورد أسئلتك في المعالج، ثم راجعها. لا تُضاف الأسئلة غير المثبتة تلقائيًا ولا تُستبدل الطبعة المختارة.</p>
</section>`;
}

export function renderSubject(gradeId, subjectId, url) {
  const g = gradeById(gradeId);
  const sub = subjectById(subjectId);
  if (!g || !sub) return null;
  const s = stageById(g.stage);
  const models = modelsWhere({gradeId: g.id, subject: sub.id});
  const u = url.searchParams.get('u');
  const baseTrail = [['/wisaa/browse', 'المنهج'], ['/wisaa/browse/' + s.id, s.ar], [gradeHref(g.id), g.ar]];
  const here = subjHref(g.id, sub.id);
  const subjCanonical = '/wisaa/browse/grade/' + enc(g.id) + '/' + enc(sub.id);
  const scopePanel = renderCatalogScopePanel(g.id, sub.id, url);
  if (!models.length) {
    return page({active: '/wisaa/browse', canonicalPath: subjCanonical, title: sub.ar + ' — ' + g.ar, description: `نماذج ${sub.ar} (${g.ar}) في وِساع — اختبارات جاهزة للحل التفاعلي والطباعة.`, page: 'catalog-browse', body: `
${breadcrumbs([...baseTrail, [null, sub.ar]], gradeHref(g.id))}
${subjectBanner(g, sub, 0)}
${scopePanel}
<div class="wisaa-empty"><strong>لا نماذج جاهزة لهذه المادة في الفهرس</strong><p>يمكنك حفظ مرجعك أو استيراد أسئلتك عبر المسار أعلاه ثم مراجعتها وإعداد الورقة.</p></div>`});
  }
  const units = unitsFor(g.id, sub.id);
  if (!u) {
    const terms = [...new Set(models.map(m => m.term))].sort();
    let idx = 0;
    const termSections = terms.map(t => {
      const rows = units.map(un => ({un, c: models.filter(m => m.unitId === un.id && m.term === t).length})).filter(r => r.c);
      return `<section class="wc-term"><div class="wisaa-sec-h"><h2>${esc(TERM_AR[t] || 'الفترة ' + t)}</h2><span class="wisaa-count">${esc(nM(rows.reduce((a, r) => a + r.c, 0)))}</span></div>
<div class="wisaa-list-cards wc-grid-list">${rows.map(r => `<a class="wisaa-list-card" href="${here}?u=${enc(r.un.id)}&amp;t=${t}"><span class="wisaa-num-tile">${AR(++idx)}</span><span><strong>${esc(r.un.title)}</strong><small>${esc(nM(r.c))}</small></span>${chev}</a>`).join('')}</div></section>`;
    }).join('');
    const empty = units.filter(un => !models.some(m => m.unitId === un.id));
    return page({active: '/wisaa/browse', canonicalPath: subjCanonical, title: sub.ar + ' — ' + g.ar, description: `نماذج ${sub.ar} (${g.ar}) في وِساع — اختبارات جاهزة للحل التفاعلي والطباعة.`, page: 'catalog-browse', body: `
${breadcrumbs([...baseTrail, [null, sub.ar]], gradeHref(g.id))}
${subjectBanner(g, sub, models.length)}
${scopePanel}
<div class="wisaa-list-cards"><a class="wisaa-list-card wc-all-units" href="${here}?u=all">${ico('layers', 'soft-teal')}<span><strong>كل الوحدات</strong><small>${esc(nM(models.length))} في ${esc(nU(units.filter(un => models.some(m => m.unitId === un.id)).length))}</small></span>${chev}</a></div>
${termSections}
${empty.length ? `<section class="wc-term"><div class="wisaa-sec-h"><h2>وحدات بلا نماذج بعد</h2></div><div class="wisaa-list-cards wc-grid-list">${empty.map(un => `<div class="wisaa-list-card wisaa-soon"><span class="wisaa-num-tile">—</span><span><strong>${esc(un.title)}</strong><small>لا نماذج بعد</small></span></div>`).join('')}</div></section>` : ''}`});
  }
  // models list for a unit (or all units) with filter panel
  const unit = u === 'all' ? null : units.find(x => x.id === u) || null;
  const t = Number(url.searchParams.get('t')) || 0;
  const label = unit ? unit.title : 'كل الوحدات';
  const visible = models.filter(m => (!unit || m.unitId === unit.id) && (!t || m.term === t));
  const terms = [...new Set(models.map(m => m.term))].sort();
  const countSummary = unit
    ? `نماذج الوحدة: ${AR(visible.length)} · إجمالي المادة: ${AR(models.length)}`
    : `معروض: ${AR(visible.length)} · إجمالي المادة: ${AR(models.length)}`;
  return page({active: '/wisaa/browse', canonicalPath: subjCanonical, title: label + ' — ' + sub.ar, description: `نماذج ${label} في مادة ${sub.ar} (${g.ar}) — حل تفاعلي فوري وتصدير Word وPDF وOMR.`, page: 'catalog-unit', body: `
${breadcrumbs([...baseTrail, [here, sub.ar], [null, label]], here)}
${banner({icon: sub.icon, title: sub.ar, sub: g.ar, count: countSummary, tone: sub.tone === 'emerald' ? 'emerald' : sub.tone === 'teal' ? 'teal' : sub.tone === 'indigo' ? 'indigo' : sub.tone === 'amber' ? 'amber' : sub.tone === 'rose' ? 'rose' : 'sky'})}
${scopePanel}
<div class="wc-unitbar">
 <span class="wc-unitbar-tag">${svg('layers', 18)} الوحدات</span>
 <span class="wc-unitbar-txt"><small id="wc-count-line">${esc(countSummary)}</small><strong id="wc-unit-label">${esc(label)}</strong></span>
 <button type="button" class="wisaa-btn wisaa-btn-secondary wc-filter-btn" id="wc-filter-toggle" aria-expanded="false" aria-controls="wc-filter-panel">${svg('filter', 18)} فلتر</button>
</div>
<div class="wisaa-card wc-filter-panel" id="wc-filter-panel" hidden>
 <label class="wc-field"><span>ابحث في النماذج</span><input type="search" id="wc-f-q" class="wisaa-input" placeholder="اسم النموذج أو المهارة"></label>
 <div class="wc-field"><span>الفترة</span><div class="wisaa-chips" id="wc-f-term"><button type="button" data-term="0" aria-pressed="${t ? 'false' : 'true'}">الكل</button>${terms.map(x => `<button type="button" data-term="${x}" aria-pressed="${t === x ? 'true' : 'false'}">${esc(TERM_AR[x])}</button>`).join('')}</div></div>
 <label class="wc-field"><span>الوحدة</span><select id="wc-f-unit" class="wisaa-input"><option value="all">كل الوحدات</option>${units.filter(un => models.some(m => m.unitId === un.id)).map(un => `<option value="${esc(un.id)}"${unit && unit.id === un.id ? ' selected' : ''}>${esc(un.title)}</option>`).join('')}</select></label>
 <label class="wc-field"><span>نوع الأسئلة</span><select id="wc-f-kind" class="wisaa-input"><option value="all">كل الأنواع</option><option value="mcq">اختيار من متعدد</option><option value="reading">فهم مقروء (نص مشترك)</option><option value="figure">اختيار من متعدد بشكل/رسم</option></select></label>
 <button type="button" class="wisaa-btn wisaa-btn-ghost" id="wc-f-reset">مسح الفلاتر</button>
</div>
<div class="wisaa-mcard-grid" id="wc-unit-grid" data-total="${models.length}">${models.map(m => modelCard(m).replace('<a class="wisaa-mcard', `<a${visible.includes(m) ? '' : ' hidden'} class="wisaa-mcard`)).join('')}</div>
<div class="wisaa-empty" id="wc-unit-empty"${visible.length ? ' hidden' : ''}><strong>لا نماذج تطابق الفلاتر</strong><p>جرّب فترة أو وحدة أخرى أو امسح الفلاتر، أو استخدم فحص النطاق أعلاه للانتقال إلى المعالج وإضافة مرجعك.</p><a href="#wc-scope-check" class="wisaa-btn wisaa-btn-secondary">افحص النطاق وأكمل من مرجعك</a></div>`});
}

// ---------- 3. Categories ----------
export function renderNafes() {
  const nafes = WISAA_TRACKS.find(t => t.id === 'nafes');
  const nafesModels = modelsWhere({track: 'nafes'});
  const grades = GRADES.filter(g => modelsWhere({track: 'nafes', gradeId: g.id}).length);
  const groups = grades.map(g => {
    const subs = SUBJECTS.map(sub => ({sub, c: modelsWhere({track: 'nafes', gradeId: g.id, subject: sub.id}).length})).filter(x => x.c);
    return `<section class="wc-term"><div class="wisaa-sec-h"><h2>${esc(g.ar)}</h2><span class="wisaa-count">${esc(nM(subs.reduce((a, x) => a + x.c, 0)))}</span></div>
<div class="wisaa-card-grid-3">${subs.map(x => `<a class="wisaa-list-card" href="${subjHref(g.id, x.sub.id)}">${ico(x.sub.icon, 'soft-' + (x.sub.tone === 'teal' ? 'teal' : x.sub.tone))}<span><strong>${esc(x.sub.ar)}</strong><small>${esc(g.ar)} · ${esc(nM(x.c))}</small></span>${chev}</a>`).join('')}</div></section>`;
  }).join('');
  return page({active: '/wisaa/category/nafes', title: 'تدريب نافس', description: 'تدريب اختبارات نافس الوطنية في وِساع: نماذج الرياضيات والعلوم والقراءة للصفوف الثالث والسادس والثالث متوسط مع تحليل المهارات.', page: 'catalog-category', body: `
${breadcrumbs([['/wisaa/home', 'الرئيسية'], [null, 'تدريب نافس']], '/wisaa/home')}
${banner({icon: 'zap', title: 'تدريب نافس', sub: 'نماذج تدريبية للصفوف التي يقيسها نافس', count: nM(nafesModels.length), tone: 'amber'})}
<div class="wisaa-sec-h"><h2>اختر المسار</h2></div>
${groups}
<p class="wc-note">${svg('info', 18)} <span>${esc(nafes?.rightsNote || '')} ${esc(nafes?.reviewStateAr ? 'حالة المراجعة: ' + nafes.reviewStateAr.split('؛')[0] + '.' : '')}</span></p>`});
}

const STATUS_AR = {
  reviewed_local_bank: 'بنك تدريبي أصلي — مراجعة داخلية',
  metadata_only: 'قريبًا — يُبنى البنك ويُحكّم',
  framework_only_needs_licensed_material: 'إطار فقط — يحتاج مواد مرخصة',
};
const TRACK_HREF = {
  qudrat: '/wisaa/category/qiyas/qudrat',
  tahsili: '/wisaa/category/qiyas/tahsili',
  step: '/wisaa/category/qiyas/step',
  'professional-license': '/wisaa/category/qiyas/professional-license',
  mawhiba: '/wisaa/category/qiyas/mawhiba',
  foundational: '/wisaa/category/qiyas/foundational',
  'general-ed': '/wisaa/category/finals',
  'central-exams': '/wisaa/category/central',
};
export function renderQiyas() {
  const main = ['qudrat', 'tahsili', 'step', 'professional-license', 'mawhiba'];
  const qiyasModels = main.flatMap(id => modelsWhere({track: id}));
  const card = t => {
    const count = Number.isFinite(t.itemCount) ? t.itemCount : 0;
    const mCount = modelsWhere({track: t.id}).length;
    const ready = t.status === 'reviewed_local_bank' && mCount > 0;
    const href = TRACK_HREF[t.id];
    return `<article class="wisaa-card wc-track${ready ? '' : ' wc-track--soon'}">
 <div class="wc-track-top"><h3>${esc(t.nameAr)}</h3><span class="wisaa-badge ${ready ? 'wisaa-badge--emerald' : 'wisaa-badge--amber'}">${esc(mCount ? `${nM(mCount)} · ${nQ(count)}` : '٠ سؤال')}</span></div>
 <p class="wc-track-auth">${esc(t.authority)}</p>
 <p class="wc-track-status">${ready ? svg('check', 16) : svg('info', 16)} ${esc(STATUS_AR[t.status] || t.statusLabelAr || t.status)}</p>
 <p class="wisaa-muted">${esc(t.coverageNote)}</p>
 <div class="wc-row">${ready && href ? `<a class="wisaa-btn wisaa-btn-primary" href="${esc(href)}">${svg('play', 16)} استعرض النماذج والمحاكاة</a>` : ''}<a class="wisaa-btn wisaa-btn-secondary" href="/wisaa/create?track=${enc(t.id)}">${svg('spark', 16)} أنشئ من بنكك أو بالذكاء</a></div>
</article>`;
  };
  const mains = WISAA_TRACKS.filter(t => main.includes(t.id));
  const others = WISAA_TRACKS.filter(t => !main.includes(t.id) && t.id !== 'nafes');
  return page({active: '/wisaa/category/qiyas', title: 'اختبارات قياس', description: 'اختبارات قياس والمسارات الوطنية في وِساع: محاكاة بالوقت وتدريب فوري للقدرات والتحصيلي وSTEP والرخصة المهنية وموهبة.', page: 'catalog-category', body: `
${breadcrumbs([['/wisaa/home', 'الرئيسية'], [null, 'اختبارات قياس']], '/wisaa/home')}
${banner({icon: 'target', title: 'اختبارات قياس والمسارات الوطنية', sub: 'القدرات والتحصيلي و STEP والرخصة المهنية وموهبة', count: qiyasModels.length ? nM(qiyasModels.length) : 'قيد البناء', tone: 'sky'})}
<div class="wc-alert">${svg('info', 18)} <span><strong>شفافية المصدر:</strong> النماذج المتاحة هنا أسئلة تدريبية أصلية أعدّتها منصة وِساع — متوافق مع نواتج التعلّم ومراجَع داخليًا للتدريب والتقويم والمحاكاة بالوقت، ولا تتبع جهة رسمية.</span></div>
<section class="wisaa-card wc-review-cta" aria-label="بوابة التحكيم البشري للمختصين">
 <div class="wc-teach-head">
  <div class="wc-page-head">${ico('shield', 'soft-teal')}<div><h2>هل أنت مختص قياس أو مشرف تربوي أو معلم؟</h2><p class="wisaa-muted">شارك في التحكيم البشري المباشر لأسئلة القدرات والتحصيلي و STEP والرخصة المهنية وفق ٤ معايير جودة علمية ولغوية، ووقّع سجل اعتماد بشري شفاف.</p></div></div>
  <div class="wc-row"><a class="wisaa-btn wisaa-btn-primary" href="/wisaa/review?track=qudrat">${svg('shield', 16)} افتح بوابة التحكيم البشري</a></div>
 </div>
</section>
<div class="wisaa-sec-h"><h2>مسارات قياس والقدرات</h2><span class="wisaa-count">${esc(AR(mains.length))} مسارات</span></div>
<div class="wisaa-card-grid-2">${mains.map(card).join('')}</div>
<div class="wisaa-sec-h"><h2>مسارات التعليم العام والمركزي والتأسيس</h2></div>
<div class="wisaa-card-grid-2">${others.map(card).join('')}</div>`});
}

export function renderQiyasTrack(trackId) {
  const t = WISAA_TRACKS.find(x => x.id === trackId);
  if (!t) return null;
  const models = modelsWhere({track: trackId});
  const totalQ = models.reduce((a, m) => a + (m.count || 0), 0);
  const tone = trackId === 'qudrat' ? 'sky' : trackId === 'tahsili' ? 'emerald' : trackId === 'step' ? 'indigo' : trackId === 'professional-license' ? 'rose' : 'amber';
  return page({active: '/wisaa/category/qiyas', canonicalPath: '/wisaa/category/qiyas/' + enc(trackId), title: t.nameAr, description: `نماذج تدريبية ومحاكاة بالوقت لمسار ${t.nameAr} في منصة وِساع مع تحليل المهارات وإعادة الأخطاء.`, page: 'catalog-category', body: `
${breadcrumbs([['/wisaa/home', 'الرئيسية'], ['/wisaa/category/qiyas', 'اختبارات قياس'], [null, t.nameAr]], '/wisaa/category/qiyas')}
${banner({icon: 'target', title: t.nameAr, sub: `${t.authority} · ${nQ(totalQ)}`, count: nM(models.length), tone})}
<div class="wc-alert">${svg('shield', 18)} <span>${esc(t.rightsNote)} يمكنك تشغيل أي نموذج بوضع <strong>المحاكاة بالوقت</strong> أو <strong>التدريب الفوري</strong> مع تحليل المهارات وإعادة الأخطاء.</span></div>
<div class="wisaa-mcard-grid">${models.map(m => modelCard(m, {source: true})).join('')}</div>
${models.length ? '' : `<div class="wisaa-empty"><strong>لا نماذج منشورة بعد</strong><p>يمكنك إنشاء نموذجك الآن من أدوات المعلم.</p><a class="wisaa-btn wisaa-btn-primary" href="/wisaa/create?track=${enc(trackId)}">أنشئ نموذجًا</a></div>`}`});
}

export function renderExamHub(hubKind) {
  const isCentral = hubKind === 'central';
  const types = isCentral ? ['central', 'diagnostic'] : ['final', 'midterm', 'diagnostic', 'quiz', 'unit'];
  const all = modelsWhere({examTypes: types});
  const title = isCentral ? 'الاختبارات المركزية والتشخيصية والفاقد' : 'الاختبارات النهائية والفترية (جميع الصفوف الـ ١٢)';
  const sub = isCentral
    ? 'نماذج تدريبية أصلية على نمط الاختبارات المركزية وتشخيص الفاقد التعليمي مع المحاكاة بالوقت.'
    : 'نماذج تدريبية أصلية نهائية وفترية وتشخيصية وقصيرة تغطي الابتدائي والمتوسط والثانوي (نظام المسارات).';
  const stageBtn = (id, label, icon, count) => `<button type="button" class="wisaa-stage-btn${id === 'all' ? ' is-on' : ''}" data-stage="${id}" aria-pressed="${id === 'all'}"><span>${svg(icon, 18)} ${esc(label)}</span><span class="wisaa-pill-count" data-stage-count="${id}">${AR(count)}</span></button>`;
  const generalCount = all.filter(m => !m.gradeId).length;
  const activeSubjects = SUBJECTS.filter(s => all.some(m => m.subject === s.id));
  return page({active: isCentral ? '/wisaa/category/central' : '/wisaa/category/finals', title, description: sub, page: 'catalog-teachers', body: `
${breadcrumbs([['/wisaa/home', 'الرئيسية'], [null, isCentral ? 'المركزية والتشخيصية' : 'النهائية والفترية']], '/wisaa/home')}
${banner({icon: isCentral ? 'award' : 'clipboard', title, sub, count: nM(all.length), tone: isCentral ? 'amber' : 'teal'})}
<div class="wc-teach-head">
 <div class="wc-row"><a class="wisaa-btn wisaa-btn-primary" href="/wisaa/blueprint">${svg('grid', 16)} مُنشئ جدول المواصفات</a><a class="wisaa-btn wisaa-btn-secondary" href="/wisaa/builder">${svg('layers', 16)} جمّع اختبارًا من البنك</a></div>
 <label class="wc-searchbox">${svg('search', 18)}<span class="wisaa-sr-only">ابحث</span><input type="search" id="wc-t-q" placeholder="ابحث بالصف أو المادة أو نوع الاختبار"></label>
</div>
<div class="wc-tfilter-bar">
 <div class="wisaa-stage-row" id="wc-t-stage">${stageBtn('all', 'الكل', 'layers', all.length)}${STAGES.map(s => stageBtn(s.id, s.ar, s.icon, all.filter(m => m.gradeId && m.stage === s.id).length)).join('')}${generalCount ? stageBtn('general', 'قياس وتأسيس', 'star', generalCount) : ''}</div>
 <div class="wc-tfilter-selects">
  <label><span>الصف</span><select id="wc-t-grade" class="wisaa-input"><option value="all">كل الصفوف</option>${GRADES.map(g => `<option value="${g.id}" data-gstage="${g.stage}">${esc(g.ar)}</option>`).join('')}</select></label>
  <label><span>المادة</span><select id="wc-t-subject" class="wisaa-input"><option value="all">كل المواد</option>${activeSubjects.map(s => `<option value="${s.id}" data-label="${esc(s.short)}">${esc(s.short)} (${AR(all.filter(m => m.subject === s.id).length)})</option>`).join('')}</select></label>
  <label><span>نوع الاختبار</span><select id="wc-t-etype" class="wisaa-input"><option value="all">كل الأنواع</option>${types.map(id => `<option value="${id}" data-label="${esc(EXAM_TYPE_AR[id])}">${esc(EXAM_TYPE_AR[id])} (${AR(all.filter(m => m.examType === id).length)})</option>`).join('')}</select></label>
  <button type="button" class="wisaa-btn wisaa-btn-ghost" id="wc-t-reset" hidden>مسح الفلاتر</button>
 </div>
</div>
<div class="wc-result-row"><strong id="wc-t-count">${esc(nM(all.length))}</strong><div class="wisaa-seg" id="wc-t-sort" role="group" aria-label="الترتيب"><button type="button" data-sort="new" aria-pressed="true">حسب المصدر</button><button type="button" data-sort="solved" aria-pressed="false">الأكثر حلاً</button><button type="button" data-sort="count" aria-pressed="false">الأكثر أسئلة</button></div></div>
<p class="wc-sort-note" id="wc-t-sort-note" hidden>«الأكثر حلاً» يعتمد على محاولاتك المحفوظة على هذا الجهاز.</p>
<div id="wc-t-groups"></div>
<div class="wisaa-mcard-grid" id="wc-t-pool" data-no-community="1" hidden>${all.map(m => modelCard(m, {source: true})).join('')}</div>
<div class="wisaa-empty" id="wc-t-empty" hidden><strong>لا نماذج تطابق اختيارك</strong><p>غيّر المرحلة أو نوع الاختبار أو المادة.</p></div>`});
}

// ---------- 4. Teachers ----------
export function renderTeachers() {
  const all = modelsWhere({});
  const activeTypes = EXAM_TYPES.filter(et => all.some(m => m.examType === et.id));
  const activeSubjects = SUBJECTS.filter(s => all.some(m => m.subject === s.id));
  const stageCounts = STAGES.map(s => all.filter(m => m.gradeId && m.stage === s.id).length);
  const qiyasGeneralCount = all.filter(m => !m.gradeId).length;
  const stageBtn = (id, label, icon, count) => `<button type="button" class="wisaa-stage-btn${id === 'all' ? ' is-on' : ''}" data-stage="${id}" aria-pressed="${id === 'all'}"><span>${svg(icon, 18)} ${esc(label)}</span><span class="wisaa-pill-count" data-stage-count="${id}">${AR(count)}</span></button>`;
  return page({active: '/wisaa/teachers', title: 'نماذج المعلمين', description: 'نماذج المعلمين والبنك الشامل في وِساع: اختبارات نهائية وفترية وتشخيصية وتدريبية عبر الصفوف الـ ١٢ وقياس جاهزة للطباعة والمحاكاة.', page: 'catalog-teachers', body: `
${breadcrumbs([['/wisaa/home', 'الرئيسية'], [null, 'نماذج المعلمين']], '/wisaa/home')}
<div class="wc-teach-head">
 <div class="wc-page-head">${ico('users', 'soft-emerald')}<div><h1>نماذج المعلمين والبنك الشامل</h1><p class="wisaa-muted">نماذج نشرها معلمون في مجتمع وِساع، ومعها ${esc(nM(all.length))} من بنك وِساع الأصلي وبنك نافس عبر الصفوف الـ ١٢ وقياس — جاهزة للطباعة والمحاكاة. <a href="/wisaa/create" class="wc-share-link">شارك نموذجك ←</a></p></div></div>
 <label class="wc-searchbox">${svg('search', 18)}<span class="wisaa-sr-only">ابحث</span><input type="search" id="wc-t-q" placeholder="ابحث باسم النموذج أو الوحدة أو المهارة"></label>
</div>
<div class="wc-tfilter-bar">
 <div class="wisaa-stage-row" id="wc-t-stage">${stageBtn('all', 'الكل', 'layers', all.length)}${STAGES.map((s, idx) => stageBtn(s.id, s.ar, s.icon, stageCounts[idx])).join('')}${qiyasGeneralCount ? stageBtn('general', 'قياس وتأسيس', 'star', qiyasGeneralCount) : ''}</div>
 <div class="wc-tfilter-selects">
  <label><span>الصف</span><select id="wc-t-grade" class="wisaa-input"><option value="all">كل الصفوف</option>${GRADES.map(g => `<option value="${g.id}" data-gstage="${g.stage}">${esc(g.ar)}</option>`).join('')}</select></label>
  <label><span>المادة</span><select id="wc-t-subject" class="wisaa-input"><option value="all">كل المواد</option>${activeSubjects.map(s => `<option value="${s.id}" data-label="${esc(s.short)}">${esc(s.short)} (${AR(all.filter(m => m.subject === s.id).length)})</option>`).join('')}</select></label>
  <label><span>نوع الاختبار</span><select id="wc-t-etype" class="wisaa-input"><option value="all">كل الأنواع</option>${activeTypes.map(et => `<option value="${et.id}" data-label="${esc(et.ar)}">${esc(et.ar)} (${AR(all.filter(m => m.examType === et.id).length)})</option>`).join('')}</select></label>
  <button type="button" class="wisaa-btn wisaa-btn-ghost" id="wc-t-reset" hidden>مسح الفلاتر</button>
 </div>
</div>
<div class="wc-result-row"><strong id="wc-t-count">${esc(nM(all.length))}</strong><div class="wisaa-seg" id="wc-t-sort" role="group" aria-label="الترتيب"><button type="button" data-sort="new" aria-pressed="true">الأحدث</button><button type="button" data-sort="solved" aria-pressed="false">الأكثر حلاً</button><button type="button" data-sort="count" aria-pressed="false">الأكثر أسئلة</button></div></div>
<p class="wc-sort-note" id="wc-t-sort-note" hidden>«الأكثر حلاً» يعتمد على محاولاتك المحفوظة على هذا الجهاز؛ لا نجمع إحصاءات حلّ عامة بعد.</p>
<div id="wc-t-groups"></div>
<div class="wisaa-mcard-grid" id="wc-t-pool" hidden>${all.map(m => modelCard(m, {source: true})).join('')}</div>
<div class="wisaa-empty" id="wc-t-empty" hidden><strong>لا نماذج تطابق اختيارك</strong><p>غيّر الصف أو المادة أو نوع الاختبار أو امسح البحث. <a href="/wisaa/create">أو شارك نموذجك ←</a></p></div>`});
}

// ---------- 5. Model detail ----------
const LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const PER_PAGE = 8;
function questionLi(it, i, isLtr = false) {
  const letters = optionLettersFor(isLtr);
  const qLtr = isLtr || isMostlyLatin(it.q);
  return `<li class="wc-pq"${qLtr ? ' dir="ltr"' : ''}><p class="wc-pq-stem"><span class="wc-pq-n">${qLtr ? String(i + 1) : AR(i + 1)}</span>${renderMathHtml(it.q, {ltrParagraph: qLtr})}</p>${it.img ? `<img class="wc-pq-img" src="${esc(it.img)}" alt="${esc(it.alt || 'شكل السؤال')}" loading="lazy">` : ''}<ol class="wc-pq-opts">${it.o.map((o, k) => `<li><b>${letters[k]}</b><span>${renderMathHtml(o, {ltrParagraph: qLtr || isMostlyLatin(o)})}</span></li>`).join('')}</ol></li>`;
}
// Paper preview split into A4-proportioned pages of PER_PAGE questions (the same estimate shown on cards).
function paperPages(m, items, headHtml) {
  const isLtr = isEnglishModel(m);
  const total = Math.max(1, Math.ceil(items.length / PER_PAGE));
  const pages = [];
  for (let p = 0; p < total; p++) {
    const slice = items.slice(p * PER_PAGE, (p + 1) * PER_PAGE);
    let lastP = null;
    const lis = slice.map((it, k) => {
      const i = p * PER_PAGE + k;
      let pre = '';
      if (it.p && it.p !== lastP) {
        const ps = passageById(it.p, m);
        const continued = k === 0 && i > 0 && items[i - 1].p === it.p;
        if (ps) {
          const pLtr = isLtr || isMostlyLatin(ps.text || ps.title);
          pre = continued ? `<li class="wc-passage wc-passage--cont"${pLtr ? ' dir="ltr"' : ''}><strong>${pLtr ? 'Continued: ' : 'تابع: '}${esc(ps.title)}</strong></li>` : `<li class="wc-passage"${pLtr ? ' dir="ltr"' : ''} aria-label="نص قرائي"><strong>${esc(ps.title)}</strong><p>${esc(ps.text)}</p></li>`;
        }
      }
      lastP = it.p || null;
      return pre + questionLi(it, i, isLtr);
    }).join('');
    const label = `الصفحة ${AR(p + 1)} من ${AR(total)}`;
    pages.push(`<article class="wc-paper wc-a4" aria-label="${esc(label)}"><span class="wc-a4-label">${esc(label)}</span>${p === 0 ? headHtml : ''}<ol class="wc-pq-list">${lis}</ol><footer class="wc-a4-foot">${esc(label)}</footer></article>`);
  }
  return {html: pages.join(''), total};
}
function modelTrail(m, last) {
  if (m.community) return [['/wisaa/teachers', 'نماذج المعلمين'], ...last];
  if (!m.gradeId) {
    const tr = WISAA_TRACKS.find(x => x.id === m.track);
    const th = TRACK_HREF[m.track] || '/wisaa/category/qiyas';
    return [['/wisaa/category/qiyas', 'اختبارات قياس'], [th, tr ? tr.nameAr : m.gradeAr], ...last];
  }
  const g = gradeById(m.gradeId);
  return [['/wisaa/browse', 'المنهج'], [gradeHref(m.gradeId), g ? g.ar : m.gradeAr], [subjHref(m.gradeId, m.subject) + '?u=' + enc(m.unitId), m.unitAr], ...last];
}
const modelBack = m => (m.community ? '/wisaa/teachers' : !m.gradeId ? (TRACK_HREF[m.track] || '/wisaa/category/qiyas') : subjHref(m.gradeId, m.subject) + '?u=' + enc(m.unitId));
const sourceLine = m => (m.community
  ? `المصدر: ${esc(COMMUNITY_SOURCE_AR)}. ${m.rightsNote ? esc(m.rightsNote) + '. ' : ''}راجع الأسئلة ومفاتيحها ونطاق المصدر قبل استخدامها مع طلابك.`
  : m.source === 'wisaa_original_bank'
    ? `المصدر: ${esc(WISAA_ORIGINAL_SOURCE_AR)} — تدريب بمراجعة داخلية؛ لم يُثبت تحكيم مختص لكل سؤال أو تطابقه مع ناتج تعلم محدد.`
    : `المصدر: ${esc(SOURCE_AR)} — تدريب بمراجعة داخلية؛ لا يمثل اختبارًا رسميًا أو توقعًا لأسئلة قادمة.`);
export function renderModel(idOrModel) {
  const m = learnerView(typeof idOrModel === 'string' ? modelById(idOrModel) : idOrModel);
  if (!m) return null;
  const items = publicItems(m);
  const st = modelStats(m);
  const kinds = Object.entries(st.kinds);
  const skills = Object.entries(st.skills).sort((a, b) => b[1] - a[1]);
  const base = '/wisaa/model/' + enc(m.id);
  const playable = items.length > 0;
  const action = (href, icon, tone, title, sub, attrs = '') => `<a class="wc-action wc-action--${tone}" href="${href}"${attrs}><span class="wc-action-ico">${svg(icon, 26)}</span><span><strong>${esc(title)}</strong><small>${esc(sub)}</small></span>${chev}</a>`;
  const mail = `mailto:${WISAA_CONTACT.email}?subject=${enc('بلاغ عن خطأ في نموذج ' + m.id)}&body=${enc('رقم النموذج: ' + m.id + '\nعنوان النموذج: ' + m.title + '\nرقم السؤال:\nوصف الخطأ:\n')}`;
  const head = `<header class="wc-paper-head"><strong>${esc(m.title)}</strong><span>${esc(m.gradeAr)} · ${esc(m.subjectAr)} · ${esc(nQ(st.count))}</span></header>`;
  const pp = playable ? paperPages(m, items, head) : {html: '', total: 0};
  const tags = m.community ? [m.gradeAr, m.subjectAr, 'نموذج معلم'] : [m.gradeAr, m.subjectAr, m.practiceOnly?'تدريب إضافي':EXAM_TYPE_FULL_AR[m.examType] || TERM_AR[m.term] || '', m.unitAr];
  const skippedNote = m.community && (m.skipped || m.unresolvedResources)
    ? `<div class="wc-alert wc-alert--warn" id="wc-skipped-note">${svg('info', 18)} <span>المحفوظ في الأصل: ${esc(nQ(m.totalQuestions))}. المتاح للتدريب والطباعة من هذه الصفحة: ${esc(nQ(st.count))}.${m.unavailableReasons?.unsupported ? ` ${esc(nQ(m.unavailableReasons.unsupported))} تحتاج مسار تصحيح أو محتوى إضافيًا لا يقدمه هذا التدريب.` : ''}${m.unavailableReasons?.invalid ? ` ${esc(nQ(m.unavailableReasons.invalid))} تحتاج مراجعة النص أو الخيارات أو مفتاح الإجابة.` : ''}${m.unresolvedResources ? ` توجد ${AR(m.unresolvedResources)} عناصر أو مراجع لا تحتوي أسئلة مضمّنة قابلة للفتح هنا؛ لا نحمّل مراجع خاصة تلقائيًا.` : ''} النسخ إلى المكتبة يحفظ المحتوى الأصلي وإسناده؛ لا تُحذف الأسئلة الأخرى من الأصل.</span></div>`
    : '';
  const copyBtn = m.community
    ? `<button type="button" class="wc-action wc-action--emerald wc-copy-lib" id="wc-copy-lib" data-lib="${esc(m.id)}"><span class="wc-action-ico">${svg('plus', 26)}</span><span><strong>انسخ إلى مكتبتي</strong><small>يحفظ الأصل كاملًا وإسناده في نسخة خاصة</small></span>${chev}</button>`
    : '';
  return page({active: m.community ? '/wisaa/teachers' : '/wisaa/browse', canonicalPath: '/wisaa/model/' + enc(m.id), title: m.title, description: `نموذج ${m.title} (${m.gradeAr} · ${m.subjectAr}) — ${playable ? nQ(st.count) + ' متاحة للتدريب والطباعة' : 'تفاصيل المورد المنشور ونسخه إلى المكتبة'}.`, page: 'catalog-model', body: `
${breadcrumbs(modelTrail(m, [[null, m.title]]), modelBack(m))}
<section class="wisaa-card wc-model-head ${subCls(m)}" id="wc-model" data-model="${esc(m.id)}" data-title="${esc(m.title)}" data-grade="${esc(m.gradeAr)}" data-subject="${esc(m.subjectAr)}" data-count="${esc(st.count)}" data-community="${m.community ? '1' : '0'}">
 <div class="wc-model-title"><h1>${esc(m.title)}</h1><button type="button" class="wisaa-btn wisaa-btn-ghost wc-save" id="wc-save" aria-pressed="false">${svg('star', 18)} <span>احفظ</span></button></div>
 <div class="wisaa-mtags wc-tags">${tags.filter(Boolean).map(t => `<span>${esc(t)}</span>`).join('')}</div>
 ${m.community && m.description ? `<p class="wc-desc">${esc(m.description)}</p>` : ''}
 <p class="wc-source wc-source--calm">${svg('shield', 15)} <span>${sourceLine(m)}</span></p>
 <div class="wc-stats"><span>${st.count === 1 ? '<b>سؤال واحد</b>' : st.count === 2 ? '<b>سؤالان</b>' : `<b>${AR(st.count)}</b> ${st.count > 10 ? 'سؤالًا' : 'أسئلة'}`}</span><span>${kinds.length === 1 ? '<b>نوع واحد</b>' : kinds.length === 2 ? '<b>نوعان</b>' : `<b>${AR(kinds.length)}</b> ${kinds.length > 10 ? 'نوعًا' : 'أنواع'}`}</span><span>${skills.length === 1 ? '<b>مهارة واحدة</b>' : skills.length === 2 ? '<b>مهارتان</b>' : `<b>${AR(skills.length)}</b> ${skills.length > 10 ? 'مهارة' : 'مهارات'}`}</span>${playable ? `<span>${pp.total === 1 ? '<b>صفحة واحدة</b>' : pp.total === 2 ? '<b>صفحتان</b>' : `<b>${AR(pp.total)}</b> ${pp.total > 10 ? 'صفحة' : 'صفحات'}`} A4 تقريبًا</span>` : ''}</div>
</section>
${skippedNote}
${m.community && (m.skipped || m.unresolvedResources) ? `<section class="wisaa-card wc-partial-notice"><h2>اختر نطاق النسخة</h2><p>المصدر يحتوي ${esc(nQ(m.totalQuestions))}، والتدريب التفاعلي هنا يضم ${esc(nQ(st.count))} بإجابة واحدة فقط. الأنواع الأخرى تحتاج محرر الاختبار أو مراجعة المعلم.</p><a class="wisaa-btn wisaa-btn-primary" href="/wisaa/create?library=${enc(m.id)}">افتح الأصل كاملًا وعدّل أنواع الأسئلة</a><label class="wc-partial-accept"><input id="wc-partial-model" type="checkbox"> أوافق على تجهيز Forms للأسئلة المتاحة فقط؛ هذه نسخة جزئية من الأصل.</label></section>` : ''}
<div class="wc-actions">
 ${playable ? action(base + '/play', 'play', 'teal', 'ابدأ الاختبار التفاعلي', 'تصحيح فوري · تحليل مهارات · إعادة الأخطاء') : ''}
 ${playable ? action(base + '/play?mode=exam', 'target', 'emerald', `محاكاة بالوقت (${AR(m.durationMin || 20)} دقيقة)`, 'عدّاد تنازلي دون تلميحات + تسليم نهائي') : ''}
 ${playable ? action('/wisaa/live/host?modelId=' + enc(m.id), 'radio', 'teal', 'أطلق كجلسة صفية حية', 'رمز دخول للطلاب + شاشة عرض للسبورة') : ''}
 ${playable ? action(base + '/print', 'print', 'sky', m.skipped ? 'اطبع أسئلة التدريب المتاحة' : 'ملفات للطباعة', 'PDF · Word · OMR · مفتاح للمعلم') : ''}
 <button type="button" class="wc-action wc-action--amber" id="wc-share-btn" aria-expanded="false" aria-controls="wc-share"><span class="wc-action-ico">${svg('share', 26)}</span><span><strong>شارك</strong><small>رابط وباركود QR وواتساب</small></span>${chev}</button>
 ${playable ? `<button type="button" class="wc-action wc-action--indigo" id="wc-forms-btn"><span class="wc-action-ico">${svg('clipboard', 26)}</span><span><strong>جهّز استيراد Microsoft Forms</strong><small>ملف Word وخريطة للأسئلة المتاحة؛ تراجعه وتستورده في حسابك</small></span>${chev}</button>` : ''}
 ${copyBtn}
</div>
<div class="wc-alert" id="wc-copy-lib-msg" role="status" hidden></div>
<section class="wisaa-card wc-share" id="wc-share" hidden>
 <h2>شارك النموذج</h2>
 <div class="wc-share-grid">
  <div class="wc-qr" id="wc-qr" role="img" aria-label="رمز QR لرابط ${playable ? 'الحل التفاعلي' : 'النموذج'}"></div>
  <div><label class="wc-field"><span>${playable ? 'رابط الحل التفاعلي للطلاب' : 'رابط النموذج'}</span><input class="wisaa-input" id="wc-share-url" readonly dir="ltr" data-path="${esc(playable ? base + '/play' : base)}"></label>
  <div class="wc-row wc-share-actions"><button type="button" class="wisaa-btn wisaa-btn-primary" id="wc-copy">${svg('doc', 16)} انسخ الرابط</button><a class="wisaa-btn wisaa-btn-secondary wc-wa" id="wc-share-wa" href="https://wa.me/" target="_blank" rel="noopener noreferrer">${svg('share', 16)} شارك عبر واتساب</a><button type="button" class="wisaa-btn wisaa-btn-ghost" id="wc-share-native" hidden>${svg('share', 16)} مشاركة…</button></div>
  <p class="wisaa-muted" id="wc-copy-msg" aria-live="polite"></p>
  <p class="wisaa-muted">الطالب يحل دون تسجيل، ويرى التصحيح بعد كل سؤال. لا تُرسل مفاتيح الإجابة إلى المتصفح مسبقًا.</p></div>
 </div>
</section>
<div class="wc-alert" id="wc-forms-msg" hidden></div>
<div class="wc-detail-grid${playable ? '' : ' wc-detail-grid--solo'}">
 ${playable ? `<section class="wc-paper-wrap" id="wc-paper-wrap" aria-labelledby="wc-prev-h">
  <div class="wisaa-sec-h"><h2 id="wc-prev-h">معاينة الورقة</h2><span class="wisaa-count">${esc(nPages(pp.total))} · بدون مفتاح الإجابة</span><button type="button" class="wisaa-btn wisaa-btn-ghost wc-fs-btn" id="wc-prev-fs" aria-pressed="false">${svg('grid', 16)} <span>ملء الشاشة</span></button></div>
  <div class="wc-pages" id="wc-pages">${pp.html}</div>
 </section>` : ''}
 <aside class="wc-side">
  ${m.community ? `<section class="wisaa-card"><h2 class="wc-h3">محتوى الأصل والتدريب</h2><p class="wisaa-muted">${esc(nQ(m.totalQuestions))} في الأصل · ${esc(nQ(st.count))} متاحة هنا بإجابة واحدة وتصحيح فوري.</p><ul class="wc-source-types">${Object.entries(m.questionTypes || {}).map(([type, count]) => `<li><span>${esc(COMMUNITY_TYPE_AR[type] || type)}</span><b>${AR(count)}</b></li>`).join('')}</ul></section>` : ''}
  ${kinds.length ? `<section class="wisaa-card"><h2 class="wc-h3">أسئلة التدريب المتاحة</h2><ul class="wc-bars">${kinds.map(([k, c]) => `<li><span>${esc(KIND_AR[k])}</span><b>${AR(c)}</b><i style="--w:${Math.round((c / st.count) * 100)}%"></i></li>`).join('')}</ul></section>` : ''}
  ${skills.length ? `<section class="wisaa-card"><h2 class="wc-h3">المهارات في هذا النموذج</h2><p class="wisaa-muted">الأعداد تصف تكرار المهارات داخل هذه الأسئلة فقط؛ ليست احتمالًا لورود سؤال في اختبار قادم.</p><ul class="wc-bars">${skills.map(([k, c]) => `<li><span>${esc(k)}</span><b>${AR(c)}</b><i style="--w:${Math.round((c / st.count) * 100)}%"></i></li>`).join('')}</ul></section>` : ''}
  <section class="wisaa-card wc-report-card">
   <button type="button" class="wisaa-btn wisaa-btn-ghost wc-report" id="wc-report-btn" aria-expanded="false" aria-controls="wc-report-form">${svg('flag', 16)} بلّغ عن خطأ</button>
   <form class="wc-report-form" id="wc-report-form" hidden novalidate>
    <label class="wc-field"><span>رقم السؤال</span><select class="wisaa-input" id="wc-report-item"><option value="0">النموذج كله</option>${items.map((_, i) => `<option value="${i + 1}">السؤال ${AR(i + 1)}</option>`).join('')}</select></label>
    <label class="wc-field"><span>وصف الخطأ</span><textarea class="wisaa-input wisaa-textarea" id="wc-report-text" rows="4" minlength="10" maxlength="1000" placeholder="مثال: الخيار (ب) مكرر، أو الإجابة الصحيحة غير موجودة بين الخيارات." required></textarea></label>
    <div class="wc-report-row"><small class="wisaa-muted" id="wc-report-len">٠ / ١٠٠٠ — ١٠ أحرف على الأقل</small><button type="submit" class="wisaa-btn wisaa-btn-primary" id="wc-report-send">أرسل البلاغ</button></div>
    <div class="wc-alert" id="wc-report-msg" role="status" hidden></div>
    <p class="wisaa-muted wc-report-alt">لا تكتب اسمًا أو بريدًا أو رقم هاتف. تعذّر الإرسال؟ <a href="${esc(mail)}">راسلنا بالبريد</a>.</p>
   </form>
  </section>
 </aside>
</div>`});
}

// ---------- 6. Print configurator ----------
const COLORS = [['teal', 'أزرق وِساع'], ['sky', 'كحلي أكاديمي'], ['indigo', 'ليلي عميق'], ['violet', 'أرجواني هادئ'], ['rose', 'عنابي مدرسي'], ['amber', 'عنبري تراثي'], ['emerald', 'أخضر زمردي'], ['bw', 'أبيض وأسود — رسمي كلاسيكي']];
export const PRINT_COLORS = COLORS.map(c => c[0]);
const S_TERM = {1: 'الفصل الدراسي الأول', 2: 'الفصل الدراسي الثاني'};
const S_GOV1 = 'المملكة العربية السعودية', S_GOV2 = '', S_YEAR = '', S_ROUND = 'الدور الأول', S_PERIOD = 'الأولى';
const SAFE_LOGO_RE = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const AR_EN_FORM = {'أ': 'A', 'ب': 'B', 'ج': 'C', 'د': 'D', 'هـ': 'E', 'و': 'F'};
const EN_TERM = {'الفصل الدراسي الأول': 'First Term', 'الفصل الدراسي الثاني': 'Second Term'};
const EN_ROUND = {'الدور الأول': 'First Session', 'الدور الثاني': 'Second Session'};
const EN_PERIOD = {'الأولى': '1st', 'الثانية': '2nd', 'الثالثة': '3rd'};
const EN_SUBJ = {'اللغة الإنجليزية': 'English Language', 'كفايات الإنجليزية (STEP)': 'English (STEP)'};
const EN_GRADE = {'اختبار كفايات STEP': 'STEP Proficiency'};
const toEnDigits = s => String(s ?? '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
const marksLabel = (v, isLtr) => (isLtr ? (v === 1 ? 'Mark' : 'Marks') : (v === 1 ? 'درجة' : v === 2 ? 'درجتان' : (v >= 3 && v <= 10 && Math.floor(v) === v) ? 'درجات' : 'درجة'));
const fmtNum = (n, useEn) => { const s = String(n); return useEn ? toEnDigits(s) : AR(s.replace('.', '٫')); };
export function renderPrint(idOrModel) {
  const m = typeof idOrModel === 'string' ? modelById(idOrModel) : idOrModel;
  if (!m) return null;
  const items = publicItems(m);
  const defaultTotal = Math.round(items.reduce((sum, it) => sum + Number(it.points ?? 1), 0) * 100) / 100;
  const base = '/wisaa/model/' + enc(m.id);
  const defTerm = S_TERM[Number(m.term) >= 2 ? 2 : 1], defDurMin = Number(m.durationMin) || 45, defDur = `${AR(defDurMin)} دقيقة`;
  const seg = (name, opts, on) => `<div class="wisaa-seg" data-opt="${name}" role="group">${opts.map(([v, l]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${v === on}">${esc(l)}</button>`).join('')}</div>`;
  const toggle = (name, label, on) => `<label class="wc-toggle"><input type="checkbox" data-opt="${name}"${on ? ' checked' : ''}><span class="wc-switch" aria-hidden="true"></span><span>${esc(label)}</span></label>`;
  const fld = (opt, lbl, max, val = '', ph = '', cls = '') => `<label class="wc-field${cls ? ' ' + cls : ''}"><span>${esc(lbl)}</span><input class="wisaa-input" data-opt="${opt}" maxlength="${max}"${val ? ` value="${esc(val)}"` : ''}${ph ? ` placeholder="${esc(ph)}"` : ''}></label>`;
  return page({active: m.community ? '/wisaa/teachers' : '/wisaa/browse', title: 'الطباعة — ' + m.title, description: `إعدادات طباعة وتصدير ${m.title} بصيغة Word سعودي وA4 PDF وورقة التظليل OMR مع النماذج المتعددة.`, styles: [...STYLES, '/wisaa/catalog-sheet.css'], page: 'catalog-print', body: `
${breadcrumbs(modelTrail(m, [[base, m.title], [null, 'الطباعة']]), base)}
<div class="wc-page-head">${ico('print', 'soft-sky')}<div><h1>إعدادات الطباعة والتصدير</h1><p class="wisaa-muted">${esc(m.title)} · ${esc(m.gradeAr)} · ${esc(m.subjectAr)}</p></div></div>
<div class="wc-print-mobile-bar" id="wc-print-mobile-bar">
 <span class="wc-print-mobile-sum" id="wc-mobile-sum">${esc(nQ(items.length))} · ${AR(defaultTotal)} ${esc(marksLabel(defaultTotal, false))} · ورقة طالب + مفتاح</span>
 <a class="wisaa-btn wisaa-btn-secondary wc-print-jump" id="wc-print-jump" href="#wc-print-preview">${svg('doc', 16)} معاينة الورقة A4</a>
</div>
<div class="wc-print" id="wc-print" data-model="${esc(m.id)}" data-title="${esc(m.title)}" data-grade="${esc(m.gradeAr)}" data-subject="${esc(m.subjectAr)}" data-term="${esc(m.term || 1)}" data-duration="${esc(defDurMin)}" data-source="${esc(sourceLabelFor(m))}">
 <div class="wc-print-opts">
  ${m.community && (m.skipped || m.unresolvedResources) ? `<section class="wisaa-card wc-partial-notice"><h2>هذه معاينة جزئية</h2><p>الأصل: ${esc(nQ(m.totalQuestions))}. المتاح هنا: ${esc(nQ(items.length))}. الأنواع المحفوظة في المصدر: ${Object.entries(m.questionTypes || {}).map(([type,count]) => `${esc(COMMUNITY_TYPE_AR[type] || type)} (${AR(count)})`).join('، ')}.</p><a href="/wisaa/create?library=${enc(m.id)}">افتح الأصل كاملًا في محرر الاختبار للتعديل والطباعة</a><label class="wc-partial-accept"><input id="wc-partial-print" type="checkbox"> أوافق على تصدير الأسئلة المتاحة فقط، مع استبعاد ما لا يدعمه هذا المسار.</label></section>` : ''}
  <section class="wisaa-card wc-psec">
   <div class="wc-psec-h">${ico('clipboard', 'soft-teal', 'sm')}<div><h2>الأسئلة</h2><small id="wc-sel-count">اختر الأسئلة التي تريد تضمينها (${AR(items.length)} من ${AR(items.length)})</small></div><button type="button" class="wisaa-btn wisaa-btn-secondary" id="wc-sel-all">إلغاء الكل</button></div>
   <ul class="wc-qpick">${items.map((it, i) => `<li><label><input type="checkbox" value="${esc(it.id)}" checked><span>${AR(i + 1)}. ${renderMathHtml(it.q, {ltrParagraph: isEnglishModel(m) || isMostlyLatin(it.q)})}</span></label></li>`).join('')}</ul>
  </section>
  <section class="wisaa-card wc-psec">
   <div class="wc-psec-h">${ico('doc', 'soft-sky', 'sm')}<div><h2>رأس الورقة</h2><small>مبسّطة، أو كاملة، أو النموذج المدرسي السعودي</small></div></div>
   <label class="wc-field"><span>عنوان الاختبار</span><input class="wisaa-input" data-opt="title" id="wc-title" maxlength="120" value="${esc(m.title)}" placeholder="${esc(m.title)}"></label>
   ${seg('hdr', [['simple', 'مبسّطة'], ['full', 'كاملة'], ['saudi', 'مدرسي سعودي']], 'saudi')}
   <div class="wc-hdr-fields" id="wc-hdr-fields">${fld('school', 'اسم المدرسة', 80, '', 'مثال: مدرسة الملك فيصل المتوسطة')}${fld('teacher', 'اسم المعلم/ة', 60)}</div>
   <div class="wc-saudi-fields" id="wc-saudi-fields">
    <div class="wc-saudi-toggles">${toggle('border', 'إطار الصفحة الرسمي', true)}${toggle('basmala', 'إظهار البسملة (بسم الله الرحمن الرحيم)', true)}${toggle('sigTable', 'جدول رصد الدرجات والتواقيع (المرآة)', true)}${toggle('ministry', 'سطرا الترويسة العليا (اختياري)', false)}</div>
    <div class="wc-field" id="wc-mirror-wrap"><span>نمط جدول الرصد (المرآة)</span>${seg('mirror', [['compact', 'مختصر'], ['detailed', 'تفصيلي بالأسئلة']], 'compact')}</div>
    <div class="wc-field wc-logo-picker">
     <span>شعار المدرسة أو الجهة — اختياري</span>
     <div class="wc-logo-row">
      <label class="wisaa-btn wisaa-btn-secondary wc-logo-btn" for="wc-logo-file">اختيار شعار (PNG/JPG)</label>
      <input type="file" id="wc-logo-file" class="wisaa-sr-only" accept="image/png,image/jpeg,image/webp">
      <span id="wc-logo-thumb" hidden></span>
      <button type="button" class="wisaa-btn wisaa-btn-ghost wc-logo-rm" id="wc-logo-rm" hidden>إزالة الشعار</button>
     </div>
     <small class="wisaa-muted" id="wc-logo-msg">اختياري — يُعرض في وسط الكليشة فقط عند اختياره، ودونه تبقى الكليشة خالية من أي شعار.</small>
    </div>
    <div class="wc-saudi-grid">${fld('eduDir', 'إدارة التعليم', 80, '', 'مثال: الإدارة العامة للتعليم بمنطقة الرياض', 'wc-span-2')}${fld('eduOffice', 'مكتب التعليم (اختياري)', 80, '', 'مثال: مكتب التعليم بشرق الرياض', 'wc-span-2')}${fld('principal', 'مدير/ة المدرسة', 60, '', 'اختياري')}${fld('term', 'الفصل الدراسي', 40, defTerm, 'الفصل الدراسي الأول / الفصل الدراسي الثاني')}${fld('year', 'العام الدراسي', 24, S_YEAR, S_YEAR)}${fld('round', 'الدور', 30, S_ROUND, S_ROUND)}${fld('day', 'اليوم', 30, '', 'مثال: الأحد')}${fld('date', 'التاريخ', 30, '', 'مثال: ١٥ / ١٠ / ____ هـ')}${fld('period', 'الفترة', 24, S_PERIOD, S_PERIOD)}${fld('duration', 'الزمن', 30, defDur, defDur)}</div>
    <details class="wc-saudi-more"><summary>تخصيص سطري الترويسة العليا والمادة والصف</summary><div class="wc-saudi-grid">${fld('gov1', 'السطر الأول', 60, S_GOV1)}${fld('gov2', 'السطر الثاني (اختياري)', 60, S_GOV2, 'الجهة التعليمية (اختياري)')}${fld('subject', 'المادة (اختياري)', 60, '', m.subjectAr)}${fld('grade', 'الصف (اختياري)', 60, '', m.gradeAr)}</div></details>
   </div>
  </section>
   <section class="wisaa-card wc-psec">
   <div class="wc-psec-h">${ico('layers', 'soft-amber', 'sm')}<div><h2>عدد النماذج والمطابقة</h2><small>نماذج مختلفة الترتيب برمز مطابقة مشترك مع مفتاح الإجابة</small></div></div>
   ${seg('forms', [['1', '١'], ['2', '٢'], ['3', '٣'], ['4', '٤']], '1')}
   <div id="wc-variant-wrap" hidden><small class="wisaa-muted" style="display:block;margin:.5rem 0 .25rem">اختر نموذجًا محددًا للمعاينة وتصدير الورقة مع مفتاحها المطابق:</small>${seg('variant', [['all', 'كل النماذج'], ['0', 'نموذج أ'], ['1', 'نموذج ب'], ['2', 'نموذج ج'], ['3', 'نموذج د']], 'all')}</div>
  </section>
  <details class="wisaa-card wc-psec wc-pfold">
   <summary class="wc-pfold-sum"><span class="wc-psec-h">${ico('check', 'soft-emerald', 'sm')}<span><strong>نوع القالب وخيارات الورقة</strong><small>اختبار · ورقة عمل · كتيّب · OMR</small></span></span><span class="wc-pfold-chev" aria-hidden="true">${svg('chevron', 18)}</span></summary>
   <div class="wc-pfold-body">
    ${seg('tpl', [['exam', 'اختبار'], ['worksheet', 'ورقة عمل'], ['booklet', 'كتيّب']], 'exam')}
    ${toggle('grades', 'جدول الدرجات', true)}${toggle('explain', 'إظهار الشرح في مفتاح الإجابة', true)}${toggle('student', 'بيانات الطالب', true)}${toggle('omr', 'ورقة تظليل جانبية مدمجة (OMR)', false)}
   </div>
  </details>
  <details class="wisaa-card wc-psec wc-pfold">
   <summary class="wc-pfold-sum"><span class="wc-psec-h">${ico('award', 'soft-teal', 'sm')}<span><strong>الدرجة الكلية</strong><small>تخصيص الدرجة الكلية للاختبار</small></span></span><span class="wc-pfold-chev" aria-hidden="true">${svg('chevron', 18)}</span></summary>
   <div class="wc-pfold-body">
    <div class="wisaa-chips" id="wc-total">${[['0', 'الافتراضي'], ['10', '١٠'], ['15', '١٥'], ['20', '٢٠'], ['25', '٢٥'], ['30', '٣٠'], ['40', '٤٠'], ['50', '٥٠']].map(([v, l], i) => `<button type="button" data-total="${v}" aria-pressed="${i === 0}">${l}</button>`).join('')}</div>
    <label class="wc-field"><span>أو اكتبها</span><input type="number" min="0.01" max="200" step="0.01" class="wisaa-input" id="wc-total-custom" inputmode="decimal" placeholder="مثال: 35"></label>
    <p class="wisaa-muted" id="wc-total-note" role="status">الافتراضي يحفظ درجات الأسئلة الأصلية. المجموع المخصص يعيد توزيعها بنفس نسب الأوزان، بدقة جزء من مئة.</p>
   </div>
  </details>
  <details class="wisaa-card wc-psec wc-pfold">
   <summary class="wc-pfold-sum"><span class="wc-psec-h">${ico('users', 'soft-emerald', 'sm')}<span><strong>نسخة باسم كل طالب</strong><small id="wc-roster-count">بدون أسماء — نسخة واحدة لكل نموذج</small></span></span><span class="wc-pfold-chev" aria-hidden="true">${svg('chevron', 18)}</span></summary>
   <div class="wc-pfold-body">
    <small class="wisaa-muted">اختياري: اسم في كل سطر (حتى ٦٠ اسمًا) — تُطبع نسخة لكل طالب واسمه مكتوب</small>
    <label class="wc-field"><span class="wisaa-sr-only">أسماء الطلاب</span><textarea class="wisaa-input wisaa-textarea" id="wc-roster" rows="4" maxlength="1500" placeholder="مثال:&#10;سارة أحمد&#10;محمد علي"></textarea></label>
   </div>
  </details>
  <details class="wisaa-card wc-psec wc-pfold">
   <summary class="wc-pfold-sum"><span class="wc-psec-h">${ico('spark', 'soft-rose', 'sm')}<span><strong>لون الورقة وتنسيق الأرقام</strong><small id="wc-color-name">أبيض وأسود — رسمي كلاسيكي</small></span></span><span class="wc-pfold-chev" aria-hidden="true">${svg('chevron', 18)}</span></summary>
   <div class="wc-pfold-body">
    <div class="wc-swatches" role="group" aria-label="اللون">${COLORS.map(([v, l]) => `<button type="button" class="wc-sw wc-sw--${v}" data-color="${v}" aria-pressed="${v === 'bw'}" aria-label="${esc(l)}" title="${esc(l)}"></button>`).join('')}</div>
    <div class="wc-field"><span>تنسيق الأرقام</span>${seg('digits', [['auto', 'تلقائي'], ['ar', 'عربية ١٢٣'], ['en', 'إنجليزية 123']], 'auto')}</div>
     <div class="wc-field"><span>خط الورقة والـ Word</span>${seg('font', [['sans', 'مدرسي واضح · Noto Sans Arabic'], ['arial', 'Arial · من جهازك'], ['naskh', 'نسخ · Noto Naskh Arabic'], ['majalla', 'Sakkal Majalla · من جهازك'], ['traditional', 'Traditional Arabic · من جهازك']], 'sans')}<small class="wisaa-muted">المدرسي والنسخ يستخدمان خطوطًا محلية، مع Noto Sans للنص اللاتيني. خيارات الجهاز تُستخدم عند توفرها عليه.</small></div>
   </div>
  </details>
  <section class="wisaa-card wc-psec wc-exports">
   <div class="wc-psec-h">${ico('print', 'soft-sky', 'sm')}<div><h2>التصدير</h2></div></div>
    <a class="wc-exp" id="wc-exp-pdf" href="${base}/sheet?font=sans" target="_blank" rel="noopener">${svg('print', 20)}<span><strong>ورقة الأسئلة PDF</strong><small>صفحة طباعة A4 — اختر «حفظ كـ PDF»</small></span></a>
    <a class="wc-exp" id="wc-exp-docx" href="/api/wisaa/catalog/model/${enc(m.id)}/sheet.docx?font=sans">${svg('doc', 20)}<span><strong>ورقة الأسئلة Word</strong><small>بدون مفتاح الإجابة</small></span></a>
   <div class="wc-omr-links" id="wc-omr-links"><a class="wc-exp" id="wc-exp-omr" href="/api/wisaa/omr/print?questions=${items.length}&amp;form=${enc('أ')}&amp;title=${enc(m.title)}" target="_blank" rel="noopener">${svg('grid', 20)}<span><strong>ورقة التظليل OMR</strong><small>صفحة طباعة بمقياس ١٠٠٪ للتصحيح بالكاميرا</small></span></a></div>
    <a class="wc-exp" id="wc-exp-keypdf" href="${base}/key?font=sans" target="_blank" rel="noopener">${svg('shield', 20)}<span><strong>مفتاح الإجابة PDF</strong><small>صفحة طباعة للمعلم بعد تسجيل الدخول — جدول لكل نموذج</small></span></a>
   <button type="button" class="wc-exp" id="wc-exp-key">${svg('shield', 20)}<span><strong>مفتاح الإجابة ونموذج الإجابة</strong><small>Word — للمعلم بعد تسجيل الدخول</small></span></button>
   <button type="button" class="wc-exp" id="wc-exp-forms">${svg('clipboard', 20)}<span><strong>اختبار Microsoft Forms</strong><small>حزمة الاستيراد السريع — للمعلم</small></span></button>
   <div class="wc-alert" id="wc-exp-msg" hidden></div>
  </section>
 </div>
  <div class="wc-print-preview" id="wc-print-preview"><div class="wc-prev-bar"><strong>معاينة مباشرة</strong><span id="wc-prev-info" class="wisaa-muted"></span></div><div id="wc-prev" class="wc-prev-paper" data-exam-font="sans" aria-live="polite"><p class="wisaa-muted">جارٍ تجهيز المعاينة…</p></div></div>
</div>`});
}

// ---------- 7. Play (focus layout) ----------
export function renderPlay(idOrModel) {
  const m = typeof idOrModel === 'string' ? modelById(idOrModel) : idOrModel;
  if (!m) return null;
  return appLayout({active: '', canonicalPath: '/wisaa/model/' + enc(m.id), title: 'حل تفاعلي — ' + m.title, description: `حل تفاعلي ومحاكاة بالوقت لنموذج ${m.title} (${m.gradeAr} · ${m.subjectAr}) مع تحليل المهارات وإعادة الأخطاء.`, page: 'catalog-play', context: 'learner', focus: true, styles: STYLES, scripts: ['/wisaa/catalog-play.js'], mainClass: 'wc-play-main', body: `
<div id="wc-play" class="wc-play" data-model="${esc(m.id)}" data-title="${esc(m.title)}" data-back="/wisaa/model/${enc(m.id)}">
 <div class="wc-play-loading"><h1 class="wisaa-sr-only">حل تفاعلي — ${esc(m.title)}</h1><p>جارٍ تحميل الأسئلة…</p><noscript><p>يتطلب الحل التفاعلي تفعيل JavaScript. <a href="/wisaa/model/${enc(m.id)}/print">اطبع النموذج بدلًا من ذلك</a>.</p></noscript></div>
</div>`});
}

// ---------- 8. Library ----------
export function renderLibrary() {
  return page({active: '/wisaa/library', title: 'اختباراتي', styles: ['/assets/wisaa-visuals/wisaa-library.css'], description: 'اختباراتي وسجل نتائجي في وِساع: تتبّع عدد الاختبارات المنجزة وأفضل نتيجة ونقاط الخبرة وسلسلة الأيام المتتالية على جهازك.', page: 'catalog-library', body: `
<div class="wc-lib-head"><div><span class="wh-section-eyebrow">مساحتك في وِساع</span><h1>اختباراتي وسجلّ تدريبي</h1><p class="wisaa-muted">عد إلى نماذجك، وتابع محاولاتك المحفوظة على هذا الجهاز.</p></div><span class="wc-guest" id="wc-guest"></span></div>
<a class="wisaa-btn wisaa-btn-secondary" href="/wisaa/archive">تجميعات الاختبارات وملخصات الطالب</a>
<div class="wc-stat-tiles" id="wc-lib-stats" data-empty-stats="1">
 <div class="wc-stat"><b data-stat="tests">لا اختبارات</b><span>اختبار</span></div>
 <div class="wc-stat wc-stat--ok"><b data-stat="best" class="wstu-pct" dir="rtl">بلا تقييم</b><span>أفضل نتيجة</span></div>
 <div class="wc-stat wc-stat--xp"><b data-stat="xp">بلا نقاط</b><span>نقطة خبرة</span></div>
 <div class="wc-stat wc-stat--fire"><b data-stat="streak">لم يبدأ</b><span>أيام متتالية</span></div>
</div>
<div class="wisaa-sec-h"><h2>محاولاتي السابقة</h2><button type="button" class="wisaa-btn wisaa-btn-ghost" id="wc-lib-clear" hidden>مسح السجل</button></div>
<div id="wc-lib-history" class="wisaa-list-cards"></div>
<div class="wisaa-empty" id="wc-lib-empty"><span class="wisaa-empty-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 10h8"/><path d="M8 14h5"/></svg></span><strong>لم تحلّ أي اختبار بعد</strong><p>ابدأ بنموذج من المنهج، وستظهر نتائجك هنا على هذا الجهاز.</p><a class="wisaa-btn wisaa-btn-primary" href="/wisaa/browse">تصفّح النماذج</a></div>
<div class="wisaa-list-cards wc-lib-links">
 <a class="wisaa-list-card" href="/wisaa/learn">${ico('book', 'soft-teal')}<span><strong>دفتر التعلم والمراجعة</strong><small>محاولات التدريب المحفوظة على الخادم؛ اربطها بحسابك لاستعادتها على جهاز آخر</small></span>${chev}</a>
 <a class="wisaa-list-card" href="/wisaa/my">${ico('layers', 'soft-teal')}<span><strong>نماذجي</strong><small>النماذج التي حفظتها ومشاركاتك</small></span>${chev}</a>
 <a class="wisaa-list-card" id="wc-lib-teacher" href="/wisaa/teacher-tools#lib-card" data-lib-surface="personal">${ico('library', 'soft-sky')}<span><strong>مكتبتي والتجميعات</strong><small>افتح محرر الموارد، ورتّب التجميعات، واحفظ الإصدارات وشارك نسخة للزميل</small></span>${chev}</a>
</div>
<p class="wisaa-muted wc-lib-note">الملخصات والمفضلات أعلاه محفوظة على هذا المتصفح. محاولات التدريب سؤالًا بسؤال تُحفظ أيضًا في دفتر التعلم عند تأكيد الحفظ، ويستعيد الحساب الدفتر المرتبط به على جهاز آخر. المحاكاة الموقوتة تبقى في هذا السجل المحلي، ولا تُدمج في سجل الاختبارات المدرسية.</p>`});
}

// ---------- 9. My ----------
export function renderMy() {
  return page({active: '/wisaa/library', title: 'نماذجي', description: 'نماذجي المحفوظة ومشاركاتي في منصة وِساع للعودة السريعة إلى الاختبارات وأوراق العمل.', page: 'catalog-my', body: `
${breadcrumbs([['/wisaa/library', 'اختباراتي'], [null, 'نماذجي']], '/wisaa/library')}
<div class="wc-lib-head"><h1>نماذجي</h1><a class="wisaa-btn wisaa-btn-primary" href="/wisaa/create">${svg('plus', 18)} أنشئ نموذجاً</a></div>
<p><a class="wisaa-btn wisaa-btn-secondary" href="/wisaa/teacher-tools#lib-card">${svg('library', 18)} افتح مكتبتي والتجميعات</a></p>
<div class="wisaa-seg wc-tabs" role="tablist" id="wc-my-tabs"><button type="button" role="tab" data-tab="saved" aria-pressed="true" aria-selected="true">المحفوظة</button><button type="button" role="tab" data-tab="mine" aria-pressed="false" aria-selected="false">مشاركاتي</button></div>
<section id="wc-my-saved" role="tabpanel"><div class="wisaa-mcard-grid" id="wc-my-saved-grid"></div><div class="wisaa-empty" id="wc-my-saved-empty" hidden><strong>لا نماذج محفوظة بعد</strong><p>اضغط «احفظ» في صفحة أي نموذج ليظهر هنا (حتى ٤٠ نموذجًا على هذا الجهاز).</p><a class="wisaa-btn wisaa-btn-primary" href="/wisaa/browse">تصفّح النماذج</a></div></section>
<section id="wc-my-mine" role="tabpanel" hidden><div id="wc-my-mine-body"><p class="wisaa-muted">جارٍ التحقق من تسجيل الدخول…</p></div></section>`});
}

// ---------- 10. Community ----------
export function renderCommunity() {
  return page({active: '/wisaa/community', title: 'تجميعات المجتمع', description: 'تجميعات ونماذج مجتمع معلمي وِساع المنشورة بعد المراجعة والجاهزة للنسخ والاستخدام الصفي.', page: 'catalog-community', body: `
${breadcrumbs([['/wisaa/home', 'الرئيسية'], [null, 'تجميعات المجتمع']], '/wisaa/home')}
${banner({icon: 'globe', title: 'تجميعات مجتمع وِساع', sub: 'تجميعات ونماذج نشرها معلمون بعد المراجعة — انسخها إلى مكتبتك', count: null, tone: 'rose'})}
<form class="wc-community-search" id="wc-c-search" action="/wisaa/community" method="get"><label class="wc-searchbox"><span class="wisaa-sr-only">ابحث في التجميعات المنشورة</span>${svg('search', 18)}<input type="search" name="q" id="wc-c-q" maxlength="120" placeholder="عنوان، مادة، صف، أو نص سؤال"></label><button type="submit" class="wisaa-btn wisaa-btn-primary">ابحث</button></form>
<a class="wisaa-btn wisaa-btn-secondary" href="/wisaa/archive">تجميعات الاختبارات وملخصات الطالب</a>
<div class="wc-result-row"><strong id="wc-c-count">جارٍ التحميل…</strong><div class="wisaa-seg" id="wc-c-sort" role="group" aria-label="الترتيب"><button type="button" data-sort="copies" aria-pressed="true">الأكثر نسخاً</button><button type="button" data-sort="new" aria-pressed="false">الأحدث</button></div></div>
<p class="wisaa-muted" id="wc-c-status" role="status" aria-live="polite"></p>
<div class="wisaa-mcard-grid" id="wc-c-grid"></div>
<div class="wc-more-row"><button type="button" class="wisaa-btn wisaa-btn-secondary" id="wc-c-more" hidden>تحميل المزيد</button></div>
<div class="wisaa-empty" id="wc-c-empty" hidden><strong>لا تجميعات منشورة بعد</strong><p>كن أول من ينشر: جهّز تجميعتك في مكتبة المعلم وانشرها للمجتمع، وستظهر هنا بعد المراجعة.</p><a class="wisaa-btn wisaa-btn-primary" href="/wisaa/teacher-tools#lib-card">${svg('plus', 18)} افتح محرر التجميعات</a></div>`});
}

// ---------- Printable sheet (standalone A4 page) ----------
const SHEET_COLORS = {teal: '#1D4ED8', sky: '#0A1628', indigo: '#1E40AF', violet: '#5B21B6', rose: '#9F1239', amber: '#B45309', emerald: '#059669', bw: '#111111'};
export function digitsFn(mode) {
  if (mode === 'ar') return s => String(s).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  if (mode === 'en') return s => String(s).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  return s => String(s);
}
const pairCodeHtml = (id, label) => `<bdi class="sh-pair-code" dir="ltr">${esc(id)}</bdi> (${esc(label)})`;
const sheetSource = m => (m.community ? `${esc(COMMUNITY_SOURCE_AR)} — للاستخدام المدرسي الداخلي` : 'أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي');
function resolveSaudi(m, opts, tpl) {
  const effHdr = opts.hdr || opts.header || 'saudi';
  const isSaudi = effHdr === 'saudi' || opts.tpl === 'saudi';
  const ministry = isSaudi && opts.ministry === true;
  const s = (v, d = '') => (v !== undefined ? String(v).trim() : d);
  const rawLogo = typeof opts.logoDataUrl === 'string' ? opts.logoDataUrl.trim() : '';
  const logoDataUrl = isSaudi && rawLogo.length <= 220000 && SAFE_LOGO_RE.test(rawLogo) ? rawLogo : '';
  return {
    isSaudi, ministry,
    border: isSaudi ? opts.border !== false : Boolean(opts.border),
    sigTable: isSaudi ? (opts.sigTable !== undefined ? Boolean(opts.sigTable) : tpl === 'exam') : false,
    basmala: isSaudi ? (opts.basmala !== undefined ? Boolean(opts.basmala) : true) : false,
    mirror: opts.mirror === 'detailed' ? 'detailed' : 'compact',
    logoDataUrl,
    gov1: ministry ? s(opts.gov1, S_GOV1) : '', gov2: ministry ? s(opts.gov2, S_GOV2) : '',
    eduDir: isSaudi ? s(opts.eduDir) : '',
    eduOffice: isSaudi ? s(opts.eduOffice) : '',
    school: s(opts.schoolName || opts.school), teacher: s(opts.teacher),
    principal: isSaudi ? s(opts.principal) : '',
    term: isSaudi ? s(opts.term, S_TERM[Number(m.term) >= 2 ? 2 : 1]) : '',
    year: isSaudi ? s(opts.year, S_YEAR) : '', round: isSaudi ? s(opts.round, S_ROUND) : '',
    day: isSaudi ? s(opts.day) : '',
    period: isSaudi ? (opts.period !== undefined ? s(opts.period) : (tpl === 'exam' ? S_PERIOD : '')) : '',
    duration: isSaudi ? (s(opts.duration) || `${AR(Number(m.durationMin) || 45)} دقيقة`) : '',
    date: isSaudi ? s(opts.date) : '',
    subject: s(opts.subject) || m.subjectAr || '', grade: s(opts.grade) || m.gradeAr || '',
  };
}
const scoreFracHtml = (val, num) => `<span class="sh-m-score"><span class="sh-m-blank"></span><span>/</span><b>${num(val)}</b></span>`;
function saudiClicheHtml(ctx, {title, formLabel, showFormBadge, isKey, isLtr, tplBadge, count, total, pages, name, showStudent, num, D, useEnDigits}) {
  const enForm = AR_EN_FORM[formLabel] || formLabel;
  const org1 = isLtr ? (ctx.gov1 === S_GOV1 ? 'Kingdom of Saudi Arabia' : ctx.gov1) : (ctx.gov1 ? D(ctx.gov1) : '');
  const org2 = isLtr ? ctx.gov2 : (ctx.gov2 ? D(ctx.gov2) : '');
  const dirHtml = ctx.eduDir
    ? `<div class="sh-sh-line">${esc(isLtr ? ctx.eduDir : D(ctx.eduDir))}</div>`
    : `<div class="sh-sh-line sh-sh-fill-line"><span>${isLtr ? 'Education Directorate:' : 'إدارة التعليم:'}</span><i class="sh-dot-fill" aria-hidden="true"></i></div>`;
  const offTxt = ctx.eduOffice ? (isLtr ? ctx.eduOffice : D(ctx.eduOffice)) : '';
  const schHtml = ctx.school
    ? `<div class="sh-sh-line">${esc(isLtr ? `School: ${ctx.school}` : `المدرسة: ${D(ctx.school)}`)}</div>`
    : `<div class="sh-sh-line sh-sh-fill-line"><span>${isLtr ? 'School:' : 'المدرسة:'}</span><i class="sh-dot-fill" aria-hidden="true"></i></div>`;
  const enT = EN_TERM[ctx.term] || ctx.term;
  const enR = EN_ROUND[ctx.round] || ctx.round;
  const enY = toEnDigits(ctx.year).replace(/هـ/g, 'H').trim();
  const enP = EN_PERIOD[ctx.period] || ctx.period;
  const enDur = toEnDigits(ctx.duration).replace(/دقائق|دقيقة/g, 'min').replace(/ساعات|ساعة/g, 'hr').trim();
  const enSub = EN_SUBJ[ctx.subject] || ctx.subject;
  const enGrd = EN_GRADE[ctx.grade] || ctx.grade;
  const termLine = isLtr
    ? `${enT}${enR ? ` (${enR})` : ''}${enY ? ` — ${enY}` : ''}`
    : `${D(ctx.term)}${ctx.round ? ` (${D(ctx.round)})` : ''}`;
  const kv = (k, v, cls = '') => `<div class="sh-sh-kv${cls ? ' ' + cls : ''}"><b>${esc(k)}</b><span>${esc(v)}</span></div>`;
  const metaLines = isLtr
    ? [
        kv('Subject:', enSub),
        kv('Grade:', enGrd),
        kv('Day:', ctx.day || '............'),
        kv('Date:', ctx.date || '\u00A0\u00A0\u00A0\u00A0/\u00A0\u00A0\u00A0\u00A0/ ____ H', 'sh-sh-date-kv'),
        enP ? kv('Period:', enP) : '',
        kv('Time:', enDur),
        kv(isKey ? 'Questions:' : 'Pages:', num(isKey ? count : pages)),
      ].join('')
    : [
        kv('المادة :', D(ctx.subject)),
        kv('الصف :', D(ctx.grade)),
        kv('اليوم :', ctx.day ? D(ctx.day) : '................'),
        kv('التاريخ :', ctx.date ? D(ctx.date) : (useEnDigits ? '\u00A0\u00A0\u00A0\u00A0/\u00A0\u00A0\u00A0\u00A0/ ____ H' : '\u00A0\u00A0\u00A0\u00A0/\u00A0\u00A0\u00A0\u00A0/ ____ هـ'), 'sh-sh-date-kv'),
        ctx.period ? kv('الفترة :', D(ctx.period)) : '',
        kv('الزمن :', D(ctx.duration)),
        kv(isKey ? 'عدد الأسئلة :' : 'عدد الصفحات :', num(isKey ? count : pages)),
      ].join('');
  const tier1 = `<header class="sh-cliche-t1">
   <div class="sh-sh-col sh-sh-org">
    ${org1 ? `<div class="sh-sh-gov">${esc(org1)}</div>` : ''}
    ${org2 ? `<div class="sh-sh-gov">${esc(org2)}</div>` : ''}
    ${dirHtml}
    ${offTxt ? `<div class="sh-sh-line">${esc(offTxt)}</div>` : ''}
    ${schHtml}
   </div>
   <div class="sh-sh-col sh-sh-mid">
    ${!isLtr && ctx.basmala ? '<div class="sh-sh-basmala">بسم الله الرحمن الرحيم</div>' : ''}
    <div class="sh-sh-logo-slot"${ctx.logoDataUrl ? '' : ' hidden'}>${ctx.logoDataUrl ? `<img class="sh-sh-logo" src="${esc(ctx.logoDataUrl)}" alt="">` : ''}</div>
    <h1>${esc(isLtr ? title : D(title))}</h1>
    ${isKey ? `<div class="sh-sh-subtag">${isLtr ? 'Answer Key — Teacher Copy' : 'نموذج الإجابة'}</div>` : (tplBadge ? `<div class="sh-sh-subtag">${esc(tplBadge)}</div>` : '')}
    ${termLine ? `<div class="sh-sh-meta">${esc(termLine)}</div>` : ''}
    ${!isLtr && ctx.year ? `<div class="sh-sh-meta">العام الدراسي ${esc(D(ctx.year))}</div>` : ''}
    ${showFormBadge ? `<div class="sh-sh-form">${isLtr ? `(Form ${esc(enForm)})` : `(النموذج ${esc(formLabel)})`}</div>` : ''}
   </div>
   <div class="sh-sh-col sh-sh-meta-col">${metaLines}</div>
  </header>`;
  const tier2 = (!isKey && showStudent)
    ? `<div class="sh-cliche-t2">
   <div class="sh-ss-cell"><b>${isLtr ? 'Student Name:' : 'اسم الطالب / الطالبة :'}</b><span class="sh-ss-fill">${name ? `<strong class="sh-name">${esc(name)}</strong>` : ''}</span></div>
   <div class="sh-ss-cell"><b>${isLtr ? 'Class:' : 'الصف / الفصل :'}</b><span class="sh-ss-fill"></span></div>
   <div class="sh-ss-cell"><b>${isLtr ? 'Seat No.:' : 'رقم الجلوس :'}</b><span class="sh-ss-fill"></span></div>
  </div>`
    : '';
  let tier3 = '';
  if (!isKey && ctx.sigTable) {
    if (ctx.mirror === 'detailed') {
      const h = isLtr
        ? ['Q', 'Mark', 'Digits', 'Words', 'Grader Name & Sig.', 'Reviewer Name & Sig.', 'Auditor Name & Sig.', 'Q1', 'Total']
        : ['السؤال', 'الدرجة', 'رقماً', 'كتابةً', 'اسم المصحح وتوقيعه', 'اسم المراجع وتوقيعه', 'اسم المدقق وتوقيعه', 'س' + num(1), 'المجموع'];
      tier3 = `<table class="sh-cliche-mirror sh-mirror--detailed"><colgroup><col style="width:10%"><col style="width:13%"><col style="width:17%"><col style="width:20%"><col style="width:20%"><col style="width:20%"></colgroup><thead><tr><th rowspan="2">${h[0]}</th><th colspan="2">${h[1]}</th><th rowspan="2">${h[4]}</th><th rowspan="2">${h[5]}</th><th rowspan="2">${h[6]}</th></tr><tr><th>${h[2]}</th><th>${h[3]}</th></tr></thead><tbody><tr><td><b>${h[7]}</b></td><td>${scoreFracHtml(total, num)}</td><td></td><td rowspan="1" class="sh-m-sig"></td><td rowspan="1" class="sh-m-sig"></td><td rowspan="1" class="sh-m-sig"></td></tr><tr class="sh-sig-total"><td><b>${h[8]}</b></td><td>${scoreFracHtml(total, num)}</td><td></td><td></td><td></td><td></td></tr></tbody></table>`;
    } else {
      const h = isLtr
        ? ['Mark (Digits)', 'Mark (Words)', 'Grader Name & Sig.', 'Reviewer Name & Sig.', 'Auditor Name & Sig.']
        : ['الدرجة رقماً', 'الدرجة كتابةً', 'اسم المصحح وتوقيعه', 'اسم المراجع وتوقيعه', 'اسم المدقق وتوقيعه'];
      tier3 = `<table class="sh-cliche-mirror sh-mirror--compact"><colgroup><col style="width:16%"><col style="width:21%"><col style="width:21%"><col style="width:21%"><col style="width:21%"></colgroup><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody><tr class="sh-mirror-write"><td>${scoreFracHtml(total, num)}</td><td></td><td></td><td></td><td></td></tr></tbody></table>`;
    }
  }
  return `<div class="sh-saudi-cliche" dir="${isLtr ? 'ltr' : 'rtl'}">${tier1}${tier2}${tier3}</div>`;
}
function estimateSaudiPages(questions, m, {sigTable, mirror, tpl}) {
  let mm = (sigTable ? (mirror === 'detailed' ? 86 : 74) : 58) + 26;
  const seenP = new Set();
  for (const q of questions) {
    if (q.p && !seenP.has(q.p)) {
      seenP.add(q.p);
      const ps = passageById(q.p, m);
      if (ps) mm += 14 + Math.ceil(String(ps.text || '').length / 86) * 5.6;
    }
    const lay = optionLayoutKind(q.o);
    mm += 9 + Math.floor(String(q.q || '').length / 75) * 4.5 + (q.img ? 46 : 0);
    mm += lay === '4col' ? 11 : lay === '2col' ? 20 : q.o.reduce((s, o) => s + 9 + Math.floor(String(o || '').length / 75) * 4.5, 2);
    if (tpl === 'worksheet') mm += 18;
    else if (tpl === 'booklet') mm += 26;
  }
  return Math.max(1, Math.ceil(mm / 250));
}
const wrapBorderFrame = (border, inner) => (border
  ? `<table class="sh-frame-tbl"><thead><tr><td class="sh-frame-sp"><div class="sh-frame-gap"></div></td></tr></thead><tbody><tr><td class="sh-frame-cell">${inner}</td></tr></tbody><tfoot><tr><td class="sh-frame-sp"><div class="sh-frame-gap"></div></td></tr></tfoot></table>`
  : inner);
function saudiClosingHtml(ctx, isLtr, isKey) {
  if (isLtr) {
    return `<div class="sh-closing" dir="ltr">
  ${isKey ? '' : '<div class="sh-closing-banner">End of Questions — Best Wishes for Your Success</div>'}
  <div class="sh-closing-sigs">
   <div><strong>Subject Teacher:</strong> ${esc(ctx.teacher || '........................')}<br><span>Signature: ........................</span></div>
   <div><strong>${isKey ? 'Reviewer / Principal:' : 'School Principal:'}</strong> ${esc(ctx.principal || '........................')}<br><span>Signature / Stamp: ........................</span></div>
  </div>
 </div>`;
  }
  const leftRole = isKey ? 'المراجع / مدير/ة المدرسة:' : 'مدير/ة المدرسة:';
  return `<div class="sh-closing" dir="rtl">
  ${isKey ? '' : '<div class="sh-closing-banner">انتهت الأسئلة — مع تمنياتنا لكم بالتوفيق والنجاح</div>'}
  <div class="sh-closing-sigs">
   <div><strong>معلم/ة المادة:</strong> ${esc(ctx.teacher || '........................')}<br><span>التوقيع: ........................</span></div>
   <div><strong>${leftRole}</strong> ${esc(ctx.principal || '........................')}<br><span>التوقيع / الختم: ........................</span></div>
  </div>
 </div>`;
}
function sheetDoc(m, title, opts, toolbar, inner) {
  const color = SHEET_COLORS[opts.color] || SHEET_COLORS.teal;
  const isSaudi = opts.hdr === 'saudi' || opts.header === 'saudi' || opts.tpl === 'saudi';
  const borderOn = isSaudi ? (opts.border !== false) : Boolean(opts.border);
  const bodyCls = `sh-body${opts.color === 'bw' ? ' sh-bw' : ''}${isSaudi ? ' sh-body--saudi' : ''}`;
  const examFont = ['sans', 'majalla', 'traditional', 'arial', 'naskh'].includes(opts.font) ? opts.font : 'sans';
  const fontPreloads = ['sans', 'naskh'].includes(examFont) ? [
    '/assets/wisaa-visuals/fonts/noto-sans-latin-400.ttf', '/assets/wisaa-visuals/fonts/noto-sans-latin-700.ttf',
    ...(examFont === 'naskh'
      ? ['/assets/wisaa-visuals/fonts/noto-naskh-arabic-400.ttf', '/assets/wisaa-visuals/fonts/noto-naskh-arabic-700.ttf']
      : ['/fonts/noto-arabic-400.ttf', '/fonts/noto-arabic-700.ttf']),
  ].map(href => `<link rel="preload" href="${href}" as="font" type="font/ttf" crossorigin>`).join('') : '';
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>${fontPreloads}<link rel="stylesheet" href="/wisaa/wisaa-ui.css?v=${ASSET_VER}"><link rel="stylesheet" href="/wisaa/catalog-sheet.css?v=${ASSET_VER}"></head>
<body class="${bodyCls}"${isSaudi ? ' data-wisaa-page="catalog-sheet"' : ''} data-exam-font="${esc(examFont)}" style="--sh:${color}">
${toolbar}
${borderOn ? '<div class="sh-page-frame" aria-hidden="true"></div>' : ''}
${inner}
${isSaudi ? `<script src="/wisaa/catalog-app.js?v=${ASSET_VER}" defer></script>` : ''}<script src="/wisaa/catalog-sheet.js?v=${ASSET_VER}" defer></script></body></html>`;
}
/** Printable question sheet. One section per form, alternating 1 student -> 1 variant when a roster & multiple forms are given. */
export function renderSheet(m, opts, forms, {back = ''} = {}) {
  const isLtr = isEnglishModel(m);
  const letters = optionLettersFor(isLtr);
  const D = digitsFn(opts.digits);
  const useEnDigits = opts.digits === 'en' || (isLtr && opts.digits !== 'ar');
  const num = n => (useEnDigits ? String(n) : AR(n));
  const total = opts.total;
  const title = opts.title || m.title;
  const tpl = opts.tpl === 'worksheet' || opts.tpl === 'booklet' ? opts.tpl : 'exam';
  const ctx = resolveSaudi(m, opts, tpl);
  const tplBadge = tpl === 'worksheet' ? (isLtr ? 'Worksheet' : 'ورقة عمل') : tpl === 'booklet' ? (isLtr ? 'Practice Booklet' : 'كتيّب تدريبي') : '';
  const names = Array.isArray(opts.names) && opts.names.length ? opts.names : [null];
  const assignments = [];
  if (names[0] && forms.length > 1 && (opts.variant === null || opts.variant === undefined)) {
    names.forEach((name, idx) => assignments.push({name, form: forms[idx % forms.length]}));
  } else {
    names.forEach(name => forms.forEach(form => assignments.push({name, form})));
  }

  const omrStripHtml = f => {
    const rows = f.questions.map((_, i) => `<tr><td class="sh-omr-n">${num(i + 1)}</td>${letters.slice(0, 4).map(L => `<td><span class="sh-omr-b">${esc(L)}</span></td>`).join('')}</tr>`).join('');
    return `<aside class="sh-omr-strip" aria-label="ورقة تظليل مدمجة">
  <div class="sh-omr-h">${isLtr ? `Answer Strip · Form (${esc(f.label)})` : `ورقة التظليل · نموذج (${esc(f.label)})`}<small>${pairCodeHtml(m.id, f.label)}</small></div>
  <table class="sh-omr-tbl"><thead><tr><th>${isLtr ? '#' : 'س'}</th>${letters.slice(0, 4).map(L => `<th>${esc(L)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
</aside>`;
  };

  const workLinesHtml = count => `<div class="sh-work-lines" aria-hidden="true">${'<span class="sh-work-line"></span>'.repeat(count)}</div>`;

  const renderQItem = (q, i, lastPRef) => {
    let pre = '';
    if (q.p && q.p !== lastPRef.v) {
      const ps = passageById(q.p, m);
      if (ps) {
        const pLtr = isLtr || isMostlyLatin(ps.text || ps.title);
        const paras = String(ps.text || '').split(/\r?\n+/).map(s => s.trim()).filter(Boolean).map(pTxt => `<p>${esc(D(pTxt))}</p>`).join('');
        pre = `<li class="sh-passage"${pLtr ? ' dir="ltr"' : ''}><strong class="sh-passage-title">${esc(D(ps.title))}</strong>${paras}</li>`;
      }
    }
    lastPRef.v = q.p || null;
    const qLtr = isLtr || isMostlyLatin(q.q);
    const layout = optionLayoutKind(q.o);
    const qHtml = renderMathHtml(D(q.q), {ltrParagraph: qLtr});
    const optsHtml = q.o.map((o, k) => {
      const oStr = D(o);
      const oLtr = qLtr || isMostlyLatin(oStr);
      return `<li><b>${esc(letters[k] || num(k + 1))}</b><span class="sh-opt-txt"${oLtr ? ' dir="ltr"' : ''}>${renderMathHtml(oStr, {ltrParagraph: oLtr})}</span></li>`;
    }).join('');
    const work = tpl === 'booklet' ? workLinesHtml(3) : tpl === 'worksheet' ? workLinesHtml(2) : '';
    return `${pre}<li class="sh-q"${qLtr ? ' dir="ltr"' : ''}><p class="sh-q-stem"><span class="sh-n">${num(i + 1)}</span><span class="sh-q-txt">${qHtml} <small class="sh-q-points">(${fmtNum(q.points ?? 1, useEnDigits)} ${esc(marksLabel(q.points ?? 1, isLtr))})</small></span></p>${q.img ? `<figure class="sh-fig"><img src="${esc(q.img)}" alt="${esc(q.alt || '')}"></figure>` : ''}<ol class="sh-opts sh-opts--${layout}">${optsHtml}</ol>${work}</li>`;
  };

  const formHtml = (f, name) => {
    const n = f.questions.length;
    const showFormBadge = forms.length > 1 || (opts.variant !== null && opts.variant !== undefined);
    const lastPRef = {v: null};
    const qsLis = f.questions.map((q, i) => renderQItem(q, i, lastPRef)).join('');
    const olHtml = `<ol class="sh-qs${isLtr ? ' sh-ltr-block' : ''}"${isLtr ? ' dir="ltr"' : ''}>${qsLis}</ol>`;
    const qsBlock = ctx.isSaudi
      ? `<div class="sh-sec-banner"${isLtr ? ' dir="ltr"' : ''}><div class="sh-sec-r1"><strong>${isLtr ? 'Question 1: Multiple Choice' : 'السؤال الأول : الاختيار من متعدد'}</strong><span class="sh-sec-earned" aria-label="درجة الطالب"><span class="sh-sec-earn-lbl">${isLtr ? 'Score' : 'الدرجة'}</span></span><span class="sh-sec-max">${fmtNum(total, useEnDigits)} ${esc(marksLabel(total, isLtr))}</span></div><div class="sh-sec-r2">${isLtr ? 'Choose the correct answer for each of the following:' : 'اختر الإجابة الصحيحة لكل فقرة مما يلي:'}</div></div>${olHtml}`
      : olHtml;

    const instText = tpl === 'worksheet'
      ? (isLtr ? 'Directions: Read each item carefully, show your steps in the space below, and circle the correct choice.' : 'اقرأ كل سؤال بعناية، واستخدم مساحة الحل المخصصة ثم ضع دائرة حول رمز الإجابة الصحيحة.')
      : tpl === 'booklet'
        ? (isLtr ? 'Practice Booklet — Work through each question step by step and review your self-check box at the end.' : 'كتيّب تدريبي — أجب عن الأسئلة بخطوات واضحة ثم راجع بطاقة التحقق الذاتي في نهاية الصفحة.')
        : (isLtr ? 'Directions: Read each question carefully, then circle the letter of the correct answer.' : 'اقرأ كل سؤال جيدًا، ثم ضع دائرة حول رمز الإجابة الصحيحة.');

    const bodyInner = opts.omr
      ? `<div class="sh-body-cols sh-body-cols--omr"><div class="sh-body-main">${qsBlock}</div>${omrStripHtml(f)}</div>`
      : qsBlock;
    const bookletBox = tpl === 'booklet'
      ? `<table class="sh-grades sh-booklet-check"><tr><th>${isLtr ? 'Self-Check' : 'بطاقة التحقق الذاتي'}</th><th>${isLtr ? 'Solved Alone' : 'أنجزته بمفردي'}</th><th>${isLtr ? 'Needs Review' : 'أحتاج مراجعة'}</th><th>${isLtr ? 'Teacher Note' : 'ملاحظة المعلم'}</th></tr><tr><td>${isLtr ? 'Mastery' : 'مستوى الإتقان'}</td><td>☐ نعم · ☐ جزئيًا</td><td>☐ نعم · ☐ لا</td><td></td></tr></table>`
      : '';

    const estPages = ctx.isSaudi ? estimateSaudiPages(f.questions, m, {sigTable: ctx.sigTable, mirror: ctx.mirror, tpl}) : 1;
    const showStudent = Boolean(opts.student || name);
    const headHtml = ctx.isSaudi
      ? saudiClicheHtml(ctx, {title, formLabel: f.label, showFormBadge, isKey: false, isLtr, tplBadge, count: n, total, pages: estPages, name, showStudent, num: v => fmtNum(v, useEnDigits), D, useEnDigits})
      : `<header class="sh-head">
  <div class="sh-head-top">
   <div class="sh-head-title">
    <h1>${esc(D(title))}${showFormBadge ? ` <small>— ${isLtr ? 'Form' : 'النموذج'} (${esc(f.label)})</small>` : ''}</h1>
    <p class="sh-sub">${tplBadge ? `<strong class="sh-tpl-tag">${esc(tplBadge)}</strong> · ` : ''}${esc(m.gradeAr)} · ${esc(m.subjectAr)} · ${esc(m.unitAr)} · ${isLtr ? 'Questions:' : 'عدد الأسئلة:'} ${num(n)}</p>
    ${showFormBadge ? `<span class="sh-pair-badge">رمز مطابقة المفتاح: ${pairCodeHtml(m.id, f.label)}</span>` : ''}
   </div>
   <div class="sh-brand" aria-hidden="true">${WISAA_MONO_PRINT_SVG}</div>
  </div>
  ${opts.hdr === 'full' ? `<div class="sh-head-full"><span>المدرسة: ${esc(opts.school || '....................................')}</span><span>المعلم/ة: ${esc(opts.teacher || '..............................')}</span><span>المادة: ${esc(m.subjectAr)}</span><span>الصف: ${esc(m.gradeAr)}</span></div>` : ''}
 </header>`;

    const studentHtml = (!ctx.isSaudi && showStudent)
      ? `<div class="sh-student"${isLtr ? ' dir="ltr"' : ''}><span>${isLtr ? 'Student Name:' : 'اسم الطالب/ة:'} ${name ? `<strong class="sh-name">${esc(name)}</strong>` : '..............................................'}</span><span>${isLtr ? 'Class:' : 'الفصل:'} ..........</span><span>${isLtr ? 'Date:' : 'التاريخ:'} ..../..../........</span></div>`
      : '';

    const scoreTableHtml = (!ctx.isSaudi && opts.grades && tpl === 'exam')
      ? `<table class="sh-grades"><tr><th>${isLtr ? 'Questions' : 'عدد الأسئلة'}</th><th>${isLtr ? 'Marks / Q' : 'درجة السؤال'}</th><th>${isLtr ? 'Total Marks' : 'الدرجة الكلية'}</th><th>${isLtr ? 'Student Score' : 'درجة الطالب'}</th></tr><tr><td>${num(n)}</td><td>${f.questions.every(q => q.points === f.questions[0].points) ? num(f.questions[0].points ?? 1) : (isLtr ? "Varies by question" : "متفاوتة حسب السؤال")}</td><td>${num(total)}</td><td></td></tr></table>`
      : '';

    const footText = ctx.isSaudi
      ? `أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي · ${pairCodeHtml(m.id, f.label)}`
      : `${sheetSource(m)} · ${pairCodeHtml(m.id, f.label)}`;

    const pageCls = ctx.isSaudi ? ` sh-saudi${isLtr ? ' sh-saudi-en' : ''}${estPages > 1 ? ' sh-saudi-multi' : ''}` : '';
    const formCls = `sh-form sh-tpl--${tpl}${pageCls}${ctx.border ? ' sh-border' : ''}`;
    const content = `
 ${headHtml}
 ${studentHtml}
 ${scoreTableHtml}
 ${ctx.isSaudi ? '' : `<p class="sh-inst"${isLtr ? ' dir="ltr"' : ''}>${esc(instText)}</p>`}
 ${bodyInner}
 ${bookletBox}
 ${ctx.isSaudi ? saudiClosingHtml(ctx, isLtr, false) : ''}
 <footer class="sh-foot">${footText}</footer>`;
    return `<section class="${formCls}"${name ? ` data-student="${esc(name)}"` : ''}>${wrapBorderFrame(ctx.border, content)}</section>`;
  };
  const sections = assignments.map(({name, form}) => formHtml(form, name)).join('');
  const copies = assignments.length;
  const info = names[0]
    ? `${AR(names.length)} ${names.length > 10 ? 'طالبًا' : names.length > 2 ? 'طلاب' : names.length === 2 ? 'طالبان' : 'طالب'} · ${AR(copies)} ${copies > 10 ? 'نسخة' : copies > 2 ? 'نسخ' : copies === 2 ? 'نسختان' : 'نسخة'}${forms.length > 1 && opts.variant === null ? ' (توزيع بالتناوب على النماذج)' : ''}`
    : forms.length > 1 ? AR(forms.length) + ' نماذج — كل نموذج يبدأ بصفحة جديدة' : (opts.variant !== null ? `النموذج (${forms[0]?.label || 'أ'}) · مطابق لمفتاحه` : 'A4 · بدون مفتاح الإجابة');
  const toolbar = `<div class="sh-toolbar"><a href="/wisaa/model/${enc(m.id)}/print${esc(back)}" id="sh-back">→ رجوع للإعدادات</a><button type="button" id="sh-print">اطبع / احفظ PDF</button><span>${esc(info)}</span></div>`;
  return sheetDoc(m, `${title} — ورقة الأسئلة`, opts, toolbar, sections);
}
/** Printable answer key (teacher only — the route checks the session before calling this). */
export function renderKeySheet(m, opts, forms, {back = ''} = {}) {
  const isLtr = isEnglishModel(m);
  const letters = optionLettersFor(isLtr);
  const D = digitsFn(opts.digits);
  const useEnDigits = opts.digits === 'en' || (isLtr && opts.digits !== 'ar');
  const num = n => (useEnDigits ? String(n) : AR(n));
  const title = opts.title || m.title;
  const tpl = opts.tpl === 'worksheet' || opts.tpl === 'booklet' ? opts.tpl : 'exam';
  const ctx = resolveSaudi(m, opts, tpl);
  const showFormBadge = forms.length > 1 || (opts.variant !== null && opts.variant !== undefined);
  const inner = forms.map(f => {
    const n = f.questions.length;
    const keyCls = `sh-form sh-key${ctx.isSaudi ? ` sh-saudi${isLtr ? ' sh-saudi-en' : ''}` : ''}${ctx.border ? ' sh-border' : ''}`;
    const headHtml = ctx.isSaudi
      ? saudiClicheHtml(ctx, {title, formLabel: f.label, showFormBadge, isKey: true, isLtr, tplBadge: '', count: n, total: opts.total || n, pages: 1, name: null, showStudent: false, num: v => fmtNum(v, useEnDigits), D, useEnDigits})
      : `<header class="sh-head">
  <div class="sh-head-top">
   <div class="sh-head-title">
    <h1>${esc(D(title))} <small>— مفتاح الإجابة${showFormBadge ? ` (النموذج ${esc(f.label)})` : ''}</small></h1>
    <p class="sh-sub">${esc(m.gradeAr)} · ${esc(m.subjectAr)} · عدد الأسئلة: ${num(n)} · سري للمعلم فقط</p>
    <span class="sh-pair-badge">رمز مطابقة الورقة: ${pairCodeHtml(m.id, f.label)}</span>
   </div>
   <div class="sh-brand" aria-hidden="true">${WISAA_MONO_PRINT_SVG}</div>
  </div>
  ${opts.hdr === 'full' && (opts.school || opts.teacher) ? `<div class="sh-head-full"><span>المدرسة: ${esc(opts.school || '—')}</span><span>المعلم/ة: ${esc(opts.teacher || '—')}</span></div>` : ''}
 </header>`;
    const footText = ctx.isSaudi
      ? `نموذج إجابة خاص بالمعلم — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي · ${pairCodeHtml(m.id, f.label)}`
      : `${sheetSource(m)} · مفتاح الإجابة · ${pairCodeHtml(m.id, f.label)}`;
    const keyContent = `
 ${headHtml}
 <p class="sh-key-strip"${isLtr ? ' dir="ltr"' : ''}>${f.questions.map((q, i) => `<span>${num(i + 1)}-${esc(letters[q.key] || '؟')}</span>`).join('')}</p>
 <table class="sh-key-table"><thead><tr><th>السؤال</th><th>الإجابة</th><th>نص الإجابة</th><th>الدرجة</th><th>المهارة</th>${opts.explain ? '<th>الشرح</th>' : ''}</tr></thead><tbody>
 ${f.questions.map((q, i) => {
   const ans = D(q.o[q.key] || '');
   const ansLtr = isLtr || isMostlyLatin(ans);
   const exp = D(q.e || '');
   return `<tr><td>${num(i + 1)}</td><td><b>${esc(letters[q.key] || '؟')}</b></td><td class="${ansLtr ? 'sh-ltr-cell' : ''}"${ansLtr ? ' dir="ltr"' : ''}>${renderMathHtml(ans, {ltrParagraph: ansLtr})}</td><td>${num(q.points ?? 1)}</td><td>${esc(q.s || '—')}</td>${opts.explain ? `<td>${renderMathHtml(exp, {ltrParagraph: isMostlyLatin(exp)})}</td>` : ''}</tr>`;
 }).join('')}
 </tbody></table>
 ${ctx.isSaudi ? saudiClosingHtml(ctx, isLtr, true) : ''}
 <footer class="sh-foot">${footText}</footer>`;
    return `<section class="${keyCls}">${wrapBorderFrame(ctx.border, keyContent)}</section>`;
  }).join('');
  const toolbar = `<div class="sh-toolbar"><a href="/wisaa/model/${enc(m.id)}/print${esc(back)}" id="sh-back">→ رجوع للإعدادات</a><button type="button" id="sh-print">اطبع / احفظ PDF</button><span>${esc(forms.length > 1 ? `مفاتيح ${AR(forms.length)} نماذج — للمعلم فقط` : showFormBadge ? `مفتاح النموذج (${forms[0]?.label || 'أ'}) — للمعلم فقط` : 'مفتاح الإجابة — للمعلم فقط')}</span></div>`;
  return sheetDoc(m, `${title} — ${ctx.isSaudi ? 'نموذج الإجابة' : 'مفتاح الإجابة'}`, opts, toolbar, inner);
}
/** 401 page for the answer-key route when no teacher session is present. */
export function renderKeyGate(m, nextPath) {
  const base = '/wisaa/model/' + enc(m.id);
  return page({active: m.community ? '/wisaa/teachers' : '/wisaa/browse', title: 'مفتاح الإجابة — للمعلم', page: 'catalog-keygate', body: `
${breadcrumbs(modelTrail(m, [[base, m.title], [base + '/print', 'الطباعة'], [null, 'مفتاح الإجابة']]), base + '/print')}
<div class="wisaa-empty wc-keygate" id="wc-keygate">${ico('shield', 'soft-amber')}<h1>مفتاح الإجابة متاح للمعلم فقط</h1><p>سجّل الدخول بحساب المعلم، ثم ستعود إلى صفحة مفتاح الإجابة لنموذج «${esc(m.title)}» تلقائيًا. لا نعرض المفاتيح دون تسجيل حتى لا تصل إلى الطلاب.</p><div class="wc-row wc-center"><a class="wisaa-btn wisaa-btn-primary" id="wc-keygate-login" href="/wisaa/login?next=${enc(nextPath)}">سجّل الدخول كمعلم</a><a class="wisaa-btn wisaa-btn-secondary" href="${base}/print">رجوع للطباعة</a></div></div>`});
}
export {FORM_LABELS};
