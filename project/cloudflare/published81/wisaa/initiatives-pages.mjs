// Wisa'a Interactive Initiatives SSR Pages (/wisaa/initiatives & /wisaa/initiative/:id).
// Pure ESM for Cloudflare Workers — strict CSP, zero inline <script> or on*= handlers, all dynamic text escaped with esc().
import {appLayout, breadcrumbs, esc, svg, AR_DIGITS} from './wisaa-shell.mjs';

const THEME_BADGE_TONE = {
  manuscript: 'ochre',
  water: 'emerald',
  civic: 'emerald',
  science_lab: 'ochre',
};

const FLAGSHIP_ARTWORK = {
  manuscript: {
    src: '/assets/wisaa-visuals/initiative-archive.webp',
    alt: 'مكتبة أرشيف المخطوطات التراثية — لغز المخطوطة الضائعة',
  },
  water: {
    src: '/assets/wisaa-visuals/initiative-water.webp',
    alt: 'مشهد ترشيد المياه في المدرسة — مهمة ترشيد المياه في مدرستنا',
  },
};

// Locked honest audio provenance strings (must match audio-studio.mjs & initiatives-client.js)
const STUDIO_AUDIO_LABEL_AR = 'سرد صوتي مولّد مسبقًا (MP3 — غير بشري)';
const STUDIO_AUDIO_TITLE_AR = 'سرد صوتي رقمي مولّد مسبقًا في الاستوديو (MP3) — ليس تسجيلًا بصوت ممثلين بشريين';
const DEVICE_AUDIO_LABEL_AR = 'نطق صوتي تلقائي من الجهاز';

function renderInitiativeCard(init, idx = 0) {
  const tone = THEME_BADGE_TONE[init.theme] || 'emerald';
  const art = init.builtin ? FLAGSHIP_ARTWORK[init.theme] : null;
  const durationLabel = `${AR_DIGITS(init.estimatedMinutes || 6)} دقائق`;
  const visualHtml = art
    ? `<img class="wi-card-art" src="${esc(art.src)}" alt="${esc(art.alt)}" width="1100" height="620" loading="eager" decoding="async"><div class="wi-card-art-scrim" aria-hidden="true"></div><div class="wi-card-art-badges"><span class="wi-pill wi-pill--${esc(tone)}">${esc(init.subjectAr)}</span><span class="wi-pill wi-pill--glass">${esc(durationLabel)}</span></div>`
    : `<svg viewBox="0 0 280 120" class="wi-thumb-svg" focusable="false" aria-hidden="true"><rect width="280" height="120" rx="12" fill="${init.theme === 'manuscript' ? '#FEF3C7' : '#EFF6FF'}"/><rect x="28" y="20" width="112" height="80" rx="8" fill="#FFFFFF" stroke="${init.theme === 'manuscript' ? '#D97706' : '#1D4ED8'}" stroke-width="2.2"/><line x1="44" y1="42" x2="122" y2="42" stroke="#1D4ED8" stroke-width="2.4" stroke-linecap="round"/><line x1="44" y1="60" x2="112" y2="60" stroke="#94A3B8" stroke-width="2" stroke-linecap="round"/><line x1="44" y1="76" x2="98" y2="76" stroke="#94A3B8" stroke-width="2" stroke-linecap="round"/><circle cx="208" cy="60" r="24" fill="#FFFFFF" stroke="#0A1628" stroke-width="2.2"/><path d="M198 60h20M208 50v20" stroke="${init.theme === 'manuscript' ? '#D97706' : '#10B981'}" stroke-width="2.4" stroke-linecap="round"/></svg>`;

  return `<article class="wi-card wi-card--${esc(init.theme || 'civic')}${art ? ' wi-card--illustrated' : ''}" data-initiative-id="${esc(init.id)}" style="--d:${esc(idx)}">
   <div class="wi-card-visual wi-card-visual--${esc(init.theme || 'civic')}${art ? ' wi-card-visual--art' : ''}">
    ${visualHtml}
   </div>
   <div class="wi-card-body">
    ${art ? '' : `<div class="wi-card-meta"><span class="wi-pill wi-pill--${esc(tone)}">${esc(init.subjectAr)}</span><span class="wi-pill wi-pill--muted">${esc(durationLabel)}</span></div>`}
    <span class="wi-card-grade">${esc(init.gradeAr)}</span>
    <h3>${esc(init.titleAr)}</h3>
    <p class="wi-card-sub">${esc(init.subtitleAr)}</p>
    <p class="wi-card-skill"><strong>المهارة:</strong> ${esc(init.skillAr)}</p>
    <div class="wi-card-actions">
     <a class="wisaa-btn wisaa-btn-primary wi-card-cta" href="/wisaa/initiative/${encodeURIComponent(init.id)}">${svg('play', 16)}<span>ابدأ المبادرة الآن</span></a>
     <div class="wi-card-icon-group">
      <button type="button" class="wi-icon-action" data-wi-share-init="${esc(init.id)}" data-wi-share-title="${esc(init.titleAr)}" title="إنشاء رابط مشاركة للفصل" aria-label="إنشاء رابط للفصل — ${esc(init.titleAr)}">${svg('share', 17)}</button>
      <button type="button" class="wi-icon-action" data-wi-evidence-init="${esc(init.id)}" data-wi-evidence-title="${esc(init.titleAr)}" title="شواهد وتقرير المبادرة" aria-label="الشواهد والتقرير — ${esc(init.titleAr)}">${svg('chart', 17)}</button>
     </div>
    </div>
   </div>
  </article>`;
}

export function renderInitiativesHubPage(initiatives = [], {signedIn = false, teacherName = ''} = {}) {
  const flagships = initiatives.filter(i => i.builtin);
  const custom = initiatives.filter(i => !i.builtin);
  const optionsHtml = initiatives.map(i => `<option value="${esc(i.id)}">${esc(i.titleAr)} (${esc(i.subjectAr)})</option>`).join('');
  const teacherCueHtml = signedIn
    ? `<p class="wisaa-muted wi-auth-ready"><span class="wi-auth-dot" aria-hidden="true"></span>حساب المعلم مفعّل${teacherName ? ` (${esc(teacherName)})` : ''}: راجع مشاركات الطلاب المكتملة وقيد التنفيذ وولّد تقرير المبادرة مباشرة دون اختبار.</p>`
    : `<p class="wisaa-muted">راجع مشاركات الطلاب المكتملة وقيد التنفيذ وولّد تقريرًا رسميًا بمؤشرات مقفلة في استوديو التقارير. <a class="wi-inline-link" href="/wisaa/login?next=%2Fwisaa%2Finitiatives">سجّل الدخول بحساب المعلم</a></p>`;
  const evDefaultHtml = signedIn
    ? '<p class="wisaa-muted">اختر المبادرة واضغط «تحديث شواهد النشاط» لعرض مشاركات فصلك وتوليد التقرير الفوري.</p>'
    : '<p class="wisaa-muted">سجّل الدخول بحساب المعلم ثم اضغط «تحديث شواهد النشاط» لعرض الشواهد الحقيقية لفصلك.</p>';

  const body = `
${breadcrumbs([['/wisaa/home', 'الرئيسية'], ['/wisaa/learn', 'التدريب'], [null, 'المبادرات التفاعلية']], '/wisaa/home')}
<div class="wi-hub" id="wi-hub" data-wi-page="hub" data-signed-in="${signedIn ? '1' : '0'}">
 <header class="wi-hero">
  <div class="wi-hero-bar">
   <span class="wi-kicker">المبادرات التفاعلية · وِساع</span>
   <details class="wi-resume-disclosure" id="wi-resume-disclosure">
    <summary class="wi-resume-pill" aria-label="إدخال رمز استكمال محفوظ">
     ${svg('spark', 15)}
     <span>لدي رمز استكمال <b dir="ltr">RES-…</b></span>
     <span class="wi-resume-caret" aria-hidden="true">▾</span>
    </summary>
    <div class="wi-resume-panel">
     <form id="wi-hub-resume-form" class="wi-resume-form">
      <label>المبادرة<select id="wi-hub-resume-init" class="wisaa-input">${optionsHtml}</select></label>
      <label>رمز الاستكمال<input id="wi-hub-resume-code" class="wisaa-input" dir="ltr" placeholder="RES-XXXX-XXXX" autocomplete="off"></label>
      <button type="submit" class="wisaa-btn wisaa-btn-primary">استكمال من نقطة التوقف</button>
     </form>
     <div id="wi-hub-resume-msg" class="wi-inline-msg" aria-live="polite"></div>
    </div>
   </details>
  </div>
  <div class="wi-hero-copy">
   <h1>مبادرات صفية تفاعلية بالصوت والأثر — وتقرير شواهد فوري</h1>
   <p>قصص ومهام مدرسية مشوّقة بسرد صوتي واضح وترجمة نصية، يختار فيها الطالب قراره ويرى أثره فورًا ثم يطبّقه في موقف جديد، بينما يوثّق المعلم الشواهد ويصدر التقرير بضغطة زر.</p>
  </div>
 </header>

 <div class="wi-tabs-shell" data-ws-tabs="initiatives">
  <div class="ws-tabs-bar wi-tabs-bar" role="tablist" aria-label="أقسام المبادرات التفاعلية">
   <button type="button" class="ws-tab-btn is-active" role="tab" id="wi-tab-gallery" data-tab-target="gallery" aria-controls="wi-panel-gallery" aria-selected="true" tabindex="0">المبادرات التفاعلية الجاهزة</button>
   <button type="button" class="ws-tab-btn" role="tab" id="wi-tab-evidence" data-tab-target="evidence" aria-controls="wi-panel-evidence" aria-selected="false" tabindex="-1">لوحة الشواهد وتقرير المبادرة</button>
   <button type="button" class="ws-tab-btn" role="tab" id="wi-tab-create" data-tab-target="create" aria-controls="wi-panel-create" aria-selected="false" tabindex="-1">صمّم مبادرة جديدة لفصلك</button>
  </div>

  <div class="ws-tab-panel is-active" id="wi-panel-gallery" role="tabpanel" aria-labelledby="wi-tab-gallery" data-tab-id="gallery" aria-hidden="false">
   <section class="wi-section" aria-labelledby="wi-flagships-h">
    <div class="wi-section-head">
     <h2 id="wi-flagships-h">المبادرات التفاعلية الجاهزة</h2>
     <p class="wisaa-muted">نموذجان قصصيّان جاهزان للفصل الدراسي مع أثر بصري فوري ومهمة نقل مستقلة وتوثيق شواهد المعلم.</p>
    </div>
    <div class="wi-cards-grid" id="wi-flagships-list">${flagships.map((it, i) => renderInitiativeCard(it, i)).join('')}</div>
   </section>

   <section class="wi-section wi-custom-section" id="wi-custom-sec" aria-labelledby="wi-custom-h"${custom.length ? '' : ' hidden'}>
    <div class="wi-section-head">
     <h2 id="wi-custom-h">مبادراتي المصمّمة للمدرسة والفصل</h2>
     <p class="wisaa-muted">جاهزة للمشاركة فورًا مع طلاب فصلك مع حفظ الاستكمال وتوثيق الشواهد.</p>
    </div>
    <div class="wi-cards-grid" id="wi-custom-list">${custom.map((it, i) => renderInitiativeCard(it, i)).join('')}</div>
   </section>
  </div>

  <div class="ws-tab-panel" id="wi-panel-evidence" role="tabpanel" aria-labelledby="wi-tab-evidence" data-tab-id="evidence" aria-hidden="true">
   <section class="wi-panel wi-panel--wide" id="wi-evidence-sec" aria-labelledby="wi-ev-h">
    <div class="wi-panel-head">
     <h2 id="wi-ev-h">لوحة شواهد النشاط وتوليد تقرير المبادرة</h2>
     ${teacherCueHtml}
    </div>
    <div class="wi-form-row">
     <label>اختر المبادرة<select id="wi-ev-select" class="wisaa-input">${optionsHtml}</select></label>
     <label>اسم الفصل للمشاركة<input id="wi-assign-class" class="wisaa-input" placeholder="مثال: سادس ابتدائي أ" data-sample="سادس ابتدائي أ" maxlength="80"></label>
    </div>
    <div class="wi-actions-row">
     <button type="button" id="wi-create-assign-btn" class="wisaa-btn wisaa-btn-secondary">إنشاء رابط مشاركة للفصل</button>
     <button type="button" id="wi-load-ev-btn" class="wisaa-btn wisaa-btn-ghost">تحديث شواهد النشاط</button>
     <button type="button" id="wi-gen-report-btn" class="wisaa-btn wisaa-btn-primary">توليد تقرير المبادرة من الشواهد</button>
     <button type="button" class="wisaa-btn wisaa-btn-ghost" data-fill-sample="wi-evidence-sec">تعبئة مثال</button>
    </div>
    <div id="wi-assign-out" class="wi-result-box" aria-live="polite"></div>
    <div id="wi-ev-out" class="wi-result-box" aria-live="polite">${evDefaultHtml}</div>
    <div id="wi-report-out" class="wi-result-box" aria-live="polite"></div>
   </section>
  </div>

  <div class="ws-tab-panel" id="wi-panel-create" role="tabpanel" aria-labelledby="wi-tab-create" data-tab-id="create" aria-hidden="true">
   <section class="wi-panel wi-panel--wide" id="wi-generator-sec" aria-labelledby="wi-gen-h">
    <div class="wi-panel-head wi-panel-head--split">
     <div>
      <h2 id="wi-gen-h">صمّم مبادرة تفاعلية جديدة لفصلك</h2>
      <p class="wisaa-muted">أنشئ نشاطًا تفاعليًا خاصًا بمدرستك يبدأ بموقف قصير، ثم قرار يرى الطالب أثره، فموقف تطبيقي مستقل ورابط مشاركة فوري.</p>
     </div>
     <button type="button" class="wisaa-btn wisaa-btn-ghost" data-fill-sample="wi-generator-form">تعبئة مثال جاهز</button>
    </div>
    <form id="wi-generator-form" class="wi-gen-form">
     <div class="wi-gen-group">
      <h3 class="wi-gen-group-h">١ · هوية المبادرة والمهارة المستهدفة</h3>
      <label>عنوان المبادرة<input id="wig-title" class="wisaa-input" required minlength="4" placeholder="مبادرة ترشيد الورق وإعادة التدوير" data-sample="مبادرة ترشيد الورق وإعادة التدوير"></label>
      <div class="wi-form-row">
       <label>المادة / المجال<input id="wig-subject" class="wisaa-input" placeholder="العلوم والنشاط الطلابي" data-sample="العلوم والنشاط الطلابي"></label>
       <label>الصف<input id="wig-grade" class="wisaa-input" placeholder="الخامس الابتدائي" data-sample="الخامس الابتدائي"></label>
      </div>
      <div class="wi-form-row">
       <label>الطابع البصري والصوتي<select id="wig-theme" class="wisaa-input"><option value="civic">المواطنة والمبادرات المدرسية</option><option value="water">محاكاة العلوم والبيئة</option><option value="manuscript">أرشيف القراءة والاستدلال</option></select></label>
       <label>المهارة المستهدفة<input id="wig-skill" class="wisaa-input" placeholder="اقتراح حل عملي قابل للقياس" data-sample="اقتراح حل عملي قابل للقياس وتطبيقه في موقف جديد"></label>
      </div>
     </div>
     <div class="wi-gen-group">
      <h3 class="wi-gen-group-h">٢ · مشهد البداية والقرار التفرّعي</h3>
      <label>مشهد البداية (يُقرأ صوتيًا مع ترجمة نصية)<textarea id="wig-opening" class="wisaa-textarea" rows="3" required placeholder="صف الموقف القصير للطلاب…" data-sample="يستهلك فصلنا مئتي ورقة مطبوعة أسبوعيًا ويُلقى نصفها بعد استخدام وجه واحد فقط. مهمتك اختيار حل يقلّل الهدر فورًا."></textarea></label>
      <label>سؤال القرار التفرّعي<textarea id="wig-prompt" class="wisaa-textarea" rows="2" required placeholder="أي إجراء تبدأ به خلال هذا الأسبوع؟" data-sample="أي إجراء تبدأ به مع زملائك خلال هذا الأسبوع؟"></textarea></label>
      <label>الخيار الأمثل (أثر مرتفع)<input id="wig-opt-label" class="wisaa-input" required placeholder="تخصيص صندوق مسودات والطباعة على الوجهين" data-sample="تخصيص صندوق مسودات والطباعة على الوجهين"></label>
      <label>تفسير الخيار الأمثل<input id="wig-opt-exp" class="wisaa-input" placeholder="أثر القرار الأمثل على الفصل…" data-sample="يخفض استهلاك الورق إلى النصف فورًا ويعزّز عادة يومية قابلة للقياس."></label>
      <label>الخيار البديل (مسار تصحيحي)<input id="wig-alt-label" class="wisaa-input" required placeholder="كتابة لافتة فقط دون صناديق فرز" data-sample="كتابة لافتة واحدة فقط دون توفير صناديق فرز"></label>
      <label>تفسير الخيار البديل<input id="wig-alt-exp" class="wisaa-input" placeholder="لماذا يحتاج هذا القرار إلى تعديل؟" data-sample="اللافتة وحدها لا تتيح آلية عملية لإعادة استخدام الورق."></label>
     </div>
     <div class="wi-gen-group">
      <h3 class="wi-gen-group-h">٣ · مهمة التطبيق المستقل (موقف جديد دون تلميحات)</h3>
      <label>سؤال التطبيق المستقل<input id="wig-tr-stem" class="wisaa-input" required placeholder="سؤال موقف جديد لتطبيق المهارة…" data-sample="في مكتبة المنزل تتراكم أوراق مطبوعة من وجه واحد؛ ما التصرف الأكثر فاعلية؟"></label>
      <label>الإجابة الصحيحة للتطبيق المستقل<input id="wig-tr-ok" class="wisaa-input" required placeholder="التصرف الأكثر فاعلية…" data-sample="تدبيسها كدفتر مسودات للواجبات والطباعة على الوجهين مستقبلًا"></label>
      <label>خيار مشتّت مقنع<input id="wig-tr-bad1" class="wisaa-input" required placeholder="خيار بديل غير دقيق…" data-sample="شراء طابعة أكبر دون تغيير طريقة الطباعة"></label>
     </div>
     <div class="wi-actions-row">
      <button type="submit" id="wig-submit-btn" class="wisaa-btn wisaa-btn-primary">إنشاء ونشر المبادرة مع رابط الفصل</button>
     </div>
     <div id="wig-out" class="wi-result-box" aria-live="polite"></div>
    </form>
   </section>
  </div>
 </div>
</div>`;

  return appLayout({
    active: ['/wisaa/initiatives', '/wisaa/tools'],
    canonicalPath: '/wisaa/initiatives',
    title: 'المبادرات التفاعلية',
    body,
    page: 'initiatives-hub',
    context: 'teacher',
    styles: ['/wisaa/initiatives.css'],
    scripts: ['/wisaa/initiatives-client.js'],
  });
}

export function renderInitiativePlayerPage(init, {assignCode = '', resumeCode = ''} = {}) {
  const theme = init.theme || 'civic';
  const openingArt = init.builtin ? FLAGSHIP_ARTWORK[theme] : null;
  const isStudioAudio = init.opening?.audioTier === 'studio_generated';
  const body = `
<div class="wi-player-shell wi-theme--${esc(theme)}" id="wi-player-root"
  data-wi-page="player"
  data-init-id="${esc(init.id)}"
  data-init-theme="${esc(theme)}"
  data-assign-code="${esc(assignCode)}"
  data-resume-code="${esc(resumeCode)}">
 <header class="wi-top-bar">
  <div class="wi-top-right">
   <a href="/wisaa/initiatives" class="wisaa-btn wisaa-btn-ghost wi-back-btn" id="wi-back-link">${svg('chevron', 16)} <span>المبادرات</span></a>
   <div class="wi-top-titles">
    <span class="wi-top-subj">${esc(init.subjectAr)} · ${esc(init.gradeAr)}</span>
    <h1 id="wi-title">${esc(init.titleAr)}</h1>
   </div>
  </div>
  <div class="wi-top-controls" role="toolbar" aria-label="أدوات الصوت والعرض">
   <button type="button" id="wi-mute-btn" class="wi-ctrl-btn" aria-pressed="false" aria-label="كتم الصوت">${svg('sound', 18)} <span>الصوت</span></button>
   <button type="button" id="wi-captions-btn" class="wi-ctrl-btn is-on" aria-pressed="true" aria-label="إظهار أو إخفاء الترجمة النصية">${svg('doc', 18)} <span>الترجمة</span></button>
   <button type="button" id="wi-speed-btn" class="wi-ctrl-btn" aria-pressed="false" aria-label="سرعة السرد"><span>١×</span></button>
   <span id="wi-resume-chip" class="wi-resume-chip" hidden></span>
  </div>
 </header>

 <div class="wi-audio-strip" id="wi-audio-strip" aria-label="شريط السرد الصوتي">
  <button type="button" id="wi-audio-play-btn" class="wi-play-btn" aria-pressed="false">${svg('play', 18)} <span>استمع للسرد</span></button>
  <div class="wi-audio-track-wrap">
   <div class="wi-audio-bar" aria-hidden="true"><span id="wi-audio-fill" class="wi-audio-fill" style="inline-size:0%"></span></div>
   <div class="wi-audio-meta">
    <span id="wi-audio-time" dir="ltr">0:00 / 0:00</span>
    <span id="wi-audio-provenance" class="wi-prov-badge" data-audio-tier="${esc(init.opening?.audioTier || 'studio_generated')}" title="${esc(isStudioAudio ? STUDIO_AUDIO_TITLE_AR : 'نطق تلقائي عبر المتصفح')}">${esc(isStudioAudio ? STUDIO_AUDIO_LABEL_AR : DEVICE_AUDIO_LABEL_AR)}</span>
   </div>
  </div>
  <p id="wi-audio-status" class="wi-audio-status" role="status" hidden></p>
 </div>

 <div id="wi-caption-box" class="wi-caption-box" aria-live="polite">
  <span class="wi-caption-lbl">الترجمة النصية للسرد:</span>
  <p id="wi-caption-text">${esc(init.opening?.transcriptAr || init.opening?.sceneCaptionAr || '')}</p>
 </div>

 ${openingArt ? `<figure class="wi-opening-banner" id="wi-opening-banner">
  <img class="wi-opening-banner-img" src="${esc(openingArt.src)}" alt="${esc(openingArt.alt)}" width="1100" height="620" loading="eager" decoding="async">
  <figcaption class="wi-opening-banner-cap">${esc(init.opening?.eyebrowAr || init.titleAr)}</figcaption>
 </figure>` : ''}

 <div id="wi-stage-mount" class="wi-stage-mount" aria-live="polite">
  <div class="wi-loading-box">جارٍ تجهيز مشهد المبادرة التفاعلية…</div>
 </div>

 <footer class="wi-player-foot">
  <span>${esc(init.contentNoticeAr)}</span>
  <span id="wi-save-status" class="wi-save-status" role="status">الحفظ التلقائي للاستكمال مفعّل</span>
 </footer>
</div>`;

  return appLayout({
    active: ['/wisaa/initiatives', '/wisaa/tools'],
    canonicalPath: '/wisaa/initiative/' + encodeURIComponent(init.slug || init.id),
    title: init.titleAr,
    body,
    page: 'initiative-player',
    context: 'learner',
    focus: true,
    styles: ['/wisaa/initiatives.css'],
    scripts: ['/wisaa/initiatives-client.js'],
  });
}
