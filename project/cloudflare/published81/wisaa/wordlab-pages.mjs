// Wisa'a Word Lab SSR pages (/wisaa/language-lab/*). Every dynamic value is escaped with esc().
import {appLayout, esc, svg} from './wisaa-shell.mjs';
import {ALPHABET_DATA, PHONICS_MINIMAL_PAIRS, CURRICULUM_BOOKS} from './language-lab-data.mjs';
import {LETTERS, PHONEMES, PHONEME_GROUPS, CORE_WORDS, LEVEL_SIZE, WORD_TOPICS, MINIMAL_PAIRS, BADGES, wordlabStats} from './wordlab-data.mjs';
import {AUDIO_PROVENANCE} from './audio-studio.mjs';

const BASE = '/wisaa/language-lab';
const fmt = n => Number(n).toLocaleString('en-US');
const AR = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const AR_FMT = n => AR(fmt(n)).replace(/,/g, '٬');
const TTS_FRIENDLY_AR = 'نطق تلقائي (غير بشري)';
const LETTER_TIPS = Object.fromEntries(LETTERS.map(l => [l.upper, l.tipAr]));
const LETTER_EXAMPLES_EN_AR = {
  A: {en: 'I eat a fresh red apple every morning.', ar: 'آكل تفاحة حمراء طازجة كل صباح.'},
  B: {en: 'Open your English book to page ten.', ar: 'افتح كتابك الإنجليزي على الصفحة العاشرة.'},
  C: {en: 'The small cat sleeps near the warm window.', ar: 'تنام القطة الصغيرة قرب النافذة الدافئة.'},
  D: {en: 'Keep your notebook tidy on the desk.', ar: 'حافظ على دفترك مرتبًا فوق المكتب.'},
  E: {en: 'We had a boiled egg for breakfast.', ar: 'تناولنا بيضة مسلوقة في وجبة الإفطار.'},
  F: {en: 'A silver fish swims across the clear pond.', ar: 'تسبح سمكة فضية في البركة الصافية.'},
  G: {en: 'The school gate opens early at sunrise.', ar: 'تفتح بوابة المدرسة باكرًا عند الشروق.'},
  H: {en: 'Our family house has a quiet garden.', ar: 'يضم منزل عائلتنا حديقة هادئة.'},
  I: {en: 'This fountain pen uses smooth dark ink.', ar: 'يستخدم هذا القلم حبرًا داكنًا سلسًا.'},
  J: {en: 'Mom keeps sweet honey in a glass jar.', ar: 'تحفظ أمي العسل الحلو في جرة زجاجية.'},
  K: {en: 'Do not forget the front door key.', ar: 'لا تنسَ مفتاح الباب الأمامي.'},
  L: {en: 'Turn on the study lamp while reading.', ar: 'أشعل مصباح الدراسة أثناء القراءة.'},
  M: {en: 'The bright moon shines over the desert.', ar: 'يضيء القمر الساطع فوق الصحراء.'},
  N: {en: 'Write every new word in your notebook.', ar: 'اكتب كل كلمة جديدة في دفترك.'},
  O: {en: 'She peeled a sweet orange after class.', ar: 'قشّرت برتقالة حلوة بعد الحصة.'},
  P: {en: 'Please pass me a clean pen to write.', ar: 'من فضلك ناولني قلمًا نظيفًا للكتابة.'},
  Q: {en: 'The wise queen listened to her people.', ar: 'استمعت الملكة الحكيمة إلى شعبها.'},
  R: {en: 'Draw a straight line with your ruler.', ar: 'ارسم خطًا مستقيمًا باستخدام مسطرتك.'},
  S: {en: 'The warm sun rises in the east.', ar: 'تشرق الشمس الدافئة من جهة الشرق.'},
  T: {en: 'We rested under a tall palm tree.', ar: 'استرحنا تحت ظل شجرة نخيل عالية.'},
  U: {en: 'Carry an umbrella when dark clouds gather.', ar: 'احمل مظلة عندما تتجمع الغيوم الداكنة.'},
  V: {en: 'The school van arrives right on time.', ar: 'تصل الشاحنة المدرسية الصغيرة في موعدها تمامًا.'},
  W: {en: 'Save clean water every single day.', ar: 'حافظ على الماء النظيف في كل يوم.'},
  X: {en: 'The doctor checked the clear X-ray image.', ar: 'فحص الطبيب صورة الأشعة السينية الواضحة.'},
  Y: {en: 'Bright yellow flowers bloom in spring.', ar: 'تتفتح الزهور الصفراء الزاهية في الربيع.'},
  Z: {en: 'A striped zebra runs fast on the plain.', ar: 'يركض الحمار الوحشي المخطط بسرعة في السهل.'},
};
const HERO_APPLE_SVG = `<svg viewBox="0 0 64 64" width="68" height="68" class="wl-art-svg" focusable="false" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#fee2e2"/><path d="M32 19c-1.5-5 1-10 4-11" fill="none" stroke="#78350f" stroke-width="3.2" stroke-linecap="round"/><path d="M34 15c5-5 12-4 13 1-5 4-10 3-13-1z" fill="#16a34a"/><path d="M32 22c-7-4-17 0-17 12 0 11 7 20 13 20 2.5 0 3.2-1.4 4-1.4s1.5 1.4 4 1.4c6 0 13-9 13-20 0-12-10-16-17-12z" fill="#ef4444"/><ellipse cx="23" cy="31" rx="3.2" ry="6.2" transform="rotate(-18 23 31)" fill="#fecaca" opacity=".75"/></svg>`;
export const WORDLAB_SECTIONS = [
  {key: 'alphabet', href: `${BASE}/alphabet`, ar: 'الحروف', emoji: '🔤', en: 'The Alphabet'},
  {key: 'sounds', href: `${BASE}/sounds`, ar: 'الأصوات', emoji: '🔊', en: 'English Sounds'},
  {key: 'words', href: `${BASE}/words`, ar: 'الكلمات', emoji: '📚', en: 'Words'},
  {key: 'rounds', href: `${BASE}/rounds`, ar: 'الجولات', emoji: '🎮', en: 'Game Rounds'},
];

function layout(page, title, body, wlPage, canonicalPath = BASE) {
  return appLayout({
    active: BASE, title, page, context: 'learner', canonicalPath,
    styles: ['/wisaa/wordlab.css', '/wisaa/catalog.css'], scripts: ['/wisaa/wordlab-client.js'], mainClass: 'wl-main',
    body: `<div class="wl-root" data-wl-page="${esc(wlPage)}">${body}</div>`,
  });
}

function sectionSegNav(activeKey = 'landing') {
  const items = [
    {key: 'landing', href: BASE, ar: 'نظرة عامة'},
    ...WORDLAB_SECTIONS.map(s => ({key: s.key, href: s.href, ar: s.ar})),
  ];
  return `<nav class="wl-seg-nav" aria-label="أقسام مختبر الكلمات">${items.map(s => `<a href="${esc(s.href)}" class="wl-seg-link${s.key === activeKey ? ' is-on' : ''}"${s.key === activeKey ? ' aria-current="page"' : ''}>${esc(s.ar)}</a>`).join('')}</nav>`;
}

function audioInlineControls() {
  const fb = AUDIO_PROVENANCE.tts_fallback;
  return `<div class="wl-audio-inline wl-audio-pill-bar" id="wl-audio-bar" aria-label="مصدر النطق واستوديو التسجيل البشري">
  <span class="wa-tier-pill wa-tier--${esc(fb.tone)}" id="wl-provenance-pill" data-wl-provenance-pill data-audio-tier="${esc(fb.tier)}">${esc(TTS_FRIENDLY_AR)}</span>
  <span class="wa-wl-bar-sep" aria-hidden="true"></span>
  <span class="wa-wl-bar-count" id="wl-human-rec-count" data-wl-human-count>٠ بشري</span>
  <button type="button" class="wa-wl-studio-btn" id="wl-open-studio-btn" data-wl-open-studio="1">${svg('sound', 14)}<span>استوديو التسجيل</span></button>
 </div>`;
}

function speedToggle() {
  return `<div class="wl-speed" role="group" aria-label="سرعة النطق"><button type="button" data-wl-rate="normal" aria-pressed="true">عادي</button><button type="button" data-wl-rate="slow" aria-pressed="false">أبطأ</button></div>`;
}

function subHead({key, title, en, tabs}) {
  const chipDir = /[\u0600-\u06FF]/.test(String(en || '')) ? 'rtl' : 'ltr';
  return `<header class="wl-studio-head wl-studio-head--sub" aria-label="${esc(title)}">
 <div class="wl-studio-row">
  <div class="wl-studio-title">
   <div class="wl-studio-kicker-row">
    <a class="wl-back-link" href="${BASE}">مختبر الكلمات</a>
    <span aria-hidden="true">/</span>
    <span class="wl-chip-en" dir="${chipDir}">${esc(en)}</span>
   </div>
   <h1 class="wl-studio-h1">${esc(title)}</h1>
  </div>
  <div class="wl-studio-actions">
   ${speedToggle()}
   <div class="wl-inline-dock" id="wl-dock-slot"></div>
  </div>
 </div>
 <div class="wl-studio-bar">
  ${sectionSegNav(key)}
  ${audioInlineControls()}
 </div>
 ${tabs ? `<div class="wl-tabs" role="tablist" aria-label="أوضاع التدريب">${tabs.map(([mode, icon, label], i) => `<button type="button" role="tab" id="wl-tab-${esc(mode)}" data-wl-mode="${esc(mode)}" aria-controls="wl-panel-${esc(mode)}" aria-selected="${i === 0 ? 'true' : 'false'}"${i ? ' tabindex="-1"' : ''}>${esc(label)}</button>`).join('')}</div>` : ''}
</header>
<p class="wl-audio-note" id="wl-audio-note" role="status" hidden></p>`;
}

function panel(mode, inner, on = false) {
  return `<section class="wl-panel" id="wl-panel-${esc(mode)}" role="tabpanel" aria-labelledby="wl-tab-${esc(mode)}" data-wl-panel="${esc(mode)}"${on ? '' : ' hidden'}>${inner}</section>`;
}

function meter(id, label, total, hint) {
  return `<div class="wl-meter" data-wl-meter="${esc(id)}" data-total="${esc(total)}">
  <div class="wl-ring" style="--p:0"><span data-wl-meter-pct>٠٪</span></div>
  <div><strong>${esc(label)} <span><span data-wl-meter-n>٠</span> / ${esc(AR(total))}</span></strong><p>${esc(hint)}</p></div>
 </div>`;
}

function hlWord(word, hl) {
  const i = word.indexOf(hl);
  if (i < 0) return esc(word);
  return `${esc(word.slice(0, i))}<b>${esc(hl)}</b>${esc(word.slice(i + hl.length))}`;
}

// ---------------- Landing ----------------
export function renderLanding() {
  const st = wordlabStats();
  const first = ALPHABET_DATA[0];
  const firstEx = LETTER_EXAMPLES_EN_AR[first.upper] || {en: first.word, ar: first.meaningAr};
  const firstTip = LETTER_TIPS[first.upper] || first.phonicsNoteAr || first.strokeGuide;
  const booksMetaJson = JSON.stringify(CURRICULUM_BOOKS.map(b => ({
    id: b.id, title: b.title, stageAr: b.stageAr,
    units: b.units.map(u => ({id: u.id, title: u.title, count: u.words.length})),
  }))).replace(/</g, '\\u003c');
  const firstUnits = CURRICULUM_BOOKS[0]?.units || [];
  const letters = ALPHABET_DATA.map((l, idx) => {
    const ex = LETTER_EXAMPLES_EN_AR[l.upper] || {en: l.word, ar: l.meaningAr};
    const tip = LETTER_TIPS[l.upper] || l.phonicsNoteAr || l.strokeGuide;
    return `<button type="button" class="wisaa-letter-tile${idx === 0 ? ' is-active' : ''}" data-index="${idx}" data-item-key="letter:${esc(l.upper)}" data-speak="${esc(l.word)}" data-letter="${esc(l.upper)}" data-lower="${esc(l.lower)}" data-phonics="${esc(l.phonics)}" data-guide="${esc(l.strokeGuide)}" data-meaning="${esc(l.meaningAr)}" data-example="${esc(ex.en)}" data-example-ar="${esc(ex.ar)}" data-tip="${esc(tip)}"><strong>${esc(l.upper)}${esc(l.lower)}</strong><span>${esc(l.word)}</span><small>${esc(l.phonics)}</small></button>`;
  }).join('');
  const pairs = PHONICS_MINIMAL_PAIRS.map(p => `<div class="wl-pair-card"><strong dir="ltr">${esc(p.focus)}</strong><div class="wl-pair-row"><button type="button" class="wl-say-chip" data-item-key="phonics:${esc(p.id)}" data-speak="${esc(p.pair[0])}"><span dir="ltr">${esc(p.pair[0])}</span> <small>${esc(p.meaningsAr[0])}</small></button><span aria-hidden="true">↔</span><button type="button" class="wl-say-chip" data-item-key="phonics:${esc(p.id)}" data-speak="${esc(p.pair[1])}"><span dir="ltr">${esc(p.pair[1])}</span> <small>${esc(p.meaningsAr[1])}</small></button></div><p>${esc(p.tipAr)}</p></div>`).join('');
  const books = CURRICULUM_BOOKS.map(b => `<div class="wl-book-mini" data-wl-book-card="${esc(b.id)}"><div class="wl-book-mini-h"><strong dir="ltr">${esc(b.title)}</strong><span class="wl-tag">${esc(b.stageAr)} · ${esc(AR(b.units.length))} وحدات</span></div><div class="wl-book-units">${b.units.map(u => `<div class="wl-unit-row" data-wl-unit-row="${esc(u.id)}"><div class="wl-unit-row-h"><span dir="ltr">${esc(u.title)}</span><a class="wl-tag" href="${BASE}/rounds?book=${esc(b.id)}&amp;unit=${esc(u.id)}">جولة الوحدة (${esc(AR(u.words.length))}) ←</a></div><ul>${u.words.map(w => `<li><button type="button" class="wl-say-chip" dir="ltr" data-item-key="word:${esc(b.id)}:${esc(u.id)}:${esc(w.en.toLowerCase())}" data-book-id="${esc(b.id)}" data-unit-id="${esc(u.id)}" data-speak="${esc(w.en)}">${esc(w.en)}</button> <span>${esc(w.ar)}</span></li>`).join('')}</ul></div>`).join('')}</div></div>`).join('');
  const sectionCards = [
    {...WORDLAB_SECTIONS[0], idx: '٠١', desc: 'اسم كل حرف وصوته وتتبّع الكتابة والمطابقة.', count: `${AR(st.letters)} حرفًا`, prog: 'letters', total: st.letters},
    {...WORDLAB_SECTIONS[1], idx: '٠٢', desc: 'الأصوات الـ٤٤ واختبار تمييز الأصوات المتقاربة.', count: `${AR(st.phonemes)} صوتًا`, prog: 'sounds', total: st.phonemes},
    {...WORDLAB_SECTIONS[2], idx: '٠٣', desc: `${AR_FMT(st.words)} كلمة في ${AR(st.levels)} مستوى و${AR(st.topics)} موضوعًا.`, count: `${AR_FMT(st.words)} كلمة`, prog: 'words', total: st.words},
    {...WORDLAB_SECTIONS[3], idx: '٠٤', desc: 'جولات المعنى والاستماع والتهجئة مع حفظ النتيجة.', count: '٣ أنماط', prog: 'rounds', total: 10},
  ].map(s => `<a class="wl-mod-cell" href="${esc(s.href)}">
   <span class="wl-mod-top"><span class="wl-mod-idx">${s.idx}</span><span class="wl-mod-count">${esc(s.count)}</span></span>
   <strong>${esc(s.ar)} <small dir="ltr">${esc(s.en)}</small></strong>
   <span class="wl-mod-desc">${esc(s.desc)}</span>
   <span class="wl-mod-foot"><span class="wl-sec-prog" data-wl-sec-prog="${esc(s.prog)}" data-total="${esc(s.total)}"><i style="width:0%"></i></span><span class="wl-sec-n" data-wl-sec-n="${esc(s.prog)}">٠ / ${esc(AR(s.total))}</span></span>
  </a>`).join('');

  const unitTotal = CURRICULUM_BOOKS.reduce((a, b) => a + b.units.length, 0);

  return layout('lab', 'مختبر الكلمات', `
<header class="wl-studio-head wl-studio-head--compact" aria-labelledby="wl-hero-title">
 <div class="wl-studio-row">
  <div class="wl-studio-title">
   <h1 class="wl-studio-h1" id="wl-hero-title">مختبر الكلمات والنطق الإنجليزي</h1>
   <p class="wl-studio-stats"><span><b>${esc(AR(st.letters))}</b> حرفًا</span> · <span><b>${esc(AR(st.phonemes))}</b> صوتًا</span> · <span><b>${esc(AR_FMT(st.words))}</b> كلمة</span> · <span><b>${esc(AR(unitTotal))}</b> وحدة</span></p>
  </div>
  <div class="wl-studio-actions">
   <div class="wl-inline-dock" id="wl-dock-slot"></div>
   <a class="wisaa-btn-primary wl-start-btn" href="${BASE}/words">ابدأ بالكلمات ←</a>
  </div>
 </div>
 <div class="wl-studio-bar">
  ${sectionSegNav('landing')}
  ${audioInlineControls()}
 </div>
</header>
<p class="wl-audio-note" id="wl-audio-note" role="status" hidden></p>

<section class="wl-deck-stage" aria-label="بطاقة النطق المباشرة ومؤشر الحروف">
 <div class="wl-fc wl-fc--editorial" id="lab-hero-card">
  <div class="wl-fc-top-meta">
   <span class="wl-fc-label">بطاقة النطق التفاعلية</span>
   <button type="button" id="lab-fc-flip" class="wl-flip-toggle" aria-pressed="false" aria-controls="lab-fc-flip-card"><span class="wl-flip-ico" aria-hidden="true">↻</span><span data-wl-flip-label>اقلب البطاقة للمثال والنطق</span></button>
   <span class="wl-fc-counter" id="lab-fc-counter">${esc(AR(1))} / ${esc(AR(ALPHABET_DATA.length))}</span>
  </div>
  <div class="wl-flip-scene">
   <div class="wl-flip-card" id="lab-fc-flip-card" data-flipped="false">
    <div class="wl-flip-face wl-flip-face--front" id="lab-fc-face-front">
     <div class="wl-fc-visual">
      <span class="wl-fc-art" id="lab-fc-art" aria-hidden="true">${HERO_APPLE_SVG}</span>
      <div class="wl-fc-letters">
       <span class="wl-fc-glyph" id="lab-fc-glyph" dir="ltr">${esc(first.upper)}${esc(first.lower)}</span>
       <span class="wl-fc-ipa" id="lab-fc-ipa" dir="ltr">${esc(first.phonics)}</span>
      </div>
     </div>
     <div class="wl-fc-body">
      <div class="wl-fc-text"><span class="wl-fc-word" id="lab-fc-word" dir="ltr">${esc(first.word)}</span><span class="wl-fc-ar" id="lab-fc-ar">${esc(first.meaningAr)}</span></div>
      <button type="button" id="lab-fc-speak" class="wl-speak-btn" aria-label="استمع إلى الكلمة">${svg('sound', 20)}<span class="wl-eq" id="lab-fc-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span></button>
     </div>
    </div>
    <div class="wl-flip-face wl-flip-face--back" id="lab-fc-face-back" aria-hidden="true">
     <div class="wl-fc-back-head">
      <div class="wl-fc-back-word-wrap"><strong class="wl-fc-back-word" id="lab-fc-back-word" dir="ltr">${esc(first.word)}</strong><span class="wl-fc-back-ar" id="lab-fc-back-ar">${esc(first.meaningAr)}</span></div>
      <button type="button" id="lab-fc-back-speak" class="wl-speak-btn wl-speak-btn--sm" aria-label="استمع إلى المثال">${svg('sound', 18)}<span class="wl-eq" id="lab-fc-back-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span></button>
     </div>
     <div class="wl-fc-example-box">
      <span class="wl-fc-back-kicker">مثال في جملة</span>
      <p class="wl-fc-example-en" id="lab-fc-back-example" dir="ltr">${esc(firstEx.en)}</p>
      <p class="wl-fc-example-ar" id="lab-fc-back-example-ar">${esc(firstEx.ar)}</p>
     </div>
     <div class="wl-fc-tip-box">
      <span class="wl-fc-back-kicker">نصيحة النطق</span>
      <p class="wl-fc-tip-text" id="lab-fc-back-tip">${esc(firstTip)}</p>
     </div>
     <p class="wl-fc-back-guide" id="lab-fc-back-guide">${esc(first.strokeGuide)}</p>
    </div>
   </div>
  </div>
  <div class="wl-fc-nav" dir="ltr">
   <button type="button" id="lab-fc-prev" class="wl-fc-step" aria-label="الحرف السابق">‹</button>
   <div class="wl-fc-dots" role="group" aria-label="اختر حرفًا للانتقال المباشر">${ALPHABET_DATA.map((l, i) => `<button type="button" class="wl-dot${i === 0 ? ' is-on' : ''}" data-fc-dot="${i}" aria-label="الحرف ${esc(l.upper)} — ${esc(l.word)}" aria-current="${i === 0 ? 'true' : 'false'}" title="${esc(l.upper)} · ${esc(l.word)}"><span class="wl-dot-ch">${esc(l.upper)}</span></button>`).join('')}</div>
   <button type="button" id="lab-fc-next" class="wl-fc-step" aria-label="الحرف التالي">›</button>
  </div>
 </div>

 <div class="wl-alpha-pane" id="lab-letters-section" aria-labelledby="wl-letters-h">
  <div class="wl-pane-head">
   <div><h2 id="wl-letters-h">لوحة الحروف المباشرة (A–Z)</h2><p>اضغط أي حرف للاستماع الفوري وتحديث بطاقة النطق.</p></div>
   <a class="wl-pane-link" href="${BASE}/alphabet">تتبّع الكتابة ←</a>
  </div>
  <div class="wisaa-letters-grid wl-legacy-grid" dir="ltr">${letters}</div>
  <div class="wl-trace-row">
   <div class="wl-trace-info">
    <strong id="lab-selected-letter">اختر حرفًا للاستماع إلى نطقه ومثاله</strong>
    <p id="lab-stroke-guide" class="wl-muted"></p>
    <p id="lab-audio-status" class="wl-muted" aria-live="polite"></p>
   </div>
  </div>
 </div>
</section>

<section class="wl-block" id="wl-sections" aria-label="أقسام مختبر الكلمات الأربعة">
 <div class="wl-mod-grid">${sectionCards}</div>
</section>

<section class="wl-block wl-progress-card" aria-labelledby="wl-prog-h">
 <div class="wl-prog-main">
  <div class="wl-ring wl-ring--lg" data-wl-level-ring style="--p:0"><span data-wl-level-n>١</span></div>
  <div>
   <h2 id="wl-prog-h">ملخص التقدّم والإنجاز</h2>
   <p><span data-wl-level-name>المستوى ١</span> · <span data-wl-xp>٠</span> نقطة · <span data-wl-badges-n>٠</span> من ${esc(AR(BADGES.length))} وسامًا</p>
   <p class="wl-muted" data-wl-streak-text>ابدأ اليوم سلسلة أيام التدريب.</p>
  </div>
  <div class="wl-round-actions">
   <button type="button" class="wl-btn wl-btn--ghost" data-wl-open-ach>إنجازاتي</button>
   <button type="button" id="lab-refresh-progress-btn" class="wl-btn wl-btn--ghost">تحديث التقدّم</button>
  </div>
 </div>
 <div id="lab-progress-bar" class="wl-legacy-box" aria-live="polite"></div>
</section>

<section class="wl-block wl-card" id="lab-round-section" aria-labelledby="wl-round-h">
 <div class="wl-block-h"><h2 id="wl-round-h">جولة مفردات المنهج المحفوظة</h2><p>اختر الكتاب والوحدة من بين الـ${esc(AR(unitTotal))} وحدة منهجية للتدريب الفوري وحفظ نتيجتك؛ وللجولات الكاملة افتح <a href="${BASE}/rounds">صفحة الجولات</a>.</p></div>
 <div class="wl-round-form">
  <label>الكتاب<select id="lab-book-select" class="wisaa-input">${CURRICULUM_BOOKS.map(b => `<option value="${esc(b.id)}">${esc(b.title)} (${esc(b.stageAr)})</option>`).join('')}</select></label>
  <label>الوحدة<select id="lab-unit-select" class="wisaa-input" data-books-meta="${esc(booksMetaJson)}">${firstUnits.map(u => `<option value="${esc(u.id)}">${esc(u.title)} (${esc(AR(u.words.length))} ${u.words.length >= 3 && u.words.length <= 10 ? 'كلمات' : 'كلمة'})</option>`).join('')}</select></label>
  <div class="wl-round-actions">
   <button type="button" id="lab-start-round-btn" class="wl-btn wl-btn--main">ابدأ جولة مفردات تفاعلية</button>
  </div>
 </div>
 <div id="lab-round-panel" class="wl-legacy-box" aria-live="polite"></div>
</section>

<div class="wl-two">
 <section class="wl-block wl-card" aria-labelledby="wl-pairs-h"><div class="wl-block-h"><h2 id="wl-pairs-h">الأصوات المتقاربة</h2><p>المزيد من التدريبات الصوتية في <a href="${BASE}/sounds">قسم الأصوات</a>.</p></div><div class="wl-stack">${pairs}</div></section>
 <section class="wl-block wl-card" aria-labelledby="wl-books-h"><div class="wl-block-h"><h2 id="wl-books-h">مفردات وحدات المناهج (${esc(AR(unitTotal))} وحدة)</h2><p>جميع وحدات كتب اللغة الإنجليزية الأربعة — اضغط أي كلمة للاستماع إلى نطقها أو ابدأ جولة الوحدة مباشرة.</p></div><div class="wl-stack">${books}</div></section>
</div>`, 'landing', BASE);
}

// ---------------- Alphabet ----------------
export function renderAlphabet() {
  const cards = LETTERS.map(l => `<button type="button" class="wl-lcard" style="--c:${esc(l.color)}" data-wl-letter="${esc(l.upper)}" data-wl-art-word="${esc(l.examples[0]?.en || l.word)}" aria-label="الحرف ${esc(l.upper)}: ${esc(l.examples[0]?.en || l.word)}">
  <span class="wl-lcard-glyph" dir="ltr"><b>${esc(l.upper)}</b>${esc(l.lower)}</span>
  <span class="wl-lcard-pic" aria-hidden="true">${esc(l.examples[0]?.emoji || '')}</span>
  <span class="wl-lcard-word" dir="ltr">${esc(l.examples[0]?.en || l.word)}</span>
  <span class="wl-lcard-done" aria-hidden="true">✓</span>
 </button>`).join('');
  const tabs = [['cards', '🔤', 'الحروف'], ['listen', '🎧', 'استمع وكرّر'], ['trace', '✍️', 'اكتب الحرف'], ['check', '👀', 'اقرأ وتحقّق'], ['find', '🎯', 'ابحث عن الحرف'], ['match', '🧩', 'مطابقة الكبير بالصغير']];
  return layout('lab-alphabet', 'الحروف الإنجليزية — مختبر الكلمات', `
${subHead({key: 'alphabet', emoji: '🔤', title: 'الحروف الإنجليزية', en: 'The Alphabet', tabs})}
${panel('cards', `<p class="wl-lead">اضغط أي حرف لتسمع اسمه وصوته وكلماته، وتدرّب عليه بنفسك.</p>
${meter('letters', 'أتقنتَ من الحروف', LETTERS.length, 'يُحتسب الحرف عند سماعه فعلًا (بطاقته أو «استمع وكرّر») أو اختياره صحيحًا في التمارين.')}
<div class="wl-letter-grid" dir="ltr">${cards}</div>`, true)}
${panel('listen', '<div class="wl-mode" data-wl-mount="listen"></div>')}
${panel('trace', '<div class="wl-mode" data-wl-mount="trace"></div>')}
${panel('check', '<div class="wl-mode" data-wl-mount="check"></div>')}
${panel('find', '<div class="wl-mode" data-wl-mount="find"></div>')}
${panel('match', '<div class="wl-mode" data-wl-mount="match"></div>')}`, 'alphabet', `${BASE}/alphabet`);
}

// ---------------- Sounds ----------------
export function renderSounds() {
  const groups = PHONEME_GROUPS.map(g => {
    const items = PHONEMES.filter(p => p.group === g.id);
    return `<section class="wl-sgroup" style="--g:${esc(g.tone)}" aria-labelledby="wl-sg-${esc(g.id)}">
  <h2 class="wl-sgroup-h" id="wl-sg-${esc(g.id)}"><span class="wl-sgroup-dot" aria-hidden="true"></span>${esc(g.ar)} <small dir="ltr">${esc(g.en)}</small> <span class="wl-tag">${esc(AR(items.length))}</span></h2>
  ${g.noteAr ? `<p class="wl-muted">${esc(g.noteAr)}</p>` : ''}
  <div class="wl-sound-grid" dir="ltr">${items.map(p => `<button type="button" class="wl-scard" data-wl-sound="${esc(p.id)}" aria-label="الصوت ${esc(p.ipa)} كما في ${esc(p.ex[0].en)}">
   ${p.arEq ? `<span class="wl-scard-ar" aria-hidden="true">${esc(p.arEq)}</span>` : ''}
   <span class="wl-scard-ipa">/${esc(p.ipa)}/</span>
   <span class="wl-scard-word">${hlWord(p.ex[0].en, p.ex[0].hl)}</span>
   <span class="wl-lcard-done" aria-hidden="true">✓</span>
  </button>`).join('')}</div>
 </section>`;
  }).join('');
  const tabs = [['cards', '🔊', 'الأصوات'], ['listen', '🎧', 'استمع وكرّر'], ['quiz', '👂', 'أي كلمة سمعت؟'], ['check', '👀', 'اقرأ وتحقّق']];
  return layout('lab-sounds', 'أصوات الإنجليزية — مختبر الكلمات', `
${subHead({key: 'sounds', emoji: '🔊', title: 'أصوات الإنجليزية', en: 'English Sounds', tabs})}
${panel('cards', `<p class="wl-lead">في الإنجليزية ٤٤ صوتًا تقريبًا، وكثير منها يُكتب بأكثر من طريقة. اضغط أي صوت لتسمعه في كلماته. الحرف العربي المقابل (إن وُجد) في زاوية البطاقة.</p>
${meter('sounds', 'أتقنتَ من الأصوات', PHONEMES.length, 'يُحتسب الصوت عند سماع كلماته فعلًا، أو قراءته صحيحًا في «اقرأ وتحقّق».')}
${groups}`, true)}
${panel('listen', '<div class="wl-mode" data-wl-mount="listen"></div>')}
${panel('quiz', `<div class="wl-mode" data-wl-mount="quiz"></div>`)}
${panel('check', '<div class="wl-mode" data-wl-mount="check"></div>')}`, 'sounds', `${BASE}/sounds`);
}

// ---------------- Words ----------------
export function renderWords() {
  const st = wordlabStats();
  const tabs = [['levels', '📚', 'المستويات'], ['search', '🔎', 'بحث'], ['listen', '🎧', 'استمع وكرّر'], ['check', '👀', 'اقرأ وتحقّق'], ['flash', '🃏', 'بطاقات']];
  const posLegend = [['n', 'اسم'], ['v', 'فعل'], ['adj', 'صفة'], ['adv', 'ظرف'], ['prep', 'حرف جر · ضمير · أداة']];
  return layout('lab-words', 'الكلمات — مختبر الكلمات', `
${subHead({key: 'words', emoji: '📚', title: 'الكلمات', en: `${AR_FMT(st.words)} كلمة`, tabs})}
${panel('levels', `<p class="wl-lead">${esc(AR_FMT(st.words))} كلمة إنجليزية شائعة مرتّبة تقريبًا من الأكثر استخدامًا، في ${esc(AR(st.levels))} مستوى (كل مستوى ${esc(AR(LEVEL_SIZE))} كلمة) و${esc(AR(st.topics))} موضوعًا، إضافة إلى مفردات المناهج. اضغط مستوى لترى كلماته وتسمعها.</p>
<div class="wl-pos-legend">${posLegend.map(([k, l]) => `<span class="wl-pos wl-pos--${esc(k)}">${esc(l)}</span>`).join('')}</div>
<div class="wl-subtabs" role="tablist" aria-label="طريقة التصفح"><button type="button" role="tab" data-wl-sub="levels" aria-selected="true"><span aria-hidden="true">📚</span> المستويات</button><button type="button" role="tab" data-wl-sub="topics" aria-selected="false" tabindex="-1"><span aria-hidden="true">🏷️</span> المواضيع</button><button type="button" role="tab" data-wl-sub="books" aria-selected="false" tabindex="-1"><span aria-hidden="true">📘</span> المناهج</button></div>
<div data-wl-mount="levels" class="wl-mode"><p class="wl-muted">جارٍ تحميل الكلمات…</p></div>`, true)}
${panel('search', '<div class="wl-mode" data-wl-mount="search"></div>')}
${panel('listen', '<div class="wl-mode" data-wl-mount="listen"></div>')}
${panel('check', '<div class="wl-mode" data-wl-mount="check"></div>')}
${panel('flash', '<div class="wl-mode" data-wl-mount="flash"></div>')}`, 'words', `${BASE}/words`);
}

// ---------------- Rounds ----------------
export function renderRounds() {
  const st = wordlabStats();
  const levels = Array.from({length: st.levels}, (_, i) => i + 1);
  const firstUnits = CURRICULUM_BOOKS[0]?.units || [];
  const booksMetaJson = JSON.stringify(CURRICULUM_BOOKS.map(b => ({
    id: b.id, title: b.title, stageAr: b.stageAr,
    units: b.units.map(u => ({id: u.id, title: u.title, count: u.words.length})),
  }))).replace(/</g, '\\u003c');
  return layout('lab-rounds', 'الجولات — مختبر الكلمات', `
${subHead({key: 'rounds', emoji: '🎮', title: 'جولات اللعب', en: 'Game Rounds', tabs: null})}
<div class="wl-stage-wrap" id="wl-stage-wrap">
 <section class="wl-card wl-round-setup" id="wl-round-setup" aria-labelledby="wl-setup-h">
  <div class="wl-block-h"><h2 id="wl-setup-h">جهّز جولتك</h2><p>اختر كتابك ووحدتك من بين الـ١٦ وحدة منهجية لتحفظ نتيجتك في المنصة، أو تدرّب على مستويات الكلمات الشائعة على هذا الجهاز.</p></div>
  <div class="wl-seg" role="radiogroup" aria-label="مصدر الكلمات">
   <button type="button" role="radio" data-wl-src="book" aria-checked="true"><span aria-hidden="true">📘</span> كتب المنهج</button>
   <button type="button" role="radio" data-wl-src="level" aria-checked="false"><span aria-hidden="true">📚</span> مستويات الكلمات</button>
  </div>
  <div class="wl-setup-row">
   <label data-wl-src-field="book">الكتاب<select id="wl-round-book" class="wisaa-input">${CURRICULUM_BOOKS.map(b => `<option value="${esc(b.id)}">${esc(b.title)} — ${esc(b.stageAr)}</option>`).join('')}</select></label>
   <label data-wl-src-field="book">الوحدة<select id="wl-round-unit" class="wisaa-input" data-books-meta="${esc(booksMetaJson)}">${firstUnits.map(u => `<option value="${esc(u.id)}">${esc(u.title)} (${esc(AR(u.words.length))} ${u.words.length >= 3 && u.words.length <= 10 ? 'كلمات' : 'كلمة'})</option>`).join('')}</select></label>
   <label data-wl-src-field="level" hidden>المستوى<select id="wl-round-level" class="wisaa-input">${levels.map(n => `<option value="${n}">المستوى ${esc(AR(n))} — الكلمات ${esc(AR((n - 1) * LEVEL_SIZE + 1))}–${esc(AR(Math.min(n * LEVEL_SIZE, st.words)))}</option>`).join('')}</select></label>
  </div>
  <div class="wl-acts" role="radiogroup" aria-label="نمط الجولة">
   <button type="button" role="radio" class="wl-act" data-wl-act="meaning" aria-checked="true"><span class="wl-act-ico" aria-hidden="true">🧠</span><strong>اختر المعنى</strong><span>تظهر الكلمة الإنجليزية فتختار معناها.</span></button>
   <button type="button" role="radio" class="wl-act" data-wl-act="listen" aria-checked="false"><span class="wl-act-ico" aria-hidden="true">🎧</span><strong>استمع واختر</strong><span>تسمع الكلمة دون أن تراها فتختار معناها.</span></button>
   <button type="button" role="radio" class="wl-act" data-wl-act="spell" aria-checked="false"><span class="wl-act-ico" aria-hidden="true">✍️</span><strong>تهجئة الكلمة</strong><span>رتّب الحروف لتكوّن الكلمة من معناها.</span></button>
  </div>
  <div class="wl-setup-foot">
   <button type="button" class="wl-toggle" id="wl-sfx-toggle" aria-pressed="true"><span aria-hidden="true">🔊</span> المؤثرات الصوتية</button>
   <button type="button" class="wl-toggle" id="wl-fs-toggle" aria-pressed="false"><span aria-hidden="true">⛶</span> ملء الشاشة</button>
   <span class="wl-spacer"></span>
   <button type="button" class="wl-btn wl-btn--main" id="wl-round-start">ابدأ الجولة <span aria-hidden="true">←</span></button>
  </div>
  <div class="wl-round-history" data-wl-mount="history"></div>
 </section>
 <section class="wl-card wl-game" id="wl-game" aria-live="polite" hidden></section>
</div>`, 'rounds', `${BASE}/rounds`);
}

export function renderWordlabPage(path) {
  if (path === BASE) return renderLanding();
  if (path === `${BASE}/alphabet`) return renderAlphabet();
  if (path === `${BASE}/sounds`) return renderSounds();
  if (path === `${BASE}/words`) return renderWords();
  if (path === `${BASE}/rounds`) return renderRounds();
  return null;
}

export {CORE_WORDS, WORD_TOPICS, MINIMAL_PAIRS};
