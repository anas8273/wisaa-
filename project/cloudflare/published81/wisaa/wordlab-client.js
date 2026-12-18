// Wisa'a Word Lab (مختبر الكلمات) client engine.
// Pure DOM construction (createElement / textContent only; zero innerHTML with data).
// Honest audio gating: listen counts and XP are recorded ONLY after verified speechSynthesis playback.
(function () {
  'use strict';

  const root = document.querySelector('.wl-root');
  if (!root) return;
  const WL_PAGE = root.dataset.wlPage || 'landing';
  const STORE_KEY = 'wisaa_wordlab_v1';
  const DAY_NAMES = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
  const BASE = '/wisaa/language-lab';

  // ---------------- DOM helpers ----------------
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'dataset' && typeof v === 'object') {
        for (const [dk, dv] of Object.entries(v)) if (dv !== undefined) el.dataset[dk] = String(dv);
      } else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of children.flat(Infinity)) {
      if (c === null || c === undefined || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  function clearAndAppend(el, ...nodes) {
    if (!el) return;
    el.replaceChildren(...nodes.flat(Infinity).filter(Boolean));
  }

  function hlNodes(word, hl) {
    const s = String(word || '');
    const t = String(hl || '');
    const idx = t ? s.toLowerCase().indexOf(t.toLowerCase()) : -1;
    if (idx < 0) return [document.createTextNode(s)];
    return [
      document.createTextNode(s.slice(0, idx)),
      h('b', {}, s.slice(idx, idx + t.length)),
      document.createTextNode(s.slice(idx + t.length)),
    ];
  }

  function shuffle(arr) {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function todayStr(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function posGroup(pos) {
    return ['n', 'v', 'adj', 'adv'].includes(pos) ? pos : 'prep';
  }

  // ---------------- Local Progress Store ----------------
  function defaultState() {
    return {
      v: 1,
      xp: 0,
      letters: [],
      sounds: [],
      words: [],
      traced: [],
      matchedRounds: 0,
      findCorrect: 0,
      pairsMastered: [],
      flashReviewed: 0,
      checkCorrect: 0,
      rounds: [],
      roundsCompleted: 0,
      roundsPerfect: 0,
      days: [],
      badges: [],
      rate: 'normal',
      badgeSfx: true,
      gameSfx: true,
      wordsView: 'grid',
    };
  }

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return defaultState();
      const d = defaultState();
      return {
        ...d,
        ...raw,
        letters: Array.isArray(raw.letters) ? [...new Set(raw.letters)] : [],
        sounds: Array.isArray(raw.sounds) ? [...new Set(raw.sounds)] : [],
        words: Array.isArray(raw.words) ? [...new Set(raw.words)] : [],
        traced: Array.isArray(raw.traced) ? [...new Set(raw.traced)] : [],
        pairsMastered: Array.isArray(raw.pairsMastered) ? [...new Set(raw.pairsMastered)] : [],
        rounds: Array.isArray(raw.rounds) ? raw.rounds.slice(-30) : [],
        days: Array.isArray(raw.days) ? [...new Set(raw.days)].sort().slice(-60) : [],
        badges: Array.isArray(raw.badges) ? [...new Set(raw.badges)] : [],
      };
    } catch {
      return defaultState();
    }
  }

  let state = loadState();
  let DATA = null;

  function saveState() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch {}
  }

  function markToday() {
    const t = todayStr();
    if (!state.days.includes(t)) {
      state.days.push(t);
      state.days.sort();
      if (state.days.length > 60) state.days = state.days.slice(-60);
    }
  }

  function calcStreak() {
    if (!state.days.length) return 0;
    const set = new Set(state.days);
    const d = new Date();
    if (!set.has(todayStr(d))) d.setDate(d.getDate() - 1);
    let n = 0;
    while (set.has(todayStr(d))) {
      n++;
      d.setDate(d.getDate() - 1);
    }
    return n;
  }

  function calcLevel() {
    const levels = DATA?.xpLevels || [0, 40, 100, 180, 300, 450, 650, 900, 1200, 1600, 2100, 2700, 3400, 4200, 5200];
    const names = DATA?.xpLevelNames || ['مبتدئ'];
    let idx = 0;
    for (let i = 0; i < levels.length; i++) {
      if (state.xp >= levels[i]) idx = i;
    }
    const cur = levels[idx] || 0;
    const next = levels[idx + 1] || null;
    const pct = next ? Math.min(100, Math.round(((state.xp - cur) / (next - cur)) * 100)) : 100;
    return {level: idx + 1, name: names[idx] || `المستوى ${AR_D(idx + 1)}`, cur, next, pct};
  }

  function hasCompletedLevel() {
    if (!DATA?.words?.length) return false;
    const set = new Set(state.words);
    const sz = DATA.levelSize || 50;
    const count = Math.ceil(DATA.words.length / sz);
    for (let i = 0; i < count; i++) {
      const slice = DATA.words.slice(i * sz, (i + 1) * sz);
      if (slice.length && slice.every(w => set.has(w.id))) return true;
    }
    return false;
  }

  function hasCompletedTopic() {
    if (!DATA?.words?.length || !DATA?.topics?.length) return false;
    const set = new Set(state.words);
    for (const t of DATA.topics) {
      const list = DATA.words.filter(w => w.topic === t.id);
      if (list.length && list.every(w => set.has(w.id))) return true;
    }
    return false;
  }

  function evaluateBadges() {
    const streak = calcStreak();
    const rules = {
      'first-listen': state.letters.length + state.sounds.length + state.words.length >= 1,
      'letters-5': state.letters.length >= 5,
      'letters-26': state.letters.length >= 26,
      'trace-1': state.traced.length >= 1,
      'match-1': state.matchedRounds >= 1,
      'find-5': state.findCorrect >= 5,
      'sounds-10': state.sounds.length >= 10,
      'sounds-44': state.sounds.length >= 44,
      'pairs-10': state.pairsMastered.length >= 10,
      'words-25': state.words.length >= 25,
      'words-100': state.words.length >= 100,
      'words-300': state.words.length >= 300,
      'level-1': hasCompletedLevel(),
      'topic-1': hasCompletedTopic(),
      'flash-20': state.flashReviewed >= 20,
      'check-10': state.checkCorrect >= 10,
      'round-1': state.roundsCompleted >= 1,
      'round-perfect': state.roundsPerfect >= 1,
      'rounds-10': state.roundsCompleted >= 10,
      'streak-7': streak >= 7,
    };
    const unlocked = [];
    for (const [id, ok] of Object.entries(rules)) {
      if (ok && !state.badges.includes(id)) {
        state.badges.push(id);
        unlocked.push(id);
      }
    }
    if (unlocked.length) {
      const first = (DATA?.badges || []).find(b => b.id === unlocked[0]);
      showToast(`${first?.icon || '🏅'} وسام جديد: ${first?.ar || unlocked[0]}!`);
      if (state.badgeSfx) playSfx('badge');
    }
  }

  function commitProgress(xpDelta = 0) {
    if (xpDelta > 0) state.xp += xpDelta;
    markToday();
    evaluateBadges();
    saveState();
    syncProgressUI();
  }

  function recordLetter(upper, xp = 5) {
    const key = String(upper || '').toUpperCase();
    if (!key) return;
    const isNew = !state.letters.includes(key);
    if (isNew) state.letters.push(key);
    commitProgress(isNew ? xp : 1);
  }

  function recordSound(id, xp = 5) {
    if (!id) return;
    const isNew = !state.sounds.includes(id);
    if (isNew) state.sounds.push(id);
    commitProgress(isNew ? xp : 1);
  }

  function recordWord(id, xp = 3) {
    if (id === undefined || id === null) return;
    const isNew = !state.words.includes(id);
    if (isNew) state.words.push(id);
    commitProgress(isNew ? xp : 1);
  }

  // ---------------- WebAudio SFX ----------------
  let audioCtx = null;
  function playSfx(kind) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;
      const playTone = (freq, start, dur, type = 'sine', gainVal = 0.08) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + start);
        gain.gain.setValueAtTime(gainVal, now + start);
        gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + start);
        osc.stop(now + start + dur);
      };
      if (kind === 'correct') {
        playTone(523.25, 0, 0.11, 'triangle', 0.09);
        playTone(659.25, 0.09, 0.16, 'triangle', 0.09);
      } else if (kind === 'wrong') {
        playTone(230, 0, 0.14, 'sawtooth', 0.05);
        playTone(185, 0.11, 0.18, 'sawtooth', 0.045);
      } else if (kind === 'win') {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => playTone(f, i * 0.09, 0.22, 'triangle', 0.09));
      } else if (kind === 'badge') {
        [659.25, 880, 1174.66].forEach((f, i) => playTone(f, i * 0.08, 0.24, 'sine', 0.08));
      }
    } catch {}
  }

  // ---------------- Real Audio Engine, IndexedDB Store & 3-Tier Provenance ----------------
  const AUDIO_DB_NAME = 'wisaa_audio_studio_v1';
  const AUDIO_STORE_NAME = 'recordings';
  const SPEAKER_KEY = 'wisaa_audio_speaker_v1';
  const AR_D = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  const AUDIO_PROVENANCE = {
    recorded_human: {tier: 'recorded_human', labelAr: 'تسجيل بشري معتمد', tone: 'emerald'},
    studio_audio: {tier: 'studio_audio', labelAr: 'تسجيل استوديو حقيقي (MP3)', tone: 'sky'},
    tts_fallback: {tier: 'tts_fallback', labelAr: 'نطق تلقائي (غير بشري)', tone: 'amber'},
  };

  // Curated pure-DOM inline SVG word & topic illustrations (0 innerHTML, 30 iconic vectors + topic badges)
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ART_PAL = '#fee2e2 #ef4444 #16a34a #78350f #eff6ff #059669 #fff #d97706 #fef3c7 #f59e0b #eff6ff #1d4ed8 #dcfce7 #b91c1c #10b981 #1d4ed8 #d97706 #0a1628 #b91c1c #d97706 #10b981 #1d4ed8 #34d399 #64748b #fef3c7 #fee2e2 #d1fae5 #f1f5f9'.split(' ');
  const ART_DATA = {
    apple: '0|pM32 19c-1-5 1-10 4-11,-,3,3;pM34 15c5-5 12-4 13 1-5 4-10 3-13-1z,2;pM32 22c-7-4-17 0-17 12 0 11 7 20 13 20 2 0 3-1 4-1s2 1 4 1c6 0 13-9 13-20 0-12-10-16-17-12z,1;e23,31,3,6,0,-18',
    book: '4|r13,16,38,34,5,5;r17,19,14,26,2,6;r33,19,14,26,2,6;r38,16,6,11,1,7',
    sun: '8|c32,32,19,-,7,4,5 7;c32,32,12,7;c32,32,8,9',
    water: '10|pM32 12C24 24 18 32 18 39a14 14 0 0 0 28 0c0-7-6-15-14-27z,11;c26,33,3,10',
    tree: '12|r28,38,8,15,2,3;c32,24,13,2;c22,31,10,5;c42,31,10,2',
    house: '8|r15,30,34,21,2,6,5,2;g11,31 32,13 53,31,13;r27,37,10,14,2,5;r19,34,6,6,1,14',
    pen: '27|pM44 14l6 6-24 24-9 3 3-9z,15;pM41 17l6 6-4 4-6-6z,14;pM17 47l3-9 6 6z,9',
    star: '8|g32,12 38,24 51,26 41,35 44,48 32,42 20,48 23,35 13,26 26,24,7;c32,32,6,9',
    cat: '24|g17,27 19,14 29,21,16;g47,27 45,14 35,21,16;c32,34,15,16;c26,32,2.2,17;c38,32,2.2,17;g29,37 35,37 32,40,19',
    bird: '10|e33,36,14,10,14;c43,27,7,11;g49,26 55,28 49,31,7;g19,35 11,30 14,40,11;c45,25,1.6,6',
    school: '10|r14,29,36,22,2,8,3,2;g11,29 32,14 53,29,13;c32,23,4,6;r27,38,10,13,1,5',
    clock: '10|c32,32,19,5;c32,32,15,6;l32,32,32,21,17,3;l32,32,40,35,11,2.5',
    heart: '0|pM32 50C20 41 13 33 13 24a10 10 0 0 1 19-4.5A10 10 0 0 1 51 24c0 9-7 17-19 26z,18;e22,24,3,5,0,-24',
    flower: '25|l32,36,32,54,2,3.5;c32,19,6.5,18;c32,35,6.5,18;c23,27,6.5,19;c41,27,6.5,19;c32,27,6,9',
    car: '26|r10,34,44,12,4,5;g16,34 21,23 43,23 48,34,20;g21,33 24,26 40,26 43,33,10;c20,46,5.5,17;c44,46,5.5,17',
    moon: '17|pM39 16a17 17 0 1 0 9 29 13.5 13.5 0 1 1-9-29z,9;c45,22,2.2,8',
    fish: '10|g19,32 10,23 10,41,16;e34,32,16,10,16;c43,29,2.2,17;c52,22,2,14',
    ball: '12|c32,32,18,6,17,2.4;g32,23 39,28 36,36 28,36 25,28,17',
    cup: '24|pM44 28h4a5 5 0 0 1 0 10h-4,-,5,3.5;r17,25,27,22,5,20;r17,25,27,5,2,5',
    bag: '27|pM25 20a7 7 0 0 1 14 0,-,21,3.5;r17,20,30,30,8,21;r21,32,22,13,4,22',
    desk: '8|r12,24,40,6,2,3;r16,30,32,10,1,7;l17,30,17,50,3,3.5;l47,30,47,50,3,3.5',
    egg: '8|pM32 13c-9 0-15 13-15 24a15 15 0 0 0 30 0c0-11-6-24-15-24z,6,7,2',
    key: '8|c23,32,9.5,-,7,4;l32,32,51,32,7,4;l43,32,43,39,7,3.5;l49,32,49,38,7,3.5',
    lamp: '8|g19,32 25,15 39,15 45,32,7;l32,32,32,47,5,4;r21,46,22,5,2,5',
    orange: '24|c32,35,15.5,16;pM32 19c4-5 11-4 12 1-5 3-9 2-12-1z,2',
    queen: '8|g14,44 16,22 25,31 32,17 39,31 48,22 50,44,7;r14,43,36,5,2,3;c32,36,3,18',
    umbrella: '25|pM13 33a19 19 0 0 1 38 0z,19;pM32 33v14a4 4 0 0 1-8 0,-,5,3.2',
    science: '26|pM26 15h12v9l9 20a4 4 0 0 1-4 5H21a4 4 0 0 1-4-5l9-20z,6,5,2.4;pM20 42h24l3 5H17z,20',
    tech: '27|r15,18,34,24,3,17;r18,21,28,18,1,14;r11,43,42,5,2,23',
    saudi: '12|l32,27,32,51,3,4.5;pM32 27c-9-7-17-4-19 2 7-1 13 0 19-2z,2;pM32 27c9-7 17-4 19 2-7-1-13 0-19-2z,2;pM32 26c-6-10-13-11-16-6 6 1 11 3 16 6z,20;pM32 26c6-10 13-11 16-6-6 1-11 3-16 6z,20',
  };
  const ART_MAP = Object.create(null);
  'watch:clock time:clock numbers:clock home:house gate:house places:house notebook:book academic:book grammar:book pencil:pen ink:pen ruler:pen van:car bus:car travel:car food:apple fruit:apple jar:cup juice:cup dog:cat goat:cat lion:cat rabbit:cat zebra:cat animals:cat octopus:fish insect:flower nature:tree yellow:sun colors:sun day:sun light:lamp hat:umbrella clothes:umbrella x-ray:science box:desk work:bag body:heart people:heart family:heart sports:ball feelings:star actions:star teacher:school'.split(' ').forEach(p => {
    const [k, v] = p.split(':');
    if (k && v) ART_MAP[k] = v;
  });

  function svgNode(tag, attrs, ...kids) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) el.setAttribute(k, String(v));
    for (const k of kids) if (k) el.append(k);
    return el;
  }

  function createWordIllustration(word, topic = '', size = 64) {
    const w = String(word || '').trim().toLowerCase().replace(/[^a-z-]/g, '');
    const key = ART_DATA[w] ? w : ART_MAP[w] || (w.endsWith('s') && (ART_DATA[w.slice(0, -1)] ? w.slice(0, -1) : ART_MAP[w.slice(0, -1)])) || (topic && (ART_DATA[topic] ? topic : ART_MAP[topic])) || 'book';
    const [bgI, cmds] = (ART_DATA[key] || ART_DATA.book).split('|');
    const col = c => (c === '-' || c === undefined ? 'none' : ART_PAL[Number(c)] || c);
    const nodes = [svgNode('circle', {cx: 32, cy: 32, r: 30, fill: col(bgI)})];
    for (const raw of cmds.split(';')) {
      const t = raw[0];
      if (t === 'g') {
        const li = raw.lastIndexOf(',');
        nodes.push(svgNode('polygon', {points: raw.slice(1, li), fill: col(raw.slice(li + 1))}));
      } else {
        const a = raw.slice(1).split(',');
        if (t === 'c') nodes.push(svgNode('circle', {cx: a[0], cy: a[1], r: a[2], fill: col(a[3]), stroke: a[4] ? col(a[4]) : undefined, 'stroke-width': a[5], 'stroke-dasharray': a[6]}));
        else if (t === 'r') nodes.push(svgNode('rect', {x: a[0], y: a[1], width: a[2], height: a[3], rx: a[4], fill: col(a[5]), stroke: a[6] ? col(a[6]) : undefined, 'stroke-width': a[7]}));
        else if (t === 'e') nodes.push(svgNode('ellipse', {cx: a[0], cy: a[1], rx: a[2], ry: a[3], fill: col(a[4]), transform: a[5] ? `rotate(${a[5]} ${a[0]} ${a[1]})` : undefined}));
        else if (t === 'l') nodes.push(svgNode('line', {x1: a[0], y1: a[1], x2: a[2], y2: a[3], stroke: col(a[4]), 'stroke-width': a[5], 'stroke-linecap': 'round'}));
        else if (t === 'p') nodes.push(svgNode('path', {d: a[0], fill: col(a[1]), stroke: a[2] ? col(a[2]) : undefined, 'stroke-width': a[3], 'stroke-linecap': a[2] ? 'round' : undefined, 'stroke-linejoin': a[2] ? 'round' : undefined}));
      }
    }
    return svgNode('svg', {viewBox: '0 0 64 64', width: size, height: size, class: 'wl-art-svg', focusable: 'false', 'aria-hidden': 'true'}, ...nodes);
  }
  const STEP_FALLBACK_TARGETS = [
    {
      clipId: 'step-listen-1', category: 'step',
      title: 'Audio Clip 1 — Campus Library Notice',
      titleAr: 'المقطع الصوتي ١ — إعلان المكتبة الجامعية',
      text: 'Attention, students. The main science library closes early today at 4:30 PM for air-conditioning repairs on the second floor. Study rooms reopen tomorrow at 8:00 AM. Books due today may be placed in the east-entrance drop box with no late fee.',
      hintAr: 'STEP — إعلان جامعي قصير (~١٥ ثانية)',
    },
    {
      clipId: 'step-listen-2', category: 'step',
      title: 'Audio Clip 2 — Academic Writing Workshop Update',
      titleAr: 'المقطع الصوتي ٢ — تحديث ورشة الكتابة الأكاديمية',
      text: "Good morning. Due to high registration, Thursday's academic writing workshop has moved from Room 104 to the third-floor auditorium. Please bring a printed one-page draft of your introduction. Attendance is free, but seating is limited to sixty students.",
      hintAr: 'STEP — إشعار أكاديمي (~١٥ ثانية)',
    },
    {
      clipId: 'step-listen-3', category: 'step',
      title: 'Audio Clip 3 — Mini-Lecture: Desert Fog Harvesting',
      titleAr: 'المقطع الصوتي ٣ — محاضرة مصغّرة: حصاد الضباب الصحراوي',
      text: 'In arid coastal regions, engineers gather fresh water using vertical mesh nets called fog collectors. When cool ocean mist drifts inland at dawn, tiny droplets cling to the nylon fibers and trickle down into storage tanks. Because the system relies on gravity and wind, it requires almost no electricity.',
      hintAr: 'STEP — محاضرة علمية قصيرة (~١٧ ثانية)',
    },
  ];

  let audioManifest = null;
  const localRecMeta = new Map(); // clipId -> {clipId, label, category, mimeType, sizeBytes, durationSec, speakerName, speakerRole, recordedAt, tier}
  let activeAudioEl = null;
  let activeAudioBlobUrl = null;
  let onModalCloseHook = null;

  function clipSlug(text) {
    return String(text || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
  }
  function wordClipId(word) { const s = clipSlug(word); return s ? `wl-word-${s}` : ''; }
  function letterClipId(upper) { const s = clipSlug(upper); return s ? `wl-letter-${s}` : ''; }
  function soundClipId(id) { const s = clipSlug(id); return s ? `wl-sound-${s}` : ''; }

  function candidateClipIds(text, explicitClipId) {
    const out = [];
    if (explicitClipId) out.push(String(explicitClipId).trim());
    const t = String(text || '').trim();
    if (/^[A-Za-z]$/.test(t)) out.push(letterClipId(t));
    if (t && !/\s/.test(t)) {
      const wid = wordClipId(t);
      if (wid && !out.includes(wid)) out.push(wid);
    }
    return out;
  }

  function openAudioDb() {
    return new Promise(resolve => {
      if (typeof indexedDB === 'undefined') return resolve(null);
      try {
        const req = indexedDB.open(AUDIO_DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(AUDIO_STORE_NAME)) {
            db.createObjectStore(AUDIO_STORE_NAME, {keyPath: 'clipId'});
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function refreshLocalRecordings() {
    const db = await openAudioDb();
    if (!db) { syncAudioBarUI(); return; }
    await new Promise(resolve => {
      try {
        const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
        const req = tx.objectStore(AUDIO_STORE_NAME).getAll();
        req.onsuccess = () => {
          localRecMeta.clear();
          for (const r of req.result || []) {
            if (r && r.clipId && r.blob) {
              localRecMeta.set(r.clipId, {
                clipId: r.clipId,
                label: r.label || r.clipId,
                category: r.category || 'curriculum',
                mimeType: r.mimeType || r.blob.type || 'audio/webm',
                sizeBytes: Number(r.sizeBytes || r.blob.size || 0),
                durationSec: Number(r.durationSec || 0),
                speakerName: r.speakerName || '',
                speakerRole: r.speakerRole || '',
                recordedAt: r.recordedAt || new Date().toISOString(),
                tier: 'recorded_human',
              });
            }
          }
          resolve();
        };
        req.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    try { db.close(); } catch {}
    syncAudioBarUI();
  }

  async function getLocalRecording(clipId) {
    const db = await openAudioDb();
    if (!db) return null;
    const rec = await new Promise(resolve => {
      try {
        const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
        const req = tx.objectStore(AUDIO_STORE_NAME).get(clipId);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    try { db.close(); } catch {}
    return rec && rec.blob ? rec : null;
  }

  async function getAllLocalRecordingsWithBlobs() {
    const db = await openAudioDb();
    if (!db) return [];
    const list = await new Promise(resolve => {
      try {
        const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
        const req = tx.objectStore(AUDIO_STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result || []).filter(r => r && r.clipId && r.blob));
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
    try { db.close(); } catch {}
    return list;
  }

  async function saveLocalRecording(record) {
    const db = await openAudioDb();
    if (!db) return false;
    const ok = await new Promise(resolve => {
      try {
        const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
        tx.objectStore(AUDIO_STORE_NAME).put(record);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
    try { db.close(); } catch {}
    if (ok) await refreshLocalRecordings();
    return ok;
  }

  async function deleteLocalRecording(clipId) {
    const db = await openAudioDb();
    if (!db) return false;
    const ok = await new Promise(resolve => {
      try {
        const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
        tx.objectStore(AUDIO_STORE_NAME).delete(clipId);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
    try { db.close(); } catch {}
    if (ok) await refreshLocalRecordings();
    return ok;
  }

  function resolveHostedClip(clipId) {
    const c = audioManifest?.clips?.[clipId];
    if (!c || !c.audioUrl) return null;
    const u = String(c.audioUrl).trim();
    if (!u || u.includes('..')) return null;
    if (!/^\/(?!\/)[a-zA-Z0-9/_.-]+\.(?:mp3|webm|wav|ogg|m4a)$/i.test(u)) {
      try {
        const parsed = new URL(u, location.origin);
        if (parsed.origin !== location.origin || !/\.(?:mp3|webm|wav|ogg|m4a)$/i.test(parsed.pathname)) return null;
      } catch {
        return null;
      }
    }
    return {
      audioUrl: u,
      tier: c.tier === 'recorded_human' ? 'recorded_human' : 'studio_audio',
      recordedBy: c.recordedBy || '',
    };
  }

  function hasRecordedAudio(text, explicitClipId) {
    for (const cid of candidateClipIds(text, explicitClipId)) {
      if (localRecMeta.has(cid) || resolveHostedClip(cid)) return true;
    }
    return false;
  }

  function updateProvenancePill(tier, note) {
    const prov = AUDIO_PROVENANCE[tier] || AUDIO_PROVENANCE.tts_fallback;
    root.querySelectorAll('[data-wl-provenance-pill]').forEach(pill => {
      pill.textContent = note ? `${prov.labelAr} · ${note}` : prov.labelAr;
      pill.dataset.audioTier = prov.tier;
      pill.className = `wa-tier-pill wa-tier--${prov.tone}`;
    });
  }

  function syncAudioBarUI() {
    const n = localRecMeta.size;
    root.querySelectorAll('[data-wl-human-count]').forEach(el => {
      el.textContent = n === 0
        ? '٠ بشري'
        : n === 1
          ? '١ بشري'
          : `${AR_D(n)} بشري`;
    });
    if (n > 0) {
      const pill = root.querySelector('[data-wl-provenance-pill]');
      if (pill && pill.dataset.audioTier === 'tts_fallback' && !pill.dataset.wlPlayedOnce) {
        updateProvenancePill('recorded_human', `${AR_D(n)} محلي`);
      }
    }
  }

  let activeEqNodes = [];
  let eqFallbackTimer = null;
  function setEqPlaying(on, nodes = null) {
    clearTimeout(eqFallbackTimer);
    if (!on) {
      activeEqNodes.forEach(el => el?.classList?.remove('is-playing'));
      activeEqNodes = [];
      return;
    }
    if (nodes) {
      activeEqNodes.forEach(el => el?.classList?.remove('is-playing'));
      activeEqNodes = nodes.filter(Boolean);
    }
    activeEqNodes.forEach(el => el?.classList?.add('is-playing'));
    eqFallbackTimer = setTimeout(() => setEqPlaying(false), 4200);
  }

  function stopRecordedAudio() {
    if (activeAudioEl) {
      try { activeAudioEl.pause(); activeAudioEl.src = ''; } catch {}
      activeAudioEl = null;
    }
    if (activeAudioBlobUrl) {
      try { URL.revokeObjectURL(activeAudioBlobUrl); } catch {}
      activeAudioBlobUrl = null;
    }
    setEqPlaying(false);
  }

  let voicesReady = false;
  let enVoices = [];
  function refreshVoices() {
    if (!('speechSynthesis' in window)) return;
    const all = window.speechSynthesis.getVoices() || [];
    if (all.length) voicesReady = true;
    enVoices = all.filter(v => /^en/i.test(v.lang));
  }
  if ('speechSynthesis' in window) {
    refreshVoices();
    try {
      window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
    } catch {
      window.speechSynthesis.onvoiceschanged = refreshVoices;
    }
  }

  function showAudioNotice(msg) {
    const note = document.getElementById('wl-audio-note');
    if (note) {
      note.textContent = msg;
      note.hidden = !msg;
    } else if (msg) {
      showToast(msg);
    }
  }

  function hasEnglishVoice(text = '', explicitClipId = '') {
    if ((text || explicitClipId) && hasRecordedAudio(text, explicitClipId)) return true;
    refreshVoices();
    if (!('speechSynthesis' in window)) return false;
    if (voicesReady && !enVoices.length) return false;
    return true;
  }

  function pickVoice() {
    refreshVoices();
    return enVoices.find(v => /en-US/i.test(v.lang)) || enVoices.find(v => /en-GB/i.test(v.lang)) || enVoices[0] || null;
  }

  let speakSeq = 0;
  function speakTtsFallback(phrase, id, {onPlayed, onFail, rate, eqNodes} = {}) {
    refreshVoices();
    updateProvenancePill('tts_fallback');
    const pill = root.querySelector('[data-wl-provenance-pill]');
    if (pill) pill.dataset.wlPlayedOnce = '1';
    if (!('speechSynthesis' in window)) {
      setEqPlaying(false);
      showAudioNotice('المتصفح لا يدعم النطق الصوتي؛ يمكنك تسجيل صوت بشري من «استوديو التسجيل» أو لن يُحتسب الاستماع دون صوت فعلي.');
      onFail?.('unsupported');
      return false;
    }
    if (voicesReady && !enVoices.length) {
      setEqPlaying(false);
      showAudioNotice('لا يتوفر صوت إنجليزي مثبّت على هذا الجهاز؛ سجّل صوتًا بشريًا من الاستوديو أعلاه أو لن يُحتسب الاستماع دون صوت فعلي.');
      onFail?.('no_voice');
      return false;
    }
    let settled = false;
    let started = false;
    const u = new SpeechSynthesisUtterance(phrase);
    const v = pickVoice();
    if (v) u.voice = v;
    u.lang = v?.lang || 'en-US';
    const r = rate || state.rate;
    u.rate = r === 'slow' ? 0.62 : 0.92;

    const timer = setTimeout(() => {
      if (!settled && !started && id === speakSeq) {
        settled = true;
        setEqPlaying(false);
        try { window.speechSynthesis.cancel(); } catch {}
        showAudioNotice('تعذّر تشغيل النطق الإنجليزي على هذا الجهاز؛ لم يُحتسب استماع أو نقاط.');
        onFail?.('timeout');
      }
    }, 3500);

    u.onstart = () => {
      started = true;
      showAudioNotice('');
      if (eqNodes?.length) setEqPlaying(true, eqNodes);
    };
    u.onend = () => {
      clearTimeout(timer);
      if (settled || id !== speakSeq) return;
      settled = true;
      setEqPlaying(false);
      onPlayed?.();
    };
    u.onerror = () => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      setEqPlaying(false);
      if (id === speakSeq) {
        showAudioNotice('تعذّر تشغيل النطق الصوتي؛ لم يُحتسب استماع أو نقاط.');
        onFail?.('error');
      }
    };
    try {
      window.speechSynthesis.cancel();
      if (eqNodes?.length) setEqPlaying(true, eqNodes);
      window.speechSynthesis.speak(u);
      return true;
    } catch {
      clearTimeout(timer);
      setEqPlaying(false);
      showAudioNotice('تعذّر تشغيل النطق الصوتي؛ لم يُحتسب استماع أو نقاط.');
      onFail?.('exception');
      return false;
    }
  }

  function speak(text, {clipId, onPlayed, onFail, rate, eqNodes} = {}) {
    const phrase = String(text || '').trim();
    if (!phrase && !clipId) return false;
    const id = ++speakSeq;
    stopRecordedAudio();
    try { window.speechSynthesis?.cancel(); } catch {}
    if (eqNodes?.length) setEqPlaying(true, eqNodes);

    const candidates = candidateClipIds(phrase, clipId);
    const localHit = candidates.find(cid => localRecMeta.has(cid));
    const hostedHit = !localHit ? candidates.map(cid => ({cid, h: resolveHostedClip(cid)})).find(x => x.h) : null;
    const speedRate = (rate || state.rate) === 'slow' ? 0.78 : 1.0;

    if (localHit) {
      getLocalRecording(localHit).then(rec => {
        if (id !== speakSeq) return;
        if (!rec || !rec.blob) {
          speakTtsFallback(phrase, id, {onPlayed, onFail, rate, eqNodes});
          return;
        }
        const blobUrl = URL.createObjectURL(rec.blob);
        const audio = new Audio(blobUrl);
        audio.playbackRate = speedRate;
        activeAudioEl = audio;
        activeAudioBlobUrl = blobUrl;
        updateProvenancePill('recorded_human', rec.speakerName ? `بصوت ${rec.speakerName}` : 'محفوظ محليًا');
        const pill = root.querySelector('[data-wl-provenance-pill]');
        if (pill) pill.dataset.wlPlayedOnce = '1';
        showAudioNotice('');
        audio.addEventListener('ended', () => {
          if (id !== speakSeq) return;
          stopRecordedAudio();
          onPlayed?.();
        });
        audio.addEventListener('error', () => {
          if (id !== speakSeq) return;
          stopRecordedAudio();
          speakTtsFallback(phrase, id, {onPlayed, onFail, rate, eqNodes});
        });
        audio.play().catch(() => {
          if (id !== speakSeq) return;
          stopRecordedAudio();
          speakTtsFallback(phrase, id, {onPlayed, onFail, rate, eqNodes});
        });
      });
      return true;
    }

    if (hostedHit && hostedHit.h) {
      const audio = new Audio(hostedHit.h.audioUrl);
      audio.playbackRate = speedRate;
      activeAudioEl = audio;
      updateProvenancePill(hostedHit.h.tier, hostedHit.h.recordedBy || '');
      const pill = root.querySelector('[data-wl-provenance-pill]');
      if (pill) pill.dataset.wlPlayedOnce = '1';
      showAudioNotice('');
      audio.addEventListener('ended', () => {
        if (id !== speakSeq) return;
        stopRecordedAudio();
        onPlayed?.();
      });
      audio.addEventListener('error', () => {
        if (id !== speakSeq) return;
        stopRecordedAudio();
        speakTtsFallback(phrase, id, {onPlayed, onFail, rate, eqNodes});
      });
      audio.play().catch(() => {
        if (id !== speakSeq) return;
        stopRecordedAudio();
        speakTtsFallback(phrase, id, {onPlayed, onFail, rate, eqNodes});
      });
      return true;
    }

    return speakTtsFallback(phrase, id, {onPlayed, onFail, rate, eqNodes});
  }

  // ---------------- Toast & Accessible Modal Shell ----------------
  const toastEl = h('div', {class: 'wl-toast', role: 'status', 'aria-live': 'polite', hidden: true});
  root.append(toastEl);
  let toastTimer = null;
  function showToast(msg) {
    clearTimeout(toastTimer);
    toastEl.textContent = msg;
    toastEl.hidden = false;
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3400);
  }

  const modalBox = h('div', {class: 'wl-modal', role: 'dialog', 'aria-modal': 'true', tabindex: '-1'});
  const modalBackdrop = h('div', {class: 'wl-modal-backdrop', hidden: true}, modalBox);
  root.append(modalBackdrop);
  let lastFocus = null;
  let onModalKey = null;

  function openModal(contentNodes, {label = 'نافذة', onKey = null, onClose = null, wide = false} = {}) {
    lastFocus = document.activeElement;
    onModalKey = onKey;
    onModalCloseHook = onClose;
    modalBox.classList.toggle('wa-studio-modal', Boolean(wide));
    modalBox.setAttribute('aria-label', label);
    clearAndAppend(modalBox, contentNodes);
    modalBackdrop.hidden = false;
    setTimeout(() => modalBox.querySelector('button, [href], input, select')?.focus(), 20);
  }

  function closeModal() {
    if (modalBackdrop.hidden) return;
    modalBackdrop.hidden = true;
    modalBox.classList.remove('wa-studio-modal');
    onModalKey = null;
    const hook = onModalCloseHook;
    onModalCloseHook = null;
    try { hook?.(); } catch {}
    stopRecordedAudio();
    try { window.speechSynthesis?.cancel(); } catch {}
    lastFocus?.focus?.();
  }

  modalBackdrop.addEventListener('click', e => { if (e.target === modalBackdrop) closeModal(); });
  document.addEventListener('keydown', e => {
    if (!modalBackdrop.hidden) {
      if (e.key === 'Escape') { e.preventDefault(); closeModal(); }
      else if (onModalKey) onModalKey(e);
    }
  });
  window.addEventListener('pagehide', () => {
    stopRecordedAudio();
    try { onModalCloseHook?.(); } catch {}
  });

  // ---------------- Pure-JS Zero-Dependency ZIP (STORE) Builder for Audio Pack Export ----------------
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildStoreZip(files) {
    const enc = new TextEncoder();
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const f of files) {
      const nameBytes = enc.encode(f.name);
      const data = f.bytes instanceof Uint8Array ? f.bytes : new Uint8Array(f.bytes);
      const crc = crc32(data);
      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x5821, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);
      locals.push(lh, data);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5821, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      centrals.push(ch);
      offset += lh.length + data.length;
    }
    const cdSize = centrals.reduce((a, b) => a + b.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const total = offset + cdSize + eocd.length;
    const out = new Uint8Array(total);
    let pos = 0;
    for (const part of [...locals, ...centrals, eocd]) {
      out.set(part, pos);
      pos += part.length;
    }
    return out;
  }

  function extForMime(mime) {
    const m = String(mime || '').toLowerCase();
    if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
    if (m.includes('wav')) return 'wav';
    if (m.includes('ogg')) return 'ogg';
    if (m.includes('mp4') || m.includes('aac')) return 'm4a';
    return 'webm';
  }

  function triggerDownload(blob, filename) {
    const u = URL.createObjectURL(blob);
    const a = h('a', {href: u, download: filename, style: {display: 'none'}});
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(u); } catch {} }, 2500);
  }

  // ---------------- Human Voice Recording Studio Modal («استوديو تسجيل الصوت البشري») ----------------
  function loadSpeakerProfile() {
    try {
      const s = JSON.parse(localStorage.getItem(SPEAKER_KEY) || 'null');
      if (s && typeof s === 'object') return {name: String(s.name || ''), role: String(s.role || '')};
    } catch {}
    return {name: '', role: 'معلم لغة إنجليزية'};
  }
  function saveSpeakerProfile(p) {
    try { localStorage.setItem(SPEAKER_KEY, JSON.stringify({name: String(p.name || '').slice(0, 80), role: String(p.role || '').slice(0, 80)})); } catch {}
  }

  function buildStudioTargets() {
    const step = STEP_FALLBACK_TARGETS.map(c => ({
      ...c,
      title: audioManifest?.clips?.[c.clipId]?.title || c.title,
      titleAr: audioManifest?.clips?.[c.clipId]?.titleAr || c.titleAr,
    }));
    const curriculum = [];
    for (const b of DATA?.books || []) {
      for (const u of b.units || []) {
        for (const w of u.words || []) {
          curriculum.push({
            clipId: wordClipId(w.en),
            category: 'curriculum',
            title: w.en,
            titleAr: `${w.ar} — ${b.title} (${u.title.split(':')[0]})`,
            text: w.en,
            hintAr: w.example ? `مثال: ${w.example}` : b.title,
          });
        }
      }
    }
    const letters = (DATA?.letters || []).map(l => ({
      clipId: letterClipId(l.upper),
      category: 'letter',
      title: `Letter ${l.upper}${l.lower} — ${l.word}`,
      titleAr: `الحرف ${l.upper} (${l.meaningAr})`,
      text: `${l.upper}. ${l.word}`,
      hintAr: `/${l.nameIpa || ''}/ · /${l.sound || ''}/`,
    }));
    const phonemes = (DATA?.phonemes || []).map(p => ({
      clipId: soundClipId(p.id),
      category: 'phoneme',
      title: `/${p.ipa}/ — ${p.ex?.[0]?.en || p.id}`,
      titleAr: p.arEq ? `الصوت /${p.ipa}/ (قريب من «${p.arEq}»)` : `الصوت /${p.ipa}/`,
      text: (p.ex || []).map(x => x.en).join(', '),
      hintAr: p.tipAr || '',
    }));
    const core = (DATA?.words || []).slice(0, 500).map(w => ({
      clipId: wordClipId(w.en),
      category: 'core',
      title: w.en,
      titleAr: w.ar,
      text: w.en,
      hintAr: w.ipa ? `/${w.ipa}/` : '',
    }));
    return {step, curriculum, letter: letters, phoneme: phonemes, core};
  }

  function openRecordingStudio(initialClipId = '') {
    const canRecordMic = typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');
    const speaker = loadSpeakerProfile();
    let activeCat = 'step';
    let searchTerm = '';
    let selectedClipId = initialClipId || 'step-listen-1';
    let recording = false;
    let recStartMs = 0;
    let recTimerId = null;
    let mediaRecorder = null;
    let mediaStream = null;
    let recChunks = [];
    let pendingTake = null; // {clipId, blob, blobUrl, durationSec, mimeType}
    let studioStatus = '';
    let studioStatusTone = 'info';

    let targetsByCat = buildStudioTargets();
    if (initialClipId) {
      for (const [k, list] of Object.entries(targetsByCat)) {
        if (list.some(t => t.clipId === initialClipId)) { activeCat = k; break; }
      }
    }

    function cleanupMic() {
      if (recTimerId) { clearInterval(recTimerId); recTimerId = null; }
      if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        try { mediaRecorder.stop(); } catch {}
      }
      mediaRecorder = null;
      if (mediaStream) {
        try { mediaStream.getTracks().forEach(t => t.stop()); } catch {}
        mediaStream = null;
      }
      recording = false;
    }

    function discardPending() {
      if (pendingTake?.blobUrl) {
        try { URL.revokeObjectURL(pendingTake.blobUrl); } catch {}
      }
      pendingTake = null;
    }

    function pickSupportedMime() {
      if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
      for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
        try { if (MediaRecorder.isTypeSupported(m)) return m; } catch {}
      }
      return '';
    }

    const normStudioWl = s => String(s || '').toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/[ىئئی]/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ک/g, 'ك')
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/\s+/g, ' ').trim();
    const stripStudioAl = t => (t.length >= 6 && /^(?:وال|بال|فال|كال)/.test(t) ? t.slice(3) : t.length >= 5 && t.startsWith('لل') ? t.slice(2) : t.length >= 4 && t.startsWith('ال') ? t.slice(2) : t);

    function filteredTargets() {
      const list = targetsByCat[activeCat] || [];
      const q = normStudioWl(searchTerm);
      if (!q) return list;
      const toks = q.split(' ').filter(Boolean);
      return list.filter(t => {
        const hay = normStudioWl(`${t.clipId} ${t.title} ${t.titleAr || ''} ${t.text}`);
        return toks.every(tk => hay.includes(tk) || hay.includes(stripStudioAl(tk)));
      });
    }

    function currentTarget() {
      const list = filteredTargets();
      const found = list.find(t => t.clipId === selectedClipId) || (targetsByCat[activeCat] || []).find(t => t.clipId === selectedClipId);
      return found || list[0] || STEP_FALLBACK_TARGETS[0];
    }

    function buildManifestObject(records) {
      const clips = records.length
        ? records.map(r => {
          const ext = extForMime(r.mimeType || r.blob?.type);
          return {
            clipId: r.clipId,
            category: r.category || 'curriculum',
            file: `clips/${r.clipId}.${ext}`,
            mimeType: r.mimeType || r.blob?.type || 'audio/webm',
            tier: 'recorded_human',
            durationSec: Math.max(0.5, Math.round((Number(r.durationSec) || 1) * 10) / 10),
            bytes: Number(r.sizeBytes || r.blob?.size || 0),
            speakerName: r.speakerName || speaker.name || 'معلم وِساع',
            speakerRole: r.speakerRole || speaker.role || 'معلم لغة إنجليزية',
            recordedAt: r.recordedAt || new Date().toISOString(),
          };
        })
        : STEP_FALLBACK_TARGETS.map(c => ({
          clipId: c.clipId,
          category: 'step',
          file: null,
          mimeType: null,
          tier: 'tts_fallback',
        }));
      return {
        version: 1,
        packType: 'wisaa_human_audio_pack',
        generatedAt: new Date().toISOString(),
        generator: 'Wisaa Word Lab Human Voice Recording Studio',
        r2KeyPrefix: 'wisaa-audio/',
        speakerDefault: {name: speaker.name || '', role: speaker.role || ''},
        clipCount: clips.length,
        clips,
      };
    }

    async function exportManifestOnly() {
      const recs = await getAllLocalRecordingsWithBlobs();
      const manifest = buildManifestObject(recs);
      const blob = new Blob([JSON.stringify(manifest, null, 2) + '\n'], {type: 'application/json;charset=utf-8'});
      triggerDownload(blob, `wisaa-audio-manifest-${todayStr()}.json`);
      showToast(recs.length ? `تم تصدير manifest.json لعدد ${AR_D(recs.length)} تسجيل بشري.` : 'تم تصدير قالب manifest.json الجاهز للتعبئة.');
    }

    async function exportZipPack() {
      const recs = await getAllLocalRecordingsWithBlobs();
      const manifest = buildManifestObject(recs);
      const enc = new TextEncoder();
      const readme = [
        'Wisa\'a Human Voice Audio Pack (v1)',
        '===================================',
        'Upload instructions (Zero code changes):',
        '1. Upload clips/* to your Cloudflare R2 bucket or CDN under prefix wisaa-audio/ (e.g. wisaa-audio/step-listen-1.webm).',
        '2. Upload manifest.json alongside the clips and configure WISAA_AUDIO_BASE_URL / WISAA_AUDIO_BUCKET in Worker settings.',
        '3. Every recorded clip is marked honestly as tier="recorded_human" with speaker attribution.',
        '',
        `Generated at: ${manifest.generatedAt}`,
        `Recorded human clips included: ${recs.length}`,
      ].join('\n') + '\n';
      const files = [
        {name: 'manifest.json', bytes: enc.encode(JSON.stringify(manifest, null, 2) + '\n')},
        {name: 'README-UPLOAD.txt', bytes: enc.encode(readme)},
      ];
      for (const r of recs) {
        const ext = extForMime(r.mimeType || r.blob?.type);
        const buf = await r.blob.arrayBuffer();
        files.push({name: `clips/${r.clipId}.${ext}`, bytes: new Uint8Array(buf)});
      }
      const zipBytes = buildStoreZip(files);
      triggerDownload(new Blob([zipBytes], {type: 'application/zip'}), `wisaa-human-audio-pack-${todayStr()}.zip`);
      showToast(recs.length
        ? `تم تصدير حزمة الصوت (.zip) وفيها ${AR_D(recs.length)} تسجيل بشري + manifest.json.`
        : 'تم تصدير حزمة القالب (.zip) الجاهزة لرفع التسجيلات.');
    }

    async function startRecording(target) {
      if (!canRecordMic) {
        studioStatus = 'التسجيل المباشر عبر الميكروفون غير مدعوم في هذا المتصفح؛ يمكنك استيراد ملف صوتي جاهز (.webm/.wav/.mp3).';
        studioStatusTone = 'warn';
        renderStudio();
        return;
      }
      discardPending();
      stopRecordedAudio();
      try {
        mediaStream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true}});
      } catch {
        studioStatus = 'تعذّر الوصول إلى الميكروفون (رُفض الإذن أو لا يوجد ميكروفون متصل). يمكنك استيراد ملف صوتي جاهز بدلًا من ذلك.';
        studioStatusTone = 'warn';
        renderStudio();
        return;
      }
      const mime = pickSupportedMime();
      try {
        mediaRecorder = mime ? new MediaRecorder(mediaStream, {mimeType: mime}) : new MediaRecorder(mediaStream);
      } catch {
        cleanupMic();
        studioStatus = 'تعذّر تهيئة مسجّل الصوت (MediaRecorder) على هذا الجهاز.';
        studioStatusTone = 'warn';
        renderStudio();
        return;
      }
      recChunks = [];
      recStartMs = Date.now();
      recording = true;
      studioStatus = 'التسجيل جارٍ الآن… اقرأ النص الإنجليزي بوضوح ثم اضغط «إيقاف التسجيل».';
      studioStatusTone = 'info';

      mediaRecorder.ondataavailable = ev => {
        if (ev.data && ev.data.size > 0) recChunks.push(ev.data);
      };
      mediaRecorder.onstop = () => {
        const elapsedSec = Math.max(0.5, Math.round(((Date.now() - recStartMs) / 1000) * 10) / 10);
        const type = mediaRecorder?.mimeType || mime || 'audio/webm';
        const blob = new Blob(recChunks, {type});
        if (mediaStream) {
          try { mediaStream.getTracks().forEach(t => t.stop()); } catch {}
          mediaStream = null;
        }
        if (recTimerId) { clearInterval(recTimerId); recTimerId = null; }
        recording = false;
        if (blob.size > 128) {
          pendingTake = {
            clipId: target.clipId,
            label: target.title,
            category: target.category,
            blob,
            blobUrl: URL.createObjectURL(blob),
            durationSec: elapsedSec,
            mimeType: type,
          };
          studioStatus = `اكتمل التسجيل (${AR_D(elapsedSec)} ثانية). استمع للمعاينة ثم اضغط «حفظ التسجيل البشري».`;
          studioStatusTone = 'info';
        } else {
          studioStatus = 'التسجيل قصير جدًا أو فارغ؛ حاول مجددًا.';
          studioStatusTone = 'warn';
        }
        renderStudio();
      };
      mediaRecorder.start();
      renderStudio();
      recTimerId = setInterval(() => {
        const el = document.getElementById('wa-rec-timer');
        if (el && recording) {
          const s = Math.floor((Date.now() - recStartMs) / 1000);
          el.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
        }
      }, 250);
    }

    function stopRecording() {
      if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        try { mediaRecorder.stop(); } catch { cleanupMic(); renderStudio(); }
      } else {
        cleanupMic();
        renderStudio();
      }
    }

    function renderStudio({refocusSearch = false, caretPos = null} = {}) {
      targetsByCat = buildStudioTargets();
      const list = filteredTargets();
      const target = currentTarget();
      selectedClipId = target.clipId;
      const savedForTarget = localRecMeta.get(target.clipId) || null;
      const hostedForTarget = resolveHostedClip(target.clipId);
      const prov = savedForTarget
        ? AUDIO_PROVENANCE.recorded_human
        : hostedForTarget
          ? AUDIO_PROVENANCE[hostedForTarget.tier]
          : AUDIO_PROVENANCE.tts_fallback;

      const stepRecCount = STEP_FALLBACK_TARGETS.filter(s => localRecMeta.has(s.clipId)).length;
      const currCount = targetsByCat.curriculum.length;

      const speakerNameIn = h('input', {
        type: 'text', class: 'wisaa-input', id: 'wa-speaker-name', maxlength: '80',
        placeholder: 'مثال: أ. خالد العتيبي', value: speaker.name,
        oninput: e => { speaker.name = e.target.value; saveSpeakerProfile(speaker); },
      });
      const speakerRoleIn = h('input', {
        type: 'text', class: 'wisaa-input', id: 'wa-speaker-role', maxlength: '80',
        placeholder: 'معلم لغة إنجليزية / متحدث أصلي', value: speaker.role,
        oninput: e => { speaker.role = e.target.value; saveSpeakerProfile(speaker); },
      });

      const cats = [
        ['step', `🎧 مقاطع STEP (${AR_D(targetsByCat.step.length)})`],
        ['curriculum', `📘 المناهج (${AR_D(currCount)})`],
        ['letter', `🔤 الحروف (${AR_D(targetsByCat.letter.length)})`],
        ['phoneme', `🔊 الأصوات (${AR_D(targetsByCat.phoneme.length)})`],
        ['core', `📚 الكلمات الشائعة`],
      ];

      const searchIn = h('input', {
        type: 'search', class: 'wisaa-input', id: 'wa-studio-search',
        placeholder: 'ابحث عن كلمة أو معرّف مقطع (مثل: step-listen-1 أو hello)…',
        value: searchTerm,
        oninput: e => {
          searchTerm = e.target.value;
          renderStudio({refocusSearch: true, caretPos: e.target.selectionStart});
        },
      });

      const targetSelect = h('select', {
        class: 'wisaa-input', id: 'wa-target-select', 'aria-label': 'اختر المقطع المستهدف للتسجيل',
        onchange: e => { discardPending(); selectedClipId = e.target.value; studioStatus = ''; renderStudio(); },
      }, (list.length ? list : [target]).slice(0, 200).map(t => {
        const mark = localRecMeta.has(t.clipId) ? '✓ 🎙️ ' : '';
        return h('option', {value: t.clipId, selected: t.clipId === target.clipId}, `${mark}${t.title} — ${t.titleAr}`);
      }));

      const importInput = h('input', {
        type: 'file', accept: 'audio/webm,audio/wav,audio/mpeg,audio/ogg,audio/mp4',
        onchange: e => {
          const f = e.target.files?.[0];
          if (!f) return;
          if (f.size > 3 * 1024 * 1024) {
            studioStatus = 'حجم الملف يتجاوز 3 ميجابايت؛ اختر ملفًا مضغوطًا أصغر.';
            studioStatusTone = 'warn';
            renderStudio();
            return;
          }
          discardPending();
          const url = URL.createObjectURL(f);
          pendingTake = {
            clipId: target.clipId,
            label: target.title,
            category: target.category,
            blob: f,
            blobUrl: url,
            durationSec: 5,
            mimeType: f.type || 'audio/mpeg',
          };
          const probe = new Audio(url);
          probe.addEventListener('loadedmetadata', () => {
            if (pendingTake && pendingTake.blobUrl === url && Number.isFinite(probe.duration) && probe.duration > 0) {
              pendingTake.durationSec = Math.round(probe.duration * 10) / 10;
            }
          });
          studioStatus = `تم تجهيز الملف «${f.name}» للمقطع ${target.clipId}. استمع للمعاينة ثم احفظه.`;
          studioStatusTone = 'info';
          renderStudio();
        },
      });

      const savedList = [...localRecMeta.values()].sort((a, b) => String(b.recordedAt || '').localeCompare(String(a.recordedAt || '')));

      const body = h('div', {class: 'wl-modal-body wa-studio-grid', id: 'wl-recording-studio'},
        h('div', {class: 'wa-studio-stats'},
          h('div', {class: 'wa-studio-stat'}, h('b', {}, AR_D(localRecMeta.size)), h('span', {}, 'تسجيل بشري محفوظ محليًا')),
          h('div', {class: 'wa-studio-stat'}, h('b', {dir: 'ltr'}, `${stepRecCount} / ${STEP_FALLBACK_TARGETS.length}`), h('span', {}, 'مقاطع STEP المسجّلة')),
          h('div', {class: 'wa-studio-stat'}, h('b', {}, AR_D(currCount)), h('span', {}, 'مفردة منهج جاهزة للتسجيل')),
        ),
        !canRecordMic ? h('div', {class: 'wl-feedback wl-feedback--info', role: 'status'},
          'المتصفح الحالي لا يدعم التسجيل المباشر عبر الميكروفون (MediaRecorder). يمكنك استيراد ملفات صوتية بشرية مسجّلة (.mp3/.webm/.wav) ومعاينتها وتصدير حزمة الصوت الجاهزة لـ R2/CDN.',
        ) : null,
        h('div', {class: 'wa-studio-speaker'},
          h('label', {class: 'wa-studio-field'}, 'اسم القارئ / المعلم (للتوثيق الصادق)', speakerNameIn),
          h('label', {class: 'wa-studio-field'}, 'الصفة / التخصص', speakerRoleIn),
        ),
        h('div', {class: 'wa-studio-cats', role: 'group', 'aria-label': 'تصنيف المقاطع'}, cats.map(([k, lbl]) =>
          h('button', {
            type: 'button', 'aria-pressed': String(activeCat === k),
            onclick: () => {
              if (recording) stopRecording();
              discardPending();
              activeCat = k;
              searchTerm = '';
              selectedClipId = (targetsByCat[k]?.[0]?.clipId) || selectedClipId;
              studioStatus = '';
              renderStudio();
            },
          }, lbl),
        )),
        h('div', {class: 'wa-studio-picker'}, searchIn, targetSelect),
        h('div', {class: 'wa-studio-prompt'},
          h('div', {class: 'wa-studio-prompt-head'},
            h('strong', {dir: 'ltr'}, target.clipId),
            h('span', {class: `wa-tier-pill wa-tier--${prov.tone}`, dataset: {audioTier: prov.tier}}, prov.labelAr),
          ),
          h('p', {class: 'wa-studio-script', dir: 'ltr'}, target.text),
          h('p', {class: 'wl-muted'}, `${target.titleAr}${target.hintAr ? ` · ${target.hintAr}` : ''}`),
          h('div', {class: 'wa-studio-rec-row'},
            h('button', {
              type: 'button',
              id: 'wa-rec-toggle',
              class: 'wa-rec-btn' + (recording ? ' is-live' : ''),
              disabled: !canRecordMic,
              title: canRecordMic ? 'ابدأ أو أوقف تسجيل الصوت البشري' : 'التسجيل المباشر عبر الميكروفون غير متاح في هذا المتصفح',
              onclick: () => { if (recording) stopRecording(); else startRecording(target); },
            }, recording ? [h('span', {class: 'wa-rec-dot', 'aria-hidden': 'true'}), '⏹ إيقاف التسجيل'] : '● ابدأ التسجيل البشري'),
            recording ? h('span', {class: 'wa-rec-timer', id: 'wa-rec-timer', dir: 'ltr'}, '00:00') : null,
            h('label', {class: 'wa-file-label'}, '📁 استيراد ملف صوتي', importInput),
            h('button', {
              type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm',
              onclick: () => speak(target.text, {clipId: target.clipId}),
            }, '🔊 استمع للحالي'),
          ),
          studioStatus ? h('div', {class: 'wl-feedback ' + (studioStatusTone === 'warn' ? 'wl-feedback--bad' : 'wl-feedback--info'), role: 'status'}, studioStatus) : null,
          pendingTake && pendingTake.clipId === target.clipId ? h('div', {class: 'wa-studio-grid'},
            h('audio', {class: 'wa-studio-audio', controls: true, src: pendingTake.blobUrl}),
            h('div', {class: 'wa-studio-rec-row'},
              h('button', {
                type: 'button', class: 'wl-btn wl-btn--ok wl-btn--sm', id: 'wa-rec-save',
                onclick: async () => {
                  const rec = {
                    clipId: pendingTake.clipId,
                    label: pendingTake.label,
                    category: pendingTake.category,
                    mimeType: pendingTake.mimeType,
                    blob: pendingTake.blob,
                    sizeBytes: pendingTake.blob.size,
                    durationSec: pendingTake.durationSec,
                    speakerName: speaker.name.trim() || 'معلم وِساع',
                    speakerRole: speaker.role.trim() || 'معلم لغة إنجليزية',
                    recordedAt: new Date().toISOString(),
                    tier: 'recorded_human',
                  };
                  const ok = await saveLocalRecording(rec);
                  if (ok) {
                    discardPending();
                    studioStatus = `✓ حُفظ التسجيل البشري للمقطع ${rec.clipId} وتفعّل فورًا في مختبر الكلمات ومشغّل STEP!`;
                    studioStatusTone = 'info';
                    showToast(`🎙️ تم اعتماد التسجيل البشري للمقطع ${rec.clipId}`);
                  } else {
                    studioStatus = 'تعذّر الحفظ في التخزين المحلي (IndexedDB) لهذا المتصفح.';
                    studioStatusTone = 'warn';
                  }
                  renderStudio();
                },
              }, '💾 حفظ التسجيل البشري على هذا الجهاز'),
              h('button', {
                type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm',
                onclick: () => { discardPending(); studioStatus = ''; renderStudio(); },
              }, 'تجاهل اللقطة'),
            ),
          ) : null,
        ),
        savedList.length ? h('div', {class: 'wa-studio-grid'},
          h('strong', {}, `التسجيلات البشرية المحفوظة على هذا الجهاز (${AR_D(savedList.length)})`),
          h('div', {class: 'wa-studio-list'}, savedList.map(rec =>
            h('div', {class: 'wa-studio-item'},
              h('div', {class: 'wa-studio-item-info'},
                h('strong', {dir: 'ltr'}, `${rec.clipId} (${rec.label})`),
                h('small', {}, `${rec.speakerName || 'معلم'} · ${AR_D(rec.durationSec || 1)} ث · ${AR_D(Math.max(1, Math.round((rec.sizeBytes || 0) / 1024)))} ك.ب`),
              ),
              h('div', {class: 'wa-studio-item-acts'},
                h('button', {
                  type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm',
                  onclick: () => speak(rec.label, {clipId: rec.clipId}),
                }, '▶ تشغيل'),
                h('button', {
                  type: 'button', class: 'wl-btn wl-btn--danger wl-btn--sm',
                  onclick: async () => {
                    await deleteLocalRecording(rec.clipId);
                    showToast(`تم حذف التسجيل المحلي للمقطع ${rec.clipId}`);
                    renderStudio();
                  },
                }, 'حذف'),
              ),
            ),
          )),
        ) : h('p', {class: 'wl-muted'}, 'لا توجد تسجيلات بشرية محفوظة على هذا الجهاز بعد؛ ابدأ بتسجيل أول مقطع أعلاه لتفعيل شارة «تسجيل بشري معتمد» فورًا.'),
        h('div', {class: 'wa-studio-export'},
          h('strong', {}, '📦 تصدير حزمة الصوت البشري الجاهزة للرفع على R2 / CDN'),
          h('p', {class: 'wl-muted'}, 'صدّر ملفات التسجيل مع manifest.json المنظّم لرفعها مباشرة إلى خادم المدرسة أو Cloudflare R2 واستبدال النطق التلقائي لجميع الطلاب دون أي تعديل في الكود.'),
          h('div', {class: 'wa-studio-export-acts'},
            h('button', {type: 'button', class: 'wl-btn wl-btn--main wl-btn--sm', id: 'wa-export-zip', onclick: exportZipPack}, '📦 تصدير حزمة الصوت (.zip)'),
            h('button', {type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm', id: 'wa-export-manifest', onclick: exportManifestOnly}, '📄 تصدير manifest.json'),
          ),
        ),
      );

      openModal([
        h('div', {class: 'wl-modal-head wl-modal-head--color', style: {'--mc': '#1d4ed8'}},
          h('h2', {}, '🎙️ استوديو تسجيل الصوت البشري (للمعلمين والمتحدثين)'),
          h('button', {type: 'button', class: 'wl-modal-close', 'aria-label': 'إغلاق الاستوديو', onclick: closeModal}, '×'),
        ),
        body,
        h('div', {class: 'wl-modal-foot'},
          h('span', {class: 'wl-muted'}, 'تُحفظ التسجيلات في IndexedDB محليًا، وتعمل فورًا في مختبر الكلمات ونموذج STEP Listening.'),
          h('button', {type: 'button', class: 'wl-btn wl-btn--main wl-btn--sm', onclick: closeModal}, 'تم'),
        ),
      ], {
        label: 'استوديو تسجيل الصوت البشري',
        wide: true,
        onClose: () => { cleanupMic(); discardPending(); },
      });
      if (refocusSearch) {
        setTimeout(() => {
          const el = document.getElementById('wa-studio-search');
          if (el) {
            el.focus();
            if (typeof caretPos === 'number') {
              try { el.setSelectionRange(caretPos, caretPos); } catch {}
            }
          }
        }, 25);
      }
    }

    renderStudio();
  }

  root.querySelectorAll('[data-wl-open-studio]').forEach(btn => {
    btn.addEventListener('click', () => openRecordingStudio());
  });

  // ---------------- Floating Controls Dock (All 5 Lab Pages) ----------------
  const badgeUnitAr = n => {
    const x = Number(n) || 0;
    if (x === 1) return 'وسام';
    if (x === 2) return 'وسامين';
    const r = x % 100;
    if (r >= 3 && r <= 10) return 'أوسمة';
    if (r >= 11 && r <= 99) return 'وسامًا';
    return 'وسام';
  };
  const badgesOfAr = (done, total) => {
    const t = Number(total) || 0;
    return `الأوسمة: ${AR_D(done)} / ${AR_D(t)}`;
  };
  const xpTextAr = n => {
    const x = Number(n) || 0;
    return `النقاط: ${AR_D(x)}`;
  };
  const streakAr = (n, consec = false) => {
    const x = Number(n) || 0, r = x % 100;
    if (x === 1) return consec ? 'يوم واحد متتالٍ' : 'يوم واحد';
    if (x === 2) return consec ? 'يومان متتاليان' : 'يومان';
    if (r >= 3 && r <= 10) return `${AR_D(x)} أيام${consec ? ' متتالية' : ''}`;
    if (r >= 11 && r <= 99) return `${AR_D(x)} يومًا${consec ? ' متتاليًا' : ''}`;
    return `${AR_D(x)} يوم${consec ? ' متتالٍ' : ''}`;
  };
  const dockRing = h('span', {class: 'wl-dock-ring', style: {'--p': '0'}}, h('span', {}, AR_D(1)));
  const dockXpTxt = h('strong', {}, xpTextAr(0));
  const dockBadgeTxt = h('small', {}, badgesOfAr(0, 20));
  const dockAchBtn = h('button', {
    type: 'button', class: 'wl-dock-ach', id: 'wl-dock-ach',
    'aria-label': 'إنجازاتي',
    onclick: () => openAchievementsModal(),
  }, dockRing, h('span', {class: 'wl-dock-txt'}, dockXpTxt, dockBadgeTxt));

  const dockHelpBtn = h('button', {
    type: 'button', class: 'wl-dock-btn', id: 'wl-dock-help',
    'aria-label': 'التعليمات والمساعدة', title: 'التعليمات',
    onclick: () => openHelpModal(),
  }, '؟');

  const dock = h('div', {class: 'wl-dock wl-dock--inline', 'aria-label': 'إنجاز ومساعدة مختبر الكلمات'}, dockAchBtn, dockHelpBtn);
  const dockSlot = document.getElementById('wl-dock-slot');
  if (dockSlot) dockSlot.replaceChildren(dock);
  else root.append(dock);

  // ---------------- Achievements Modal («إنجازاتي») ----------------
  function openAchievementsModal() {
    const lv = calcLevel();
    const streak = calcStreak();
    const badges = DATA?.badges || [];
    const totalWords = DATA?.words?.length || 0;
    const daySet = new Set(state.days);
    const today = new Date();
    const sunOffset = today.getDay();
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - sunOffset);
    let confirmReset = false;

    const resetBtn = h('button', {
      type: 'button', class: 'wl-btn wl-btn--danger wl-btn--sm',
      onclick: () => {
        if (!confirmReset) {
          confirmReset = true;
          resetBtn.textContent = 'اضغط مجددًا لتأكيد مسح التقدّم المحلي';
          return;
        }
        state = defaultState();
        saveState();
        syncProgressUI();
        closeModal();
        showToast('تم مسح التقدّم المحلي على هذا الجهاز.');
      },
    }, 'مسح تقدّمي على هذا الجهاز');

    const soundBtn = h('button', {
      type: 'button', class: 'wl-toggle', 'aria-pressed': String(state.badgeSfx),
      onclick: () => {
        state.badgeSfx = !state.badgeSfx;
        saveState();
        soundBtn.setAttribute('aria-pressed', String(state.badgeSfx));
        soundBtn.textContent = state.badgeSfx ? '🔔 صوت الأوسمة: مفعّل' : '🔕 صوت الأوسمة: صامت';
      },
    }, state.badgeSfx ? '🔔 صوت الأوسمة: مفعّل' : '🔕 صوت الأوسمة: صامت');

    const weekStrip = h('div', {class: 'wl-streak-strip'}, DAY_NAMES.map((name, idx) => {
      const d = new Date(weekStart);
      d.setDate(weekStart.getDate() + idx);
      const on = daySet.has(todayStr(d));
      return h('div', {class: 'wl-day' + (on ? ' is-on' : '')}, h('span', {}, name), h('span', {'aria-hidden': 'true'}, on ? '🔥' : '·'));
    }));

    const counters = h('div', {class: 'wl-counters'},
      h('div', {class: 'wl-counter'}, h('b', {dir: 'ltr'}, `${state.letters.length}/26`), h('span', {}, 'الحروف')),
      h('div', {class: 'wl-counter'}, h('b', {dir: 'ltr'}, `${state.sounds.length}/44`), h('span', {}, 'الأصوات')),
      h('div', {class: 'wl-counter'}, h('b', {dir: 'ltr'}, `${state.words.length}/${totalWords}`), h('span', {}, 'الكلمات')),
      h('div', {class: 'wl-counter'}, h('b', {dir: 'ltr'}, String(state.roundsCompleted)), h('span', {}, 'الجولات')),
      h('div', {class: 'wl-counter'}, h('b', {dir: 'ltr'}, String(state.checkCorrect)), h('span', {}, 'التحقّق')),
    );

    const badgeGrid = h('div', {class: 'wl-badges-grid'}, badges.map(b => {
      const on = state.badges.includes(b.id);
      return h('div', {class: 'wl-badge-card' + (on ? ' is-on' : '')},
        h('span', {class: 'wl-badge-ico', 'aria-hidden': 'true'}, b.icon),
        h('div', {}, h('strong', {}, b.ar + (on ? ' ✓' : '')), h('small', {}, b.ruleAr)),
      );
    }));

    openModal([
      h('div', {class: 'wl-modal-head wl-modal-head--color', style: {'--mc': '#1d4ed8'}},
        h('h2', {}, `🏅 إنجازاتي — المستوى ${AR_D(lv.level)} (${lv.name})`),
        h('button', {type: 'button', class: 'wl-modal-close', 'aria-label': 'إغلاق', onclick: closeModal}, '×'),
      ),
      h('div', {class: 'wl-modal-body'},
        h('div', {},
          h('div', {style: {display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontWeight: '800', fontSize: '.9rem'}},
            h('span', {}, `${AR_D(state.xp)} نقطة خبرة`),
            h('span', {class: 'wl-muted'}, lv.next ? `المستوى التالي عند ${AR_D(lv.next)} نقطة` : 'وصلت لأعلى مستوى!'),
          ),
          h('div', {class: 'wl-xp-bar'}, h('i', {style: {width: `${lv.pct}%`}})),
        ),
        h('div', {},
          h('div', {style: {display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px'}},
            h('strong', {}, `🔥 سلسلة الأيام: ${streak ? streakAr(streak, false) : `${AR_D(0)} أيام`}`),
            soundBtn,
          ),
          weekStrip,
        ),
        counters,
        h('div', {},
          h('strong', {style: {display: 'block', marginBottom: '10px'}}, `الأوسمة (${AR_D(state.badges.length)} من ${AR_D(badges.length)})`),
          badgeGrid,
        ),
      ),
      h('div', {class: 'wl-modal-foot'},
        resetBtn,
        h('button', {type: 'button', class: 'wl-btn wl-btn--main wl-btn--sm', onclick: closeModal}, 'متابعة التدريب'),
      ),
    ], {label: 'إنجازاتي'});
  }

  // ---------------- Help Modal («التعليمات») ----------------
  function openHelpModal() {
    const arD = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
    const lettersN = (DATA?.letters?.length) || 26;
    const phonemesN = (DATA?.phonemes?.length) || 44;
    const wordsN = DATA?.words?.length || 0;
    const levelSizeN = DATA?.levelSize || 50;
    const levelsN = Math.ceil(wordsN / Math.max(1, levelSizeN));
    const topicsN = DATA?.topics?.length || 0;
    const booksN = (DATA?.books?.length) || 4;
    const groupsN = (DATA?.phonemeGroups?.length) || 4;
    const tipsByPage = {
      landing: [
        'استعرض بطاقة المعاينة بالأسهم ‹ و › واستمع إلى الكلمة بصوت متصفحك الإنجليزي.',
        `تنقّل بين الأقسام الأربعة: الحروف (${arD(lettersN)})، الأصوات (${arD(phonemesN)})، الكلمات (${arD(wordsN)} كلمة في ${arD(levelsN)} مستوى و${arD(topicsN)} موضوعًا)، والجولات التفاعلية.`,
        'يُحفظ تقدّمك المحلي (النقاط والأوسمة والسلسلة) على هذا الجهاز فقط في التخزين المحلي.',
      ],
      alphabet: [
        'اضغط أي حرف في تبويب «الحروف» لفتح بطاقته الكاملة وسماع اسمه وصوته و٣ كلمات مع نصيحة نطق عربية.',
        'جرّب الأوضاع الستة: الحروف، استمع وكرّر، اكتب الحرف (تتبّع باللمس أو الفأرة)، اقرأ وتحقّق، ابحث عن الحرف، ومطابقة الكبير بالصغير.',
        'استخدم زر «🐢 أبطأ» في الأعلى لسماع النطق بسرعة هادئة واضحة.',
      ],
      sounds: [
        `الأصوات الـ${arD(phonemesN)} مرتّبة في ${arD(groupsN)} مجموعات واضحة مع أمثلة ملوّنة ومقابل عربي تقريبي حيثما وُجد.`,
        'اضغط أي صوت لمعرفة طرق كتابته الشائعة وسماع أمثلته بالسرعة العادية أو البطيئة، والانتقال مباشرة لتدريب الفرق الصوتي.',
        'تدرّب في «أي كلمة سمعت؟» على تمييز الأزواج الصوتية المتقاربة مثل ship وsheep.',
      ],
      words: [
        `تصفّح الكلمات حسب المستويات (${arD(levelSizeN)} كلمة في كل مستوى)، أو المواضيع (${arD(topicsN)} موضوعًا)، أو مفردات المناهج (${arD(booksN)} كتب).`,
        'داخل كل مستوى يمكنك تشغيل الاستماع المتتابع «استمع للكلمات»، والتبديل بين عرض الصور والقائمة.',
        'استخدم تبويب «بحث» للبحث بالعربية أو الإنجليزية، وتبويب «بطاقات» للمراجعة السريعة.',
      ],
      rounds: [
        'اختر «كتب المنهج» لجولات تُصحَّح وتُحفظ في المنصة، أو «مستويات الكلمات» لجولات محلية سريعة.',
        'جرّب الأنماط الثلاثة: اختر المعنى، استمع واختر، وتهجئة الكلمة (بالنقر على الحروف أو الكتابة بلوحة المفاتيح).',
        'يمكنك كتم المؤثرات الصوتية أو تفعيل ملء الشاشة للتركيز أثناء اللعب.',
      ],
    };
    const list = tipsByPage[WL_PAGE] || tipsByPage.landing;
    openModal([
      h('div', {class: 'wl-modal-head wl-modal-head--color', style: {'--mc': '#1d4ed8'}},
        h('h2', {}, '❓ تعليمات مختبر الكلمات'),
        h('button', {type: 'button', class: 'wl-modal-close', 'aria-label': 'إغلاق', onclick: closeModal}, '×'),
      ),
      h('div', {class: 'wl-modal-body'},
        h('ul', {style: {margin: 0, paddingInlineStart: '20px', display: 'grid', gap: '10px', lineHeight: '1.75'}},
          list.map(t => h('li', {}, t)),
        ),
        h('div', {class: 'wl-tip-box'},
          h('strong', {}, 'سياسة الصدق الصوتي (٣ مستويات): '),
          'يفحص المختبر أولًا وجود تسجيل بشري معتمد أو ملف استوديو (MP3)، ولا يلجأ إلى نطق المتصفح التلقائي إلا كبديل مؤقت مع إظهار شارة المصدر بوضوح، ولا يُحتسب الاستماع أو النقاط إلا بعد تشغيل صوتي فعلي.',
        ),
      ),
      h('div', {class: 'wl-modal-foot'},
        h('a', {href: BASE, class: 'wl-btn wl-btn--ghost wl-btn--sm'}, 'رئيسية المختبر'),
        h('button', {type: 'button', class: 'wl-btn wl-btn--main wl-btn--sm', onclick: closeModal}, 'فهمت'),
      ),
    ], {label: 'تعليمات مختبر الكلمات'});
  }

  // ---------------- Global UI Progress Sync ----------------
  function syncProgressUI() {
    const lv = calcLevel();
    const totalBadges = DATA?.badges?.length || 20;
    const totalWords = DATA?.words?.length || 0;

    dockRing.style.setProperty('--p', String(lv.pct));
    dockRing.firstChild.textContent = AR_D(lv.level);
    dockXpTxt.textContent = xpTextAr(state.xp);
    dockBadgeTxt.textContent = badgesOfAr(state.badges.length, totalBadges);

    // Landing progress card & section cards
    const lvRing = root.querySelector('[data-wl-level-ring]');
    if (lvRing) lvRing.style.setProperty('--p', String(lv.pct));
    const lvN = root.querySelector('[data-wl-level-n]');
    if (lvN) lvN.textContent = AR_D(lv.level);
    const lvName = root.querySelector('[data-wl-level-name]');
    if (lvName) lvName.textContent = `المستوى ${AR_D(lv.level)} — ${lv.name}`;
    const xpEl = root.querySelector('[data-wl-xp]');
    if (xpEl) xpEl.textContent = AR_D(state.xp);
    const bEl = root.querySelector('[data-wl-badges-n]');
    if (bEl) bEl.textContent = AR_D(state.badges.length);
    const stEl = root.querySelector('[data-wl-streak-text]');
    if (stEl) {
      const s = calcStreak();
      stEl.textContent = s > 0 ? `🔥 سلسلتك الحالية: ${streakAr(s, true)}.` : 'ابدأ اليوم سلسلة أيام التدريب.';
    }

    const secCounts = {
      letters: [state.letters.length, 26],
      sounds: [state.sounds.length, 44],
      words: [state.words.length, totalWords],
      rounds: [Math.min(state.roundsCompleted, 10), 10],
    };
    for (const [key, [n, tot]] of Object.entries(secCounts)) {
      if (!tot) continue;
      const bar = root.querySelector(`[data-wl-sec-prog="${key}"] i`);
      if (bar) bar.style.width = `${Math.min(100, Math.round((n / Math.max(1, tot)) * 100))}%`;
      const lbl = root.querySelector(`[data-wl-sec-n="${key}"]`);
      if (lbl) lbl.textContent = `${AR_D(n)} / ${AR_D(tot)}`;
    }

    // Subpage mastery meters
    root.querySelectorAll('[data-wl-meter]').forEach(m => {
      const kind = m.dataset.wlMeter;
      const tot = Number(m.dataset.total || 1);
      const n = kind === 'letters' ? state.letters.length : kind === 'sounds' ? state.sounds.length : state.words.length;
      const pct = Math.min(100, Math.round((n / Math.max(1, tot)) * 100));
      const ring = m.querySelector('.wl-ring');
      if (ring) ring.style.setProperty('--p', String(pct));
      const pEl = m.querySelector('[data-wl-meter-pct]');
      if (pEl) pEl.textContent = `${AR_D(pct)}٪`;
      const nEl = m.querySelector('[data-wl-meter-n]');
      if (nEl) nEl.textContent = AR_D(n);
    });

    // Alphabet & sound card checkmarks
    root.querySelectorAll('[data-wl-letter]').forEach(btn => {
      btn.classList.toggle('is-done', state.letters.includes(btn.dataset.wlLetter));
    });
    root.querySelectorAll('[data-wl-sound]').forEach(btn => {
      btn.classList.toggle('is-done', state.sounds.includes(btn.dataset.wlSound));
    });
  }

  // ---------------- Speed Toggle & Tabs Wiring ----------------
  function initSpeedToggle() {
    const btns = [...root.querySelectorAll('[data-wl-rate]')];
    const apply = () => btns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.wlRate === state.rate)));
    apply();
    btns.forEach(b => b.addEventListener('click', () => {
      state.rate = b.dataset.wlRate === 'slow' ? 'slow' : 'normal';
      saveState();
      apply();
    }));
  }

  function initTabs(onModeChange) {
    const tabs = [...root.querySelectorAll('[data-wl-mode]')];
    const panels = [...root.querySelectorAll('[data-wl-panel]')];
    if (!tabs.length) return;
    function activate(mode) {
      tabs.forEach(t => {
        const on = t.dataset.wlMode === mode;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
      });
      panels.forEach(p => { p.hidden = p.dataset.wlPanel !== mode; });
      stopRecordedAudio();
      try { window.speechSynthesis?.cancel(); } catch {}
      onModeChange?.(mode);
    }
    tabs.forEach(t => t.addEventListener('click', () => activate(t.dataset.wlMode)));
    return activate;
  }

  // ---------------- PAGE 1: LANDING ----------------
  function initLanding() {
    root.querySelectorAll('[data-wl-open-ach]').forEach(b => b.addEventListener('click', openAchievementsModal));
    const dotsHost = root.querySelector('.wl-fc-dots');
    const dots = [...root.querySelectorAll('.wl-fc-dots .wl-dot')];
    const tiles = [...root.querySelectorAll('.wisaa-letter-tile[data-letter]')];
    const artHost = document.getElementById('lab-fc-art');
    const flipCard = document.getElementById('lab-fc-flip-card');
    const flipBtn = document.getElementById('lab-fc-flip');
    const flipLabel = flipBtn?.querySelector('[data-wl-flip-label]');
    const frontFace = document.getElementById('lab-fc-face-front');
    const backFace = document.getElementById('lab-fc-face-back');
    const backWord = document.getElementById('lab-fc-back-word');
    const backAr = document.getElementById('lab-fc-back-ar');
    const backEx = document.getElementById('lab-fc-back-example');
    const backExAr = document.getElementById('lab-fc-back-example-ar');
    const backTip = document.getElementById('lab-fc-back-tip');
    const backGuide = document.getElementById('lab-fc-back-guide');
    const speakBtn = document.getElementById('lab-fc-speak');
    const backSpeakBtn = document.getElementById('lab-fc-back-speak');
    const frontEq = document.getElementById('lab-fc-eq');
    const backEq = document.getElementById('lab-fc-back-eq');

    let isFlipped = false;
    function setFlipped(next) {
      isFlipped = Boolean(next);
      if (flipCard) {
        flipCard.classList.toggle('is-flipped', isFlipped);
        flipCard.dataset.flipped = String(isFlipped);
      }
      if (flipBtn) flipBtn.setAttribute('aria-pressed', String(isFlipped));
      if (flipLabel) flipLabel.textContent = isFlipped ? 'العودة للوجه الأمامي' : 'اقلب البطاقة للمثال والنطق';
      if (frontFace) frontFace.setAttribute('aria-hidden', String(isFlipped));
      if (backFace) backFace.setAttribute('aria-hidden', String(!isFlipped));
    }

    flipBtn?.addEventListener('click', e => {
      e.stopPropagation();
      setFlipped(!isFlipped);
    });
    flipCard?.addEventListener('click', e => {
      if (e.target.closest('button, a')) return;
      setFlipped(!isFlipped);
    });

    let heroEqWatch = null;
    let heroEqHardStop = null;
    function pulseHeroEq(minMs = 1100) {
      const nodes = [frontEq, backEq, speakBtn, backSpeakBtn].filter(Boolean);
      if (!nodes.length) return;
      clearInterval(heroEqWatch);
      clearTimeout(heroEqHardStop);
      nodes.forEach(el => el.classList.add('is-playing'));
      const startedAt = Date.now();
      heroEqWatch = setInterval(() => {
        const elapsed = Date.now() - startedAt;
        const synthBusy = Boolean(window.speechSynthesis?.speaking);
        const audioBusy = Boolean(activeAudioEl && !activeAudioEl.paused);
        if (elapsed >= minMs && !synthBusy && !audioBusy) {
          clearInterval(heroEqWatch);
          nodes.forEach(el => el.classList.remove('is-playing'));
        }
      }, 160);
      heroEqHardStop = setTimeout(() => {
        clearInterval(heroEqWatch);
        nodes.forEach(el => el.classList.remove('is-playing'));
      }, 3400);
    }

    speakBtn?.addEventListener('click', () => pulseHeroEq(1150));
    backSpeakBtn?.addEventListener('click', e => {
      e.stopPropagation();
      const exText = backEx?.textContent?.trim();
      const wordText = backWord?.textContent?.trim() || document.getElementById('lab-fc-word')?.textContent?.trim() || '';
      const phrase = exText || wordText;
      pulseHeroEq(1400);
      if (phrase) {
        speak(phrase, {eqNodes: [frontEq, backEq, speakBtn, backSpeakBtn]});
      }
    });

    const centerDot = idx => {
      const d = dots[idx];
      if (!d || !dotsHost) return;
      const target = d.offsetLeft - (dotsHost.clientWidth - d.offsetWidth) / 2;
      try {
        dotsHost.scrollTo({left: Math.max(0, target), behavior: 'smooth'});
      } catch {
        dotsHost.scrollLeft = Math.max(0, target);
      }
    };

    const syncHeroCard = (scrollDot = false) => {
      const idx = tiles.findIndex(t => t.classList.contains('is-active'));
      const activeTile = idx >= 0 ? tiles[idx] : tiles[0];
      if (idx >= 0) {
        dots.forEach((d, i) => {
          const on = i === idx;
          d.classList.toggle('is-on', on);
          d.setAttribute('aria-current', on ? 'true' : 'false');
        });
        if (scrollDot) centerDot(idx);
      }
      const word = document.getElementById('lab-fc-word')?.textContent?.trim() || activeTile?.dataset.speak || 'Apple';
      if (artHost && word) clearAndAppend(artHost, createWordIllustration(word, '', 68));
      if (activeTile) {
        const ds = activeTile.dataset;
        const dataLetter = (DATA?.letters || []).find(x => x.upper === ds.letter);
        if (backWord) backWord.textContent = ds.speak || word;
        if (backAr) backAr.textContent = ds.meaning || document.getElementById('lab-fc-ar')?.textContent?.trim() || '';
        if (backEx) backEx.textContent = ds.example || `${word} starts with the letter ${ds.letter || ''}.`;
        if (backExAr) backExAr.textContent = ds.exampleAr || ds.meaning || '';
        if (backTip) backTip.textContent = ds.tip || dataLetter?.tipAr || ds.guide || '';
        if (backGuide) backGuide.textContent = ds.guide || dataLetter?.strokeGuide || '';
      }
    };

    dots.forEach((dot, i) => {
      dot.addEventListener('click', () => {
        const targetTile = tiles[i];
        if (!targetTile) return;
        targetTile.click();
        pulseHeroEq(1100);
        setTimeout(() => syncHeroCard(true), 0);
      });
    });

    ['lab-fc-next', 'lab-fc-prev'].forEach(id => {
      document.getElementById(id)?.addEventListener('click', () => setTimeout(() => syncHeroCard(true), 0));
    });
    tiles.forEach(t => t.addEventListener('click', () => {
      pulseHeroEq(1100);
      setTimeout(() => syncHeroCard(true), 0);
    }));
    syncHeroCard(false);
  }

  // ---------------- PAGE 2: ALPHABET ----------------
  function initAlphabet() {
    const letters = DATA.letters || [];
    function openLetterModal(idx) {
      const i = ((idx % letters.length) + letters.length) % letters.length;
      const l = letters[i];
      const exList = h('div', {class: 'wl-ex-list'}, l.examples.map(ex =>
        h('button', {
          type: 'button', class: 'wl-ex-row',
          onclick: () => speak(ex.en, {onPlayed: () => recordLetter(l.upper, 5)}),
        },
        h('span', {class: 'wl-ex-ico', 'aria-hidden': 'true'}, createWordIllustration(ex.en, '', 38)),
        h('div', {style: {flex: '1'}},
          h('div', {class: 'wl-ex-en'}, ex.en),
          h('div', {class: 'wl-ex-ar'}, ex.ar),
        ),
        h('span', {class: 'wl-tag'}, '🔊 استمع')),
      ));
      openModal([
        h('div', {class: 'wl-modal-head wl-modal-head--color', style: {'--mc': l.color}},
          h('div', {style: {display: 'flex', alignItems: 'center', gap: '12px'}},
            h('span', {dir: 'ltr', style: {fontSize: '2.2rem', fontWeight: '900', color: l.color, lineHeight: '1'}}, `${l.upper}${l.lower}`),
            h('div', {},
              h('h2', {}, `الحرف ${l.upper}`),
              h('div', {class: 'wl-muted'},
                'اسم الحرف: ', h('span', {dir: 'ltr'}, `/${l.nameIpa}/`),
                l.nameIpaUS ? [' · أمريكي: ', h('span', {dir: 'ltr'}, `/${l.nameIpaUS}/`)] : null,
                ' · الصوت: ', h('span', {dir: 'ltr'}, `/${l.sound}/`),
              ),
            ),
          ),
          h('button', {type: 'button', class: 'wl-modal-close', 'aria-label': 'إغلاق', onclick: closeModal}, '×'),
        ),
        h('div', {class: 'wl-modal-body'},
          h('div', {class: 'wl-stage-actions'},
            h('button', {
              type: 'button', class: 'wl-btn wl-btn--main',
              onclick: () => speak(l.upper, {clipId: letterClipId(l.upper), onPlayed: () => recordLetter(l.upper, 5)}),
            }, '🔊 استمع لاسم الحرف'),
            h('button', {
              type: 'button', class: 'wl-btn wl-btn--ghost',
              onclick: () => speak(l.examples[0]?.en || l.word, {clipId: wordClipId(l.examples[0]?.en || l.word), onPlayed: () => recordLetter(l.upper, 5)}),
            }, `🔊 ${l.examples[0]?.en || l.word}`),
            h('button', {
              type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm',
              onclick: () => openRecordingStudio(letterClipId(l.upper)),
            }, '🎙️ سجّل بصوتك'),
          ),
          exList,
          h('div', {class: 'wl-tip-box'}, h('strong', {}, 'نصيحة النطق: '), l.tipAr),
          h('div', {class: 'wl-tip-box'}, h('strong', {}, 'طريقة الكتابة: '), l.strokeGuide),
        ),
        h('div', {class: 'wl-modal-foot'},
          h('button', {type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm', onclick: () => openLetterModal(i - 1)}, '→ السابق'),
          h('span', {class: 'wl-muted', dir: 'ltr'}, `${i + 1} / ${letters.length}`),
          h('button', {type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm', onclick: () => openLetterModal(i + 1)}, 'التالي ←'),
        ),
      ], {
        label: `الحرف ${l.upper}`,
        onKey: e => {
          if (e.key === 'ArrowRight') openLetterModal(i - 1);
          if (e.key === 'ArrowLeft') openLetterModal(i + 1);
        },
      });
    }

    root.querySelectorAll('[data-wl-letter]').forEach((btn, idx) => {
      const pic = btn.querySelector('.wl-lcard-pic');
      const artWord = btn.dataset.wlArtWord || letters[idx]?.examples?.[0]?.en || letters[idx]?.word || '';
      if (pic && artWord) clearAndAppend(pic, createWordIllustration(artWord, '', 52));
      btn.addEventListener('click', () => openLetterModal(idx));
    });

    const mounted = {};
    initTabs(mode => {
      if (mode === 'listen' && !mounted.listen) { mounted.listen = true; mountAlphaListen(); }
      if (mode === 'trace' && !mounted.trace) { mounted.trace = true; mountAlphaTrace(); }
      if (mode === 'check' && !mounted.check) { mounted.check = true; mountAlphaCheck(); }
      if (mode === 'find' && !mounted.find) { mounted.find = true; mountAlphaFind(); }
      if (mode === 'match' && !mounted.match) { mounted.match = true; mountAlphaMatch(); }
    });

    function mountAlphaListen() {
      const host = root.querySelector('[data-wl-mount="listen"]');
      let idx = 0, autoNext = false;
      function draw() {
        const l = letters[idx];
        const ex = l.examples[0] || {en: l.word, ar: l.meaningAr, emoji: '🔤'};
        const playIt = () => speak(`${l.upper}. ${ex.en}`, {
          onPlayed: () => {
            recordLetter(l.upper, 5);
            if (autoNext) { idx = (idx + 1) % letters.length; draw(); }
          },
        });
        clearAndAppend(host, h('div', {class: 'wl-stage'},
          h('div', {class: 'wl-stage-top'},
            h('span', {class: 'wl-tag', dir: 'ltr'}, `${idx + 1} / ${letters.length}`),
            h('button', {
              type: 'button', class: 'wl-toggle', 'aria-pressed': String(autoNext),
              onclick: () => { autoNext = !autoNext; draw(); },
            }, autoNext ? '⏭ الانتقال التلقائي: مفعّل' : '⏭ انتقال تلقائي بعد الاستماع'),
          ),
          h('div', {class: 'wl-stage-card'},
            h('div', {class: 'wl-big-glyph', style: {color: l.color}}, `${l.upper}${l.lower}`),
            h('div', {class: 'wl-stage-art', 'aria-hidden': 'true'}, createWordIllustration(ex.en, '', 72)),
            h('div', {class: 'wl-big-word'}, ex.en),
            h('div', {class: 'wl-big-ipa'}, `/${l.nameIpa}/ · /${l.sound}/`),
            h('div', {class: 'wl-big-ar'}, ex.ar),
            h('p', {class: 'wl-muted'}, l.tipAr),
          ),
          h('div', {class: 'wl-stage-actions'},
            h('button', {type: 'button', class: 'wl-btn wl-btn--ghost', onclick: () => { idx = (idx - 1 + letters.length) % letters.length; draw(); }}, '→ السابق'),
            h('button', {type: 'button', class: 'wl-btn wl-btn--main', onclick: playIt}, '🔊 استمع وكرّر'),
            h('button', {type: 'button', class: 'wl-btn wl-btn--ghost', onclick: () => { idx = (idx + 1) % letters.length; draw(); }}, 'التالي ←'),
          ),
        ));
      }
      draw();
    }

    function mountAlphaTrace() {
      const host = root.querySelector('[data-wl-mount="trace"]');
      let idx = 0, useLower = false;
      function draw() {
        const l = letters[idx];
        const ch = useLower ? l.lower : l.upper;
        let drawnDist = 0, drawing = false, lastPt = null;
        const canvas = h('canvas', {class: 'wl-trace-canvas', width: 520, height: 240, 'aria-label': `لوحة تتبع الحرف ${ch}`});
        const fb = h('div', {class: 'wl-feedback wl-feedback--info'}, `تتبّع شكل الحرف ${ch} فوق الخط الباهت، ثم اضغط «اعتماد التتبّع».`);

        function resetCanvas() {
          drawnDist = 0;
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          // Writing guide lines
          ctx.save();
          ctx.strokeStyle = 'rgba(11, 93, 75, 0.24)';
          ctx.lineWidth = 1.5;
          [48, 120, 192].forEach((y, li) => {
            ctx.setLineDash(li === 1 ? [8, 8] : []);
            ctx.beginPath(); ctx.moveTo(24, y); ctx.lineTo(canvas.width - 24, y); ctx.stroke();
          });
          ctx.setLineDash([]);
          ctx.font = '900 175px ui-sans-serif, system-ui, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = 'rgba(11, 93, 75, 0.14)';
          ctx.fillText(ch, canvas.width / 2, 126);
          ctx.restore();
        }
        resetCanvas();

        const pt = e => {
          const r = canvas.getBoundingClientRect();
          return {x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height};
        };
        canvas.addEventListener('pointerdown', e => {
          drawing = true; canvas.setPointerCapture(e.pointerId);
          lastPt = pt(e);
          const ctx = canvas.getContext('2d');
          ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = l.color;
          ctx.beginPath(); ctx.moveTo(lastPt.x, lastPt.y);
        });
        canvas.addEventListener('pointermove', e => {
          if (!drawing) return;
          const p = pt(e);
          if (lastPt) drawnDist += Math.hypot(p.x - lastPt.x, p.y - lastPt.y);
          lastPt = p;
          const ctx = canvas.getContext('2d');
          ctx.lineTo(p.x, p.y); ctx.stroke();
        });
        canvas.addEventListener('pointerup', () => { drawing = false; lastPt = null; });

        clearAndAppend(host, h('div', {class: 'wl-stage'},
          h('div', {class: 'wl-strip'}, letters.map((it, i) =>
            h('button', {
              type: 'button',
              class: (i === idx ? 'is-on' : '') + (state.traced.includes(it.upper) ? ' is-done' : ''),
              onclick: () => { idx = i; draw(); },
            }, it.upper),
          )),
          h('div', {class: 'wl-stage-top'},
            h('strong', {}, `اكتب الحرف ${l.upper}${l.lower}`),
            h('div', {class: 'wl-view-seg'},
              h('button', {type: 'button', 'aria-pressed': String(!useLower), onclick: () => { useLower = false; draw(); }}, `كبير (${l.upper})`),
              h('button', {type: 'button', 'aria-pressed': String(useLower), onclick: () => { useLower = true; draw(); }}, `صغير (${l.lower})`),
            ),
          ),
          h('p', {class: 'wl-muted'}, `طريقة الكتابة: ${l.strokeGuide}`),
          canvas,
          fb,
          h('div', {class: 'wl-stage-actions'},
            h('button', {type: 'button', class: 'wl-btn wl-btn--ghost', onclick: () => speak(l.upper)}, '🔊 استمع'),
            h('button', {type: 'button', class: 'wl-btn wl-btn--ghost', onclick: () => { resetCanvas(); fb.className = 'wl-feedback wl-feedback--info'; fb.textContent = 'تم مسح اللوحة؛ ابدأ التتبّع من جديد.'; }}, 'مسح اللوحة'),
            h('button', {
              type: 'button', class: 'wl-btn wl-btn--main',
              onclick: () => {
                if (drawnDist < 60) {
                  fb.className = 'wl-feedback wl-feedback--bad';
                  fb.textContent = 'ارسم خطوط الحرف على اللوحة أولًا قبل الاعتماد.';
                  return;
                }
                if (!state.traced.includes(l.upper)) state.traced.push(l.upper);
                commitProgress(8);
                if (state.gameSfx) playSfx('correct');
                fb.className = 'wl-feedback wl-feedback--ok';
                fb.textContent = `أحسنت! تم تسجيل تتبّع الحرف ${l.upper} (${state.traced.length} / 26).`;
              },
            }, '✓ اعتماد التتبّع'),
          ),
        ));
      }
      draw();
    }

    function mountAlphaCheck() {
      const host = root.querySelector('[data-wl-mount="check"]');
      let order = shuffle(letters), idx = 0, revealed = false;
      function draw() {
        const l = order[idx];
        const ex = l.examples[0] || {en: l.word, ar: l.meaningAr, emoji: '🔤'};
        clearAndAppend(host, h('div', {class: 'wl-stage'},
          h('div', {class: 'wl-stage-top'},
            h('span', {class: 'wl-tag'}, 'اقرأ الحرف والكلمة بصوتك ثم تحقّق'),
            h('span', {class: 'wl-tag', dir: 'ltr'}, `${idx + 1} / ${order.length}`),
          ),
          h('div', {class: 'wl-stage-card'},
            h('div', {class: 'wl-big-glyph', style: {color: l.color}}, `${l.upper}${l.lower}`),
            h('div', {class: 'wl-big-word'}, ex.en),
            revealed ? h('div', {class: 'wl-big-ipa'}, `الاسم /${l.nameIpa}/ · الصوت /${l.sound}/`) : null,
            revealed ? h('div', {class: 'wl-big-ar'}, `${ex.emoji} ${ex.ar}`) : h('p', {class: 'wl-muted'}, 'انطق الحرف والكلمة أولًا، ثم اضغط للتحقّق.'),
          ),
          h('div', {class: 'wl-stage-actions'},
            !revealed
              ? h('button', {
                type: 'button', class: 'wl-btn wl-btn--main',
                onclick: () => { revealed = true; draw(); speak(`${l.upper}. ${ex.en}`); },
              }, '🔊 اكشف واستمع للتحقّق')
              : [
                h('button', {type: 'button', class: 'wl-btn wl-btn--ghost', onclick: () => speak(`${l.upper}. ${ex.en}`)}, '🔊 أعد الاستماع'),
                h('button', {
                  type: 'button', class: 'wl-btn wl-btn--ok',
                  onclick: () => {
                    state.checkCorrect++;
                    recordLetter(l.upper, 6);
                    if (state.gameSfx) playSfx('correct');
                    idx = (idx + 1) % order.length; revealed = false; draw();
                  },
                }, '✓ قرأتها صحيحًا'),
                h('button', {
                  type: 'button', class: 'wl-btn wl-btn--ghost',
                  onclick: () => { idx = (idx + 1) % order.length; revealed = false; draw(); },
                }, '↻ أحتاج مراجعة'),
              ],
          ),
        ));
      }
      draw();
    }

    function mountAlphaFind() {
      const host = root.querySelector('[data-wl-mount="find"]');
      let score = 0, streak = 0, target = null, options = [], answered = false, picked = null;
      function nextQ() {
        target = letters[Math.floor(Math.random() * letters.length)];
        const pool = shuffle(letters.filter(x => x.upper !== target.upper)).slice(0, 3);
        options = shuffle([target, ...pool]);
        answered = false; picked = null;
        draw();
      }
      function draw() {
        const ex = target.examples[0] || {en: target.word, ar: target.meaningAr, emoji: '🔤'};
        const voiceOk = hasEnglishVoice();
        clearAndAppend(host, h('div', {class: 'wl-stage'},
          h('div', {class: 'wl-stage-top'},
            h('span', {class: 'wl-tag'}, `الإجابات الصحيحة: ${score}`),
            h('span', {class: 'wl-tag'}, `🔥 متتالية: ${streak}`),
          ),
          h('div', {class: 'wl-stage-card'},
            h('p', {class: 'wl-muted'}, voiceOk ? 'استمع إلى الحرف وكلمته، ثم اختر الحرف الصحيح:' : 'اختر الحرف الذي تبدأ به هذه الكلمة (لا يتوفر صوت إنجليزي على هذا الجهاز):'),
            h('div', {class: 'wl-stage-art', 'aria-hidden': 'true'}, createWordIllustration(ex.en, '', 72)),
            voiceOk
              ? h('button', {type: 'button', class: 'wl-btn wl-btn--main', onclick: () => speak(`${target.upper}. ${ex.en}`)}, '🔊 استمع إلى الحرف')
              : h('div', {class: 'wl-big-ar'}, `${ex.ar} — (${ex.en.slice(1).padStart(ex.en.length, '_')})`),
          ),
          h('div', {class: 'wl-choices', dir: 'ltr'}, options.map(opt => {
            const cls = ['wl-choice'];
            if (answered) {
              if (opt.upper === target.upper) cls.push('is-ok');
              else if (picked === opt.upper) cls.push('is-bad');
            }
            return h('button', {
              type: 'button', class: cls.join(' '), disabled: answered,
              onclick: () => {
                answered = true; picked = opt.upper;
                if (opt.upper === target.upper) {
                  score++; streak++;
                  state.findCorrect++;
                  recordLetter(target.upper, 6);
                  if (state.gameSfx) playSfx('correct');
                } else {
                  streak = 0;
                  if (state.gameSfx) playSfx('wrong');
                }
                draw();
              },
            }, `${opt.upper}${opt.lower}`);
          })),
          answered ? h('div', {class: 'wl-feedback ' + (picked === target.upper ? 'wl-feedback--ok' : 'wl-feedback--bad')},
            picked === target.upper ? `أحسنت! الحرف هو ${target.upper}${target.lower} كما في ${ex.en} (${ex.ar}).` : `الإجابة الصحيحة هي ${target.upper}${target.lower} كما في ${ex.en} (${ex.ar}).`,
          ) : null,
          answered ? h('div', {class: 'wl-stage-actions'},
            h('button', {type: 'button', class: 'wl-btn wl-btn--main', onclick: nextQ}, 'السؤال التالي ←'),
          ) : null,
        ));
      }
      nextQ();
    }

    function mountAlphaMatch() {
      const host = root.querySelector('[data-wl-mount="match"]');
      let uppers = [], lowers = [], matched = new Set(), selU = null, selL = null, wrongPair = null, mistakes = 0, done = false;
      function startRound() {
        const pick = shuffle(letters).slice(0, 6);
        uppers = shuffle(pick);
        lowers = shuffle(pick);
        matched = new Set();
        selU = null; selL = null; wrongPair = null; mistakes = 0; done = false;
        draw();
      }
      function checkPair() {
        if (!selU || !selL) return;
        if (selU === selL) {
          matched.add(selU);
          if (state.gameSfx) playSfx('correct');
          selU = null; selL = null;
          if (matched.size === uppers.length) {
            done = true;
            state.matchedRounds++;
            commitProgress(15);
            if (state.gameSfx) playSfx('win');
          }
          draw();
        } else {
          mistakes++;
          wrongPair = [selU, selL];
          if (state.gameSfx) playSfx('wrong');
          draw();
          setTimeout(() => { wrongPair = null; selU = null; selL = null; draw(); }, 450);
        }
      }
      function draw() {
        clearAndAppend(host, h('div', {class: 'wl-stage'},
          h('div', {class: 'wl-stage-top'},
            h('strong', {}, 'طابق كل حرف كبير بالحرف الصغير المقابل له'),
            h('span', {class: 'wl-tag'}, `المطابقات: ${AR_D(matched.size)} / ${AR_D(uppers.length)} · الأخطاء: ${AR_D(mistakes)}`),
          ),
          done ? h('div', {class: 'wl-feedback wl-feedback--ok'}, `🎉 رائع! أكملت جولة المطابقة بنجاح (${mistakes === 0 ? 'بلا أي خطأ' : `${mistakes} أخطاء`}).`) : null,
          h('div', {class: 'wl-match-board'},
            h('div', {class: 'wl-match-col'}, uppers.map(l => {
              const isOk = matched.has(l.upper);
              const isBad = wrongPair && wrongPair[0] === l.upper;
              const isSel = selU === l.upper;
              return h('button', {
                type: 'button', disabled: isOk,
                class: 'wl-match-tile' + (isOk ? ' is-ok' : isBad ? ' is-bad' : isSel ? ' is-sel' : ''),
                onclick: () => { if (wrongPair) return; selU = l.upper; checkPair(); draw(); },
              }, l.upper);
            })),
            h('div', {class: 'wl-match-col'}, lowers.map(l => {
              const isOk = matched.has(l.upper);
              const isBad = wrongPair && wrongPair[1] === l.upper;
              const isSel = selL === l.upper;
              return h('button', {
                type: 'button', disabled: isOk,
                class: 'wl-match-tile' + (isOk ? ' is-ok' : isBad ? ' is-bad' : isSel ? ' is-sel' : ''),
                onclick: () => { if (wrongPair) return; selL = l.upper; checkPair(); draw(); },
              }, l.lower);
            })),
          ),
          h('div', {class: 'wl-stage-actions'},
            h('button', {type: 'button', class: 'wl-btn wl-btn--main', onclick: startRound}, done ? 'جولة مطابقة جديدة' : 'تبديل الحروف'),
          ),
        ));
      }
      startRound();
    }
  }

  // ---------------- PAGE 3: SOUNDS (44 PHONEMES) ----------------
  function initSounds() {
    const phonemes = DATA.phonemes || [];
    const groups = DATA.phonemeGroups || [];
    const pairs = DATA.pairs || [];
    const groupTone = id => groups.find(g => g.id === id)?.tone || '#1d4ed8';
    let quizFilterIpa = null;
    let refreshSoundQuiz = null;
    const mounted = {};
    const normIpa = s => String(s || '').replace(/[:ː]/g, ':').trim();
    const pairsForIpa = ipa => pairs.filter(pr => Array.isArray(pr.ipa) && pr.ipa.some(x => normIpa(x) === normIpa(ipa)));

    function openSoundModal(idx) {
      const i = ((idx % phonemes.length) + phonemes.length) % phonemes.length;
      const p = phonemes[i];
      const tone = groupTone(p.group);
      const matchedPairs = pairsForIpa(p.ipa);
      const primaryWord = p.ex[0]?.en || '';
      openModal([
        h('div', {class: 'wl-modal-head wl-modal-head--color', style: {'--mc': tone}},
          h('div', {style: {display: 'flex', alignItems: 'center', gap: '12px'}},
            h('span', {dir: 'ltr', style: {fontSize: '2.1rem', fontWeight: '900', color: tone}}, `/${p.ipa}/`),
            h('div', {},
              h('h2', {}, p.arEq ? `المقابل العربي الأقرب: «${p.arEq}»` : 'صوت إنجليزي مميّز'),
              p.ipaUS ? h('div', {class: 'wl-muted', dir: 'ltr'}, `US: /${p.ipaUS}/`) : null,
            ),
          ),
          h('button', {type: 'button', class: 'wl-modal-close', 'aria-label': 'إغلاق', onclick: closeModal}, '×'),
        ),
        h('div', {class: 'wl-modal-body'},
          h('div', {},
            h('strong', {style: {display: 'block', marginBottom: '8px'}}, 'طرق كتابته الشائعة:'),
            h('div', {class: 'wl-spell-chips'}, p.spellings.map(sp => h('span', {}, sp))),
          ),
          h('div', {class: 'wl-ex-list'}, p.ex.map(ex =>
            h('button', {
              type: 'button', class: 'wl-ex-row', style: {'--mc': tone},
              onclick: () => speak(ex.en, {onPlayed: () => recordSound(p.id, 5)}),
            },
            h('span', {class: 'wl-ex-ico', 'aria-hidden': 'true'}, '🔊'),
            h('div', {style: {flex: '1'}},
              h('div', {class: 'wl-ex-en'}, hlNodes(ex.en, ex.hl)),
              h('div', {class: 'wl-ex-ar'}, ex.ar),
            ),
            h('span', {class: 'wl-tag'}, 'استمع')),
          )),
          h('div', {class: 'wl-stage-actions', style: {justifyContent: 'flex-start'}},
            primaryWord ? h('button', {
              type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm', 'data-wl-slow-example': '1',
              onclick: () => speak(primaryWord, {clipId: wordClipId(primaryWord), rate: 'slow', onPlayed: () => recordSound(p.id, 5)}),
            }, `🐢 استمع ببطء (${primaryWord})`) : null,
            h('button', {
              type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm',
              onclick: () => openRecordingStudio(soundClipId(p.id)),
            }, '🎙️ سجّل بصوتك'),
            matchedPairs.length ? h('button', {
              type: 'button', class: 'wl-btn wl-btn--main wl-btn--sm', 'data-wl-practice-pair': p.ipa,
              onclick: () => {
                quizFilterIpa = p.ipa;
                const alreadyMounted = Boolean(mounted.quiz);
                closeModal();
                const tab = root.querySelector('#wl-tab-quiz');
                tab?.click();
                if (alreadyMounted) refreshSoundQuiz?.();
                const quizHost = root.querySelector('[data-wl-mount="quiz"]');
                (quizHost?.querySelector('button') || tab)?.focus?.();
              },
            }, '👂 تدرّب على الفرق') : null,
          ),
          h('div', {class: 'wl-tip-box'}, h('strong', {}, 'كيف تنطقه: '), p.tipAr),
        ),
        h('div', {class: 'wl-modal-foot'},
          h('button', {type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm', onclick: () => openSoundModal(i - 1)}, '→ السابق'),
          h('span', {class: 'wl-muted', dir: 'ltr'}, `${i + 1} / ${phonemes.length}`),
          h('button', {type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm', onclick: () => openSoundModal(i + 1)}, 'التالي ←'),
        ),
      ], {
        label: `الصوت /${p.ipa}/`,
        onKey: e => {
          if (e.key === 'ArrowRight') openSoundModal(i - 1);
          if (e.key === 'ArrowLeft') openSoundModal(i + 1);
        },
      });
    }

    root.querySelectorAll('[data-wl-sound]').forEach(btn => {
      const idx = phonemes.findIndex(p => p.id === btn.dataset.wlSound);
      if (idx >= 0) btn.addEventListener('click', () => openSoundModal(idx));
    });

    initTabs(mode => {
      if (mode === 'listen' && !mounted.listen) { mounted.listen = true; mountSoundListen(); }
      if (mode === 'quiz' && !mounted.quiz) { mounted.quiz = true; mountSoundQuiz(); }
      if (mode === 'check' && !mounted.check) { mounted.check = true; mountSoundCheck(); }
    });

    function mountSoundListen() {
      const host = root.querySelector('[data-wl-mount="listen"]');
      let grp = 'all', idx = 0;
      const list = () => grp === 'all' ? phonemes : phonemes.filter(p => p.group === grp);
      function draw() {
        const items = list();
        if (idx >= items.length) idx = 0;
        const p = items[idx];
        const tone = groupTone(p.group);
        clearAndAppend(host, h('div', {class: 'wl-stage'},
          h('div', {class: 'wl-stage-top'},
            h('div', {class: 'wisaa-chips'}, [
              h('button', {type: 'button', class: grp === 'all' ? 'is-on' : '', onclick: () => { grp = 'all'; idx = 0; draw(); }}, 'الكل (44)'),
              ...groups.map(g => h('button', {type: 'button', class: grp === g.id ? 'is-on' : '', onclick: () => { grp = g.id; idx = 0; draw(); }}, g.ar)),
            ]),
            h('span', {class: 'wl-tag', dir: 'ltr'}, `${idx + 1} / ${items.length}`),
          ),
          h('div', {class: 'wl-stage-card', style: {'--mc': tone}},
            h('div', {class: 'wl-big-glyph', style: {color: tone}}, `/${p.ipa}/`),
            p.arEq ? h('span', {class: 'wl-tag'}, `الأقرب بالعربية: ${p.arEq}`) : null,
            h('div', {class: 'wl-stage-actions'}, p.ex.map(ex =>
              h('button', {
                type: 'button', class: 'wl-btn wl-btn--ghost',
                onclick: () => speak(ex.en, {onPlayed: () => recordSound(p.id, 5)}),
              }, '🔊 ', h('span', {dir: 'ltr'}, hlNodes(ex.en, ex.hl)), ` (${ex.ar})`),
            )),
            h('p', {class: 'wl-muted'}, p.tipAr),
          ),
          h('div', {class: 'wl-stage-actions'},
            h('button', {type: 'button', class: 'wl-btn wl-btn--ghost', onclick: () => { idx = (idx - 1 + items.length) % items.length; draw(); }}, '→ السابق'),
            h('button', {type: 'button', class: 'wl-btn wl-btn--main', onclick: () => speak(p.ex.map(x => x.en).join(', '), {onPlayed: () => recordSound(p.id, 5)})}, '🔊 استمع للأمثلة الثلاثة'),
            h('button', {type: 'button', class: 'wl-btn wl-btn--ghost', onclick: () => { idx = (idx + 1) % items.length; draw(); }}, 'التالي ←'),
          ),
        ));
      }
      draw();
    }

    function mountSoundQuiz() {
      const host = root.querySelector('[data-wl-mount="quiz"]');
      let score = 0, pair = null, targetSide = 'a', answered = false, picked = null, audioHeard = false;
      function activePool() {
        if (quizFilterIpa) {
          const filtered = pairsForIpa(quizFilterIpa);
          if (filtered.length) return filtered;
        }
        return pairs;
      }
      function nextPair() {
        const pool = activePool();
        pair = pool[Math.floor(Math.random() * pool.length)];
        targetSide = Math.random() < 0.5 ? 'a' : 'b';
        answered = false; picked = null; audioHeard = false;
        draw();
      }
      refreshSoundQuiz = nextPair;
      function draw() {
        const target = pair[targetSide];
        const voiceOk = hasEnglishVoice(target.en, wordClipId(target.en));
        clearAndAppend(host, h('div', {class: 'wl-stage'},
          h('div', {class: 'wl-stage-top'},
            h('strong', {}, quizFilterIpa ? `تدريب الفرق للصوت /${quizFilterIpa}/` : 'أي كلمة سمعت؟ (الأزواج المتقاربة)'),
            quizFilterIpa ? h('button', {type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm', onclick: () => { quizFilterIpa = null; nextPair(); }}, 'عرض كل الأزواج') : null,
            h('span', {class: 'wl-tag'}, `الأزواج المتقَنة: ${AR_D(state.pairsMastered.length)} / ${AR_D(pairs.length)} · النقاط: ${AR_D(score)}`),
          ),
          h('div', {class: 'wl-stage-card'},
            h('p', {class: 'wl-muted', dir: 'ltr'}, `/${pair.ipa[0]}/  vs  /${pair.ipa[1]}/`),
            voiceOk
              ? h('button', {
                type: 'button', class: 'wl-btn wl-btn--main',
                onclick: () => speak(target.en, {onPlayed: () => { audioHeard = true; }}),
              }, '🔊 استمع إلى الكلمة')
              : h('div', {class: 'wl-feedback wl-feedback--bad'}, 'لا يتوفر صوت إنجليزي مثبّت على هذا الجهاز؛ اختبار «أي كلمة سمعت؟» يتطلب تشغيلًا صوتيًا فعليًا ولن يُحتسب دون صوت.'),
            h('p', {class: 'wl-muted'}, 'استمع جيدًا للفرق الصوتي ثم اختر الكلمة التي سمعتها.'),
          ),
          h('div', {class: 'wl-choices', dir: 'ltr'}, ['a', 'b'].map(side => {
            const w = pair[side];
            const cls = ['wl-choice'];
            if (answered) {
              if (side === targetSide) cls.push('is-ok');
              else if (side === picked) cls.push('is-bad');
            }
            return h('button', {
              type: 'button', class: cls.join(' '), disabled: answered || !voiceOk,
              onclick: () => {
                answered = true; picked = side;
                if (side === targetSide) {
                  score++;
                  if (audioHeard) {
                    if (!state.pairsMastered.includes(pair.id)) state.pairsMastered.push(pair.id);
                    commitProgress(8);
                  }
                  if (state.gameSfx) playSfx('correct');
                } else if (state.gameSfx) playSfx('wrong');
                draw();
              },
            },
            h('span', {style: {fontSize: '1.35rem'}}, w.en),
            h('small', {class: 'wl-muted', dir: 'rtl'}, answered ? `${w.ar} (/${pair.ipa[side === 'a' ? 0 : 1]}/)` : w.ar));
          })),
          answered ? h('div', {class: 'wl-feedback ' + (picked === targetSide ? 'wl-feedback--ok' : 'wl-feedback--bad')},
            picked === targetSide
              ? (audioHeard ? `أحسنت! الكلمة كانت ${target.en} (${target.ar}).` : `اخترت ${target.en} — اضغط «استمع إلى الكلمة» أولًا لتُسجَّل ضمن الأزواج المتقَنة.`)
              : `الكلمة كانت ${target.en} (${target.ar}). استمع للكلمتين للمقارنة.`,
          ) : null,
          answered ? h('div', {class: 'wl-stage-actions'},
            h('button', {type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm', onclick: () => speak(`${pair.a.en}. ${pair.b.en}`)}, `🔊 قارن: ${pair.a.en} ↔ ${pair.b.en}`),
            h('button', {type: 'button', class: 'wl-btn wl-btn--main', onclick: nextPair}, 'الزوج التالي ←'),
          ) : null,
        ));
      }
      nextPair();
    }

    function mountSoundCheck() {
      const host = root.querySelector('[data-wl-mount="check"]');
      let order = shuffle(phonemes), idx = 0, revealed = false;
      function draw() {
        const p = order[idx];
        const tone = groupTone(p.group);
        clearAndAppend(host, h('div', {class: 'wl-stage'},
          h('div', {class: 'wl-stage-top'},
            h('span', {class: 'wl-tag'}, 'اقرأ الصوت والمثال ثم تحقّق'),
            h('span', {class: 'wl-tag', dir: 'ltr'}, `${idx + 1} / ${order.length}`),
          ),
          h('div', {class: 'wl-stage-card', style: {'--mc': tone}},
            h('div', {class: 'wl-big-glyph', style: {color: tone}}, `/${p.ipa}/`),
            h('div', {class: 'wl-big-word'}, hlNodes(p.ex[0].en, p.ex[0].hl)),
            revealed ? h('div', {class: 'wl-big-ar'}, p.ex.map(e => `${e.en} (${e.ar})`).join(' · ')) : h('p', {class: 'wl-muted'}, 'انطق الكلمة بصوتك أولًا ثم اضغط للتحقّق.'),
            revealed ? h('p', {class: 'wl-muted'}, p.tipAr) : null,
          ),
          h('div', {class: 'wl-stage-actions'},
            !revealed
              ? h('button', {
                type: 'button', class: 'wl-btn wl-btn--main',
                onclick: () => { revealed = true; draw(); speak(p.ex[0].en); },
              }, '🔊 اكشف واستمع للتحقّق')
              : [
                h('button', {type: 'button', class: 'wl-btn wl-btn--ghost', onclick: () => speak(p.ex[0].en)}, '🔊 أعد الاستماع'),
                h('button', {
                  type: 'button', class: 'wl-btn wl-btn--ok',
                  onclick: () => {
                    state.checkCorrect++;
                    recordSound(p.id, 6);
                    if (state.gameSfx) playSfx('correct');
                    idx = (idx + 1) % order.length; revealed = false; draw();
                  },
                }, '✓ قرأتها صحيحًا'),
                h('button', {
                  type: 'button', class: 'wl-btn wl-btn--ghost',
                  onclick: () => { idx = (idx + 1) % order.length; revealed = false; draw(); },
                }, '↻ أحتاج مراجعة'),
              ],
          ),
        ));
      }
      draw();
    }
  }

  // ---------------- PAGE 4: WORDS (CORE WORDS, TOPICS, BOOKS) ----------------
  function initWords() {
    const words = DATA.words || [];
    const topics = DATA.topics || [];
    const books = DATA.books || [];
    const posLabels = DATA.pos || {};
    const sz = DATA.levelSize || 50;
    const levelCount = Math.ceil(words.length / sz);
    const levelWords = n => words.slice((n - 1) * sz, n * sz);

    let subMode = 'levels'; // 'levels' | 'topics' | 'books'
    let activeCollection = null; // {title, backLabel, items, disclaimer?}
    let seqRunId = 0;
    let playingKey = null;

    function stopSeq() {
      seqRunId++;
      playingKey = null;
      stopRecordedAudio();
      try { window.speechSynthesis?.cancel(); } catch {}
      root.querySelectorAll('.is-playing').forEach(n => n.classList.remove('is-playing'));
    }

    function wordDoneKey(w) {
      return w.id !== undefined ? w.id : `book:${w.en.toLowerCase()}`;
    }

    function renderWordCollection(host, col) {
      const doneCount = () => col.items.filter(w => state.words.includes(wordDoneKey(w))).length;
      const statEl = h('span', {class: 'wl-wbar-stat'}, `سمعت ${AR_D(doneCount())} من ${AR_D(col.items.length)}`);
      const seqBtn = h('button', {type: 'button', class: 'wl-btn wl-btn--main wl-btn--sm'}, '▶ استمع للكلمات');
      const gridHost = h('div');
      let running = false;

      function updateStat() {
        statEl.textContent = `سمعت ${AR_D(doneCount())} من ${AR_D(col.items.length)}`;
      }

      function renderItemsBlock(list) {
        if (state.wordsView === 'list') {
          return h('div', {class: 'wl-word-list'}, list.map(w => {
            const key = wordDoneKey(w);
            const done = state.words.includes(key);
            const hasHumanRec = hasRecordedAudio(w.en, wordClipId(w.en));
            const row = h('button', {
              type: 'button',
              class: 'wl-wrow' + (done ? ' is-done' : '') + (playingKey === key ? ' is-playing' : ''),
              dataset: {wlWkey: String(key)},
              onclick: () => {
                stopSeq(); running = false; seqBtn.textContent = '▶ استمع للكلمات';
                row.classList.add('is-playing');
                speak(w.en, {
                  clipId: wordClipId(w.en),
                  onPlayed: () => {
                    row.classList.remove('is-playing');
                    row.classList.add('is-done');
                    const p = row.querySelector('.wl-wrow-play');
                    if (p) p.textContent = '✓';
                    recordWord(key, 3);
                    updateStat();
                  },
                  onFail: () => row.classList.remove('is-playing'),
                });
              },
            },
            h('span', {class: 'wl-wrow-play', 'aria-hidden': 'true'}, done ? '✓' : '▶'),
            h('span', {class: 'wl-wrow-main'},
              h('strong', {}, w.en),
              w.ipa ? h('span', {class: 'wl-wcard-ipa'}, `/${w.ipa}/`) : null,
              hasHumanRec ? h('span', {class: 'wa-has-rec-dot', title: 'تسجيل بشري معتمد'}, '🎙️ بشري') : null,
            ),
            h('span', {class: `wl-pos wl-pos--${posGroup(w.pos)}`}, posLabels[w.pos] || w.pos || 'كلمة'),
            h('span', {class: 'wl-wrow-ar'}, (w.emoji ? `${w.emoji} ` : '') + w.ar));
            return row;
          }));
        }
        return h('div', {class: 'wl-word-grid'}, list.map(w => {
          const key = wordDoneKey(w);
          const done = state.words.includes(key);
          const hasHumanRec = hasRecordedAudio(w.en, wordClipId(w.en));
          const card = h('button', {
            type: 'button',
            class: 'wl-wcard' + (done ? ' is-done' : '') + (playingKey === key ? ' is-playing' : ''),
            dataset: {wlWkey: String(key)},
            onclick: () => {
              stopSeq(); running = false; seqBtn.textContent = '▶ استمع للكلمات';
              card.classList.add('is-playing');
              speak(w.en, {
                clipId: wordClipId(w.en),
                onPlayed: () => {
                  card.classList.remove('is-playing');
                  card.classList.add('is-done');
                  const p = card.querySelector('.wl-wcard-play');
                  if (p) p.textContent = '✓';
                  recordWord(key, 3);
                  updateStat();
                },
                onFail: () => card.classList.remove('is-playing'),
              });
            },
          },
          h('div', {class: 'wl-wcard-top'},
            h('span', {class: 'wl-wcard-art', 'aria-hidden': 'true'}, createWordIllustration(w.en, w.topic || '', 64)),
            h('span', {class: 'wl-wcard-play', 'aria-hidden': 'true'}, done ? '✓' : '▶'),
          ),
          h('div', {class: 'wl-wcard-en'}, w.en),
          w.ipa ? h('div', {class: 'wl-wcard-ipa'}, `/${w.ipa}/`) : null,
          h('div', {class: 'wl-wcard-meta'},
            h('span', {class: 'wl-wcard-ar'}, w.ar),
            h('span', {class: `wl-pos wl-pos--${posGroup(w.pos)}`}, posLabels[w.pos] || w.pos || 'كلمة'),
            hasHumanRec ? h('span', {class: 'wa-has-rec-dot', title: 'تسجيل بشري معتمد'}, '🎙️ بشري') : null,
          ));
          return card;
        }));
      }

      function paintItems() {
        if (Array.isArray(col.groups) && col.groups.length) {
          clearAndAppend(gridHost, h('div', {class: 'wa-unit-groups'}, col.groups.map(g =>
            h('section', {class: 'wa-unit-section', dataset: {wlUnit: g.id || ''}},
              h('div', {class: 'wa-unit-head'},
                h('h3', {class: 'wa-unit-title'}, h('bdi', {dir: 'ltr'}, g.title)),
                h('span', {class: 'wl-tag'}, `${AR_D(g.items.length)} ${g.items.length >= 3 && g.items.length <= 10 ? 'كلمات' : 'كلمة'}`),
              ),
              renderItemsBlock(g.items),
            ),
          )));
          return;
        }
        clearAndAppend(gridHost, renderItemsBlock(col.items));
      }

      seqBtn.addEventListener('click', () => {
        if (running) {
          stopSeq(); running = false; seqBtn.textContent = '▶ استمع للكلمات';
          return;
        }
        if (!hasEnglishVoice() && !col.items.some(w => hasRecordedAudio(w.en, wordClipId(w.en)))) {
          showAudioNotice('لا يتوفر صوت إنجليزي مثبّت على هذا الجهاز؛ تعذّر تشغيل الاستماع المتتابع.');
          return;
        }
        running = true;
        const myRun = ++seqRunId;
        seqBtn.textContent = '⏹ إيقاف الاستماع';
        let i = 0;
        const step = () => {
          if (myRun !== seqRunId || i >= col.items.length) {
            running = false; playingKey = null; seqBtn.textContent = '▶ استمع للكلمات';
            gridHost.querySelectorAll('.is-playing').forEach(n => n.classList.remove('is-playing'));
            return;
          }
          const w = col.items[i++];
          const key = wordDoneKey(w);
          playingKey = key;
          gridHost.querySelectorAll('.is-playing').forEach(n => n.classList.remove('is-playing'));
          const el = gridHost.querySelector(`[data-wl-wkey="${CSS.escape(String(key))}"]`);
          el?.classList.add('is-playing');
          el?.scrollIntoView?.({block: 'nearest', behavior: 'smooth'});
          speak(w.en, {
            onPlayed: () => {
              if (myRun !== seqRunId) return;
              el?.classList.remove('is-playing');
              el?.classList.add('is-done');
              const p = el?.querySelector('.wl-wcard-play, .wl-wrow-play');
              if (p) p.textContent = '✓';
              recordWord(key, 3);
              updateStat();
              setTimeout(step, 350);
            },
            onFail: () => {
              running = false; playingKey = null; seqBtn.textContent = '▶ استمع للكلمات';
              el?.classList.remove('is-playing');
            },
          });
        };
        step();
      });

      const gridBtn = h('button', {
        type: 'button', 'aria-pressed': String(state.wordsView === 'grid'),
        onclick: () => { state.wordsView = 'grid'; saveState(); gridBtn.setAttribute('aria-pressed', 'true'); listBtn.setAttribute('aria-pressed', 'false'); paintItems(); },
      }, '🖼 صور');
      const listBtn = h('button', {
        type: 'button', 'aria-pressed': String(state.wordsView === 'list'),
        onclick: () => { state.wordsView = 'list'; saveState(); listBtn.setAttribute('aria-pressed', 'true'); gridBtn.setAttribute('aria-pressed', 'false'); paintItems(); },
      }, '☰ قائمة');

      paintItems();
      clearAndAppend(host,
        h('div', {class: 'wl-wbar'},
          h('button', {
            type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm',
            onclick: () => { stopSeq(); activeCollection = null; drawLevelsBrowser(); },
          }, `→ ${col.backLabel}`),
          h('span', {class: 'wl-wbar-title'}, col.titleNodes ? col.titleNodes : col.title),
          seqBtn,
          statEl,
          h('span', {class: 'wl-spacer'}),
          h('div', {class: 'wl-view-seg'}, gridBtn, listBtn),
        ),
        col.disclaimer ? h('p', {class: 'wl-tip-box', style: {marginBottom: '14px'}}, col.disclaimer) : null,
        gridHost,
      );
    }

    const LEVEL_FALLBACK_EMOJIS = {
      grammar: ['🧩', '🔗', '🧭'],
      adv: '⚡', prep: '🧭', conj: '🔗', pron: '👤', n: '📦', v: '🏃', adj: '✨',
    };
    function levelPreviewIcons(list) {
      const icons = list.filter(w => w.emoji).slice(0, 3).map(w => w.emoji);
      if (icons.length < 3) {
        const seenTopics = [...new Set(list.map(w => w.topic).filter(Boolean))];
        for (const tid of seenTopics) {
          const fallbackSet = LEVEL_FALLBACK_EMOJIS[tid];
          if (Array.isArray(fallbackSet)) {
            for (const ic of fallbackSet) if (icons.length < 3 && !icons.includes(ic)) icons.push(ic);
          } else {
            const tObj = topics.find(t => t.id === tid);
            if (tObj?.emoji && icons.length < 3 && !icons.includes(tObj.emoji)) icons.push(tObj.emoji);
          }
        }
      }
      if (icons.length < 3) {
        const seenPos = [...new Set(list.map(w => w.pos).filter(Boolean))];
        for (const p of seenPos) {
          const ic = LEVEL_FALLBACK_EMOJIS[p];
          if (ic && icons.length < 3 && !icons.includes(ic)) icons.push(ic);
        }
      }
      for (const ic of ['📚', '🔤', '✨']) {
        if (icons.length < 3 && !icons.includes(ic)) icons.push(ic);
      }
      return icons.slice(0, 3);
    }

    const levelsHost = root.querySelector('[data-wl-mount="levels"]');
    function drawLevelsBrowser() {
      if (activeCollection) {
        renderWordCollection(levelsHost, activeCollection);
        return;
      }
      if (subMode === 'levels') {
        const cards = [];
        for (let lv = 1; lv <= levelCount; lv++) {
          const list = levelWords(lv);
          const done = list.filter(w => state.words.includes(w.id)).length;
          const pct = Math.round((done / Math.max(1, list.length)) * 100);
          const previewIcons = levelPreviewIcons(list);
          const startIdx = (lv - 1) * sz + 1;
          const endIdx = startIdx + list.length - 1;
          cards.push(h('button', {
            type: 'button', class: 'wl-lvl-card', dataset: {wlLevel: String(lv)},
            onclick: () => {
              activeCollection = {title: `المستوى ${AR_D(lv)}`, backLabel: 'المستويات', items: list};
              drawLevelsBrowser();
            },
          },
          h('div', {class: 'wl-lvl-preview'}, previewIcons.map(ic =>
            h('span', {class: 'wl-lvl-tile', 'aria-hidden': 'true'}, ic),
          )),
          h('strong', {}, `المستوى ${AR_D(lv)}`),
          h('span', {class: 'wl-lvl-sub'}, `الكلمات ${AR_D(startIdx)}–${AR_D(endIdx)} (${AR_D(list.length)} كلمة)`),
          h('span', {class: 'wl-lvl-samples'}, list.slice(0, 3).map(w => w.en).join(' · ')),
          h('div', {class: 'wl-lvl-bar'}, h('i', {style: {width: `${pct}%`}})),
          h('div', {class: 'wl-lvl-foot'}, h('span', {}, done ? `سمعت ${AR_D(done)} من ${AR_D(list.length)}` : 'لم تبدأ بعد'), h('b', {}, `${AR_D(pct)}٪`))));
        }
        clearAndAppend(levelsHost, h('div', {class: 'wl-lvl-grid'}, cards));
      } else if (subMode === 'topics') {
        const cards = topics.map(t => {
          const list = words.filter(w => w.topic === t.id);
          const done = list.filter(w => state.words.includes(w.id)).length;
          const pct = Math.round((done / Math.max(1, list.length)) * 100);
          const previewIcons = levelPreviewIcons(list);
          return h('button', {
            type: 'button', class: 'wl-lvl-card', dataset: {wlTopic: t.id},
            onclick: () => {
              activeCollection = {title: `${t.emoji} ${t.ar}`, backLabel: 'المواضيع', items: list};
              drawLevelsBrowser();
            },
          },
          h('div', {class: 'wl-lvl-preview'}, previewIcons.map(ic =>
            h('span', {class: 'wl-lvl-tile', 'aria-hidden': 'true'}, ic),
          )),
          h('strong', {}, `${t.emoji} ${t.ar}`),
          h('span', {class: 'wl-lvl-sub'}, `${AR_D(list.length)} كلمة`),
          h('span', {class: 'wl-lvl-samples'}, list.slice(0, 3).map(w => w.en).join(' · ')),
          h('div', {class: 'wl-lvl-bar'}, h('i', {style: {width: `${pct}%`}})),
          h('div', {class: 'wl-lvl-foot'}, h('span', {}, done ? `سمعت ${AR_D(done)} من ${AR_D(list.length)}` : 'لم تبدأ بعد'), h('b', {}, `${AR_D(pct)}٪`)));
        });
        clearAndAppend(levelsHost, h('div', {class: 'wl-lvl-grid'}, cards));
      } else {
        const cards = books.map(b => {
          const groups = b.units.map(u => ({
            id: u.id,
            title: u.title,
            items: u.words.map(w => ({...w, unitId: u.id, unitTitle: u.title})),
          }));
          const bWords = groups.flatMap(g => g.items);
          return h('button', {
            type: 'button', class: 'wl-lvl-card', dataset: {wlBook: b.id},
            onclick: () => {
              activeCollection = {
                title: b.units.length > 1 ? `${b.title} — ${b.units.length} وحدات` : `${b.title} — ${b.units[0]?.title || ''}`,
                titleNodes: b.units.length > 1
                  ? [h('bdi', {dir: 'ltr'}, b.title), ` — ${AR_D(b.units.length)} وحدات`]
                  : [h('bdi', {dir: 'ltr'}, b.title), ' — ', h('bdi', {dir: 'ltr'}, b.units[0]?.title || '')],
                backLabel: 'المناهج',
                disclaimer: b.disclaimerAr,
                items: bWords,
                groups,
              };
              drawLevelsBrowser();
            },
          },
          h('div', {class: 'wl-lvl-preview'}, bWords.slice(0, 3).map(w =>
            h('span', {class: 'wl-lvl-tile wl-lvl-tile--txt', dir: 'ltr', title: w.en},
              h('span', {class: 'wa-tile-label'}, w.en),
            ),
          )),
          h('strong', {}, h('bdi', {dir: 'ltr'}, b.title)),
          h('span', {class: 'wl-lvl-sub'}, `${b.stageAr} · ${AR_D(b.units.length)} وحدات · ${AR_D(bWords.length)} كلمة`),
          h('span', {class: 'wl-muted', dir: 'ltr', style: {textAlign: 'start'}}, b.units.map(u => u.title.split(':')[0]).join(' · ')),
          h('div', {class: 'wl-lvl-foot'}, h('span', {}, 'محتوى أصلي متوافق مع موضوعات الوحدات'), h('b', {}, 'افتح ←')));
        });
        clearAndAppend(levelsHost, h('div', {class: 'wl-lvl-grid'}, cards));
      }
    }

    const subBtns = [...root.querySelectorAll('[data-wl-sub]')];
    subBtns.forEach(b => b.addEventListener('click', () => {
      stopSeq();
      subMode = b.dataset.wlSub;
      activeCollection = null;
      subBtns.forEach(x => {
        const on = x.dataset.wlSub === subMode;
        x.setAttribute('aria-selected', String(on));
        x.tabIndex = on ? 0 : -1;
      });
      drawLevelsBrowser();
    }));
    drawLevelsBrowser();

    const mounted = {};
    let initialSearchTopic = '';
    const activateTab = initTabs(mode => {
      stopSeq();
      if (mode === 'search' && !mounted.search) { mounted.search = true; mountWordsSearch(initialSearchTopic); }
      if (mode === 'listen' && !mounted.listen) { mounted.listen = true; mountWordsListen(); }
      if (mode === 'check' && !mounted.check) { mounted.check = true; mountWordsCheck(); }
      if (mode === 'flash' && !mounted.flash) { mounted.flash = true; mountWordsFlash(); }
    });
    const reqTopic = new URLSearchParams(location.search).get('topic') || '';
    if (reqTopic && topics.some(t => t.id === reqTopic)) {
      initialSearchTopic = reqTopic;
      if (typeof activateTab === 'function') activateTab('search');
    }

    function mountWordsSearch(initTopic = '') {
      const host = root.querySelector('[data-wl-mount="search"]');
      let q = '', pos = 'all', topic = (initTopic && topics.some(t => t.id === initTopic)) ? initTopic : 'all', limit = 60;
      const input = h('input', {
        type: 'search', class: 'wisaa-input', id: 'wl-word-search',
        placeholder: 'ابحث بالإنجليزية أو العربية (مثل: school أو مدرسة أو ماء)…',
      });
      const topicSel = h('select', {class: 'wisaa-input', 'aria-label': 'تصفية حسب الموضوع'},
        h('option', {value: 'all'}, 'كل المواضيع'),
        ...topics.map(t => h('option', {value: t.id, selected: t.id === topic}, `${t.emoji} ${t.ar}`)),
      );
      topicSel.value = topic;
      const chipsWrap = h('div', {class: 'wisaa-chips'});
      const countEl = h('p', {class: 'wl-muted', style: {marginBottom: '12px'}});
      const listHost = h('div');

      const posOpts = [['all', 'الكل'], ['n', 'اسم'], ['v', 'فعل'], ['adj', 'صفة'], ['adv', 'ظرف'], ['other', 'أخرى']];
      function drawChips() {
        clearAndAppend(chipsWrap, posOpts.map(([k, lbl]) =>
          h('button', {
            type: 'button', class: pos === k ? 'is-on' : '',
            onclick: () => { pos = k; limit = 60; drawChips(); drawResults(); },
          }, lbl),
        ));
      }

      const normWl = s => String(s || '').toLowerCase()
        .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
        .replace(/[أإآٱ]/g, 'ا').replace(/[ىئئی]/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ک/g, 'ك')
        .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
        .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
        .replace(/\s+/g, ' ').trim();
      const stripWlAl = t => (t.length >= 6 && /^(?:وال|بال|فال|كال)/.test(t) ? t.slice(3) : t.length >= 5 && t.startsWith('لل') ? t.slice(2) : t.length >= 4 && t.startsWith('ال') ? t.slice(2) : t);

      function drawResults() {
        const term = normWl(q);
        const tokens = term ? term.split(' ').filter(Boolean) : [];
        const matches = words.filter(w => {
          if (topic !== 'all' && w.topic !== topic) return false;
          if (pos === 'other' && ['n', 'v', 'adj', 'adv'].includes(w.pos)) return false;
          if (pos !== 'all' && pos !== 'other' && w.pos !== pos) return false;
          if (!tokens.length) return true;
          const hay = normWl(`${w.en} ${w.ar}`);
          return tokens.every(tk => hay.includes(tk) || hay.includes(stripWlAl(tk)));
        });
        countEl.textContent = `النتائج المطابقة: ${AR_D(matches.length)} كلمة`;
        const shown = matches.slice(0, limit);
        if (!shown.length) {
          clearAndAppend(listHost, h('div', {class: 'wisaa-empty'}, h('strong', {}, 'لا توجد كلمات مطابقة'), h('p', {}, 'جرّب كلمة أخرى أو أزل التصفية.')));
          return;
        }
        clearAndAppend(listHost,
          h('div', {class: 'wl-word-list'}, shown.map(w => {
            const done = state.words.includes(w.id);
            const row = h('button', {
              type: 'button', class: 'wl-wrow' + (done ? ' is-done' : ''),
              onclick: () => speak(w.en, {onPlayed: () => { row.classList.add('is-done'); recordWord(w.id, 3); }}),
            },
            h('span', {class: 'wl-wrow-play', 'aria-hidden': 'true'}, done ? '✓' : '▶'),
            h('span', {class: 'wl-wrow-main'}, h('strong', {}, w.en), w.ipa ? h('span', {class: 'wl-wcard-ipa'}, `/${w.ipa}/`) : null),
            h('span', {class: `wl-pos wl-pos--${posGroup(w.pos)}`}, posLabels[w.pos] || w.pos),
            h('span', {class: 'wl-wrow-ar'}, (w.emoji ? `${w.emoji} ` : '') + w.ar));
            return row;
          })),
          matches.length > limit ? h('div', {class: 'wl-stage-actions', style: {marginTop: '14px'}},
            h('button', {type: 'button', class: 'wl-btn wl-btn--ghost', onclick: () => { limit += 60; drawResults(); }}, `عرض المزيد (${matches.length - limit} متبقية)`),
          ) : null,
        );
      }

      input.addEventListener('input', () => { q = input.value; limit = 60; drawResults(); });
      topicSel.addEventListener('change', () => { topic = topicSel.value; limit = 60; drawResults(); });
      drawChips();
      drawResults();
      clearAndAppend(host,
        h('div', {class: 'wl-search-bar'}, input, topicSel),
        chipsWrap, countEl, listHost,
      );
    }

    function levelPicker(selected, onChange) {
      return h('select', {
        class: 'wisaa-input', 'aria-label': 'اختر المستوى', style: {maxWidth: '280px'},
        onchange: e => onChange(Number(e.target.value)),
      }, Array.from({length: levelCount}, (_, i) => i + 1).map(n =>
        h('option', {value: String(n), selected: n === selected}, `المستوى ${AR_D(n)} (${AR_D(levelWords(n).length)} كلمة)`),
      ));
    }

    function mountWordsListen() {
      const host = root.querySelector('[data-wl-mount="listen"]');
      let lv = 1, idx = 0, autoNext = false;
      function draw() {
        const list = levelWords(lv);
        if (idx >= list.length) idx = 0;
        const w = list[idx];
        clearAndAppend(host, h('div', {class: 'wl-stage'},
          h('div', {class: 'wl-stage-top'},
            levelPicker(lv, n => { lv = n; idx = 0; draw(); }),
            h('span', {class: 'wl-tag', dir: 'ltr'}, `${idx + 1} / ${list.length}`),
            h('button', {type: 'button', class: 'wl-toggle', 'aria-pressed': String(autoNext), onclick: () => { autoNext = !autoNext; draw(); }}, autoNext ? '⏭ تلقائي: مفعّل' : '⏭ انتقال تلقائي'),
          ),
          h('div', {class: 'wl-stage-card'},
            h('div', {class: 'wl-stage-art', 'aria-hidden': 'true'}, createWordIllustration(w.en, w.topic || '', 72)),
            h('div', {class: 'wl-big-word'}, w.en),
            w.ipa ? h('div', {class: 'wl-big-ipa'}, `/${w.ipa}/`) : null,
            h('div', {class: 'wl-big-ar'}, w.ar),
            h('span', {class: `wl-pos wl-pos--${posGroup(w.pos)}`}, posLabels[w.pos] || w.pos),
          ),
          h('div', {class: 'wl-stage-actions'},
            h('button', {type: 'button', class: 'wl-btn wl-btn--ghost', onclick: () => { idx = (idx - 1 + list.length) % list.length; draw(); }}, '→ السابق'),
            h('button', {
              type: 'button', class: 'wl-btn wl-btn--main',
              onclick: () => speak(w.en, {
                onPlayed: () => {
                  recordWord(w.id, 3);
                  if (autoNext) { idx = (idx + 1) % list.length; draw(); }
                },
              }),
            }, '🔊 استمع وكرّر'),
            h('button', {type: 'button', class: 'wl-btn wl-btn--ghost', onclick: () => { idx = (idx + 1) % list.length; draw(); }}, 'التالي ←'),
          ),
        ));
      }
      draw();
    }

    function mountWordsCheck() {
      const host = root.querySelector('[data-wl-mount="check"]');
      let lv = 1, order = shuffle(levelWords(1)), idx = 0, revealed = false;
      function draw() {
        const w = order[idx];
        clearAndAppend(host, h('div', {class: 'wl-stage'},
          h('div', {class: 'wl-stage-top'},
            levelPicker(lv, n => { lv = n; order = shuffle(levelWords(n)); idx = 0; revealed = false; draw(); }),
            h('span', {class: 'wl-tag', dir: 'ltr'}, `${idx + 1} / ${order.length}`),
          ),
          h('div', {class: 'wl-stage-card'},
            h('div', {class: 'wl-big-word'}, w.en),
            revealed && w.ipa ? h('div', {class: 'wl-big-ipa'}, `/${w.ipa}/`) : null,
            revealed ? h('div', {class: 'wl-big-ar'}, (w.emoji ? `${w.emoji} ` : '') + w.ar) : h('p', {class: 'wl-muted'}, 'اقرأ الكلمة وتذكّر معناها، ثم اكشف للتحقّق.'),
          ),
          h('div', {class: 'wl-stage-actions'},
            !revealed
              ? h('button', {type: 'button', class: 'wl-btn wl-btn--main', onclick: () => { revealed = true; draw(); speak(w.en); }}, '🔊 اكشف واستمع')
              : [
                h('button', {type: 'button', class: 'wl-btn wl-btn--ghost', onclick: () => speak(w.en)}, '🔊 استمع مجددًا'),
                h('button', {
                  type: 'button', class: 'wl-btn wl-btn--ok',
                  onclick: () => {
                    state.checkCorrect++;
                    recordWord(w.id, 4);
                    if (state.gameSfx) playSfx('correct');
                    idx = (idx + 1) % order.length; revealed = false; draw();
                  },
                }, '✓ قرأتها صحيحًا'),
                h('button', {type: 'button', class: 'wl-btn wl-btn--ghost', onclick: () => { idx = (idx + 1) % order.length; revealed = false; draw(); }}, '↻ أحتاج مراجعة'),
              ],
          ),
        ));
      }
      draw();
    }

    function mountWordsFlash() {
      const host = root.querySelector('[data-wl-mount="flash"]');
      let lv = 1, deck = shuffle(levelWords(1)), idx = 0, flipped = false, known = 0;
      function draw() {
        if (!deck.length) deck = shuffle(levelWords(lv));
        if (idx >= deck.length) idx = 0;
        const w = deck[idx];
        const eqSpan = h('span', {class: 'wl-eq', 'aria-hidden': 'true'}, h('i'), h('i'), h('i'), h('i'));
        const flipBtn = h('button', {
          type: 'button', class: 'wl-flip-toggle', 'aria-pressed': String(flipped),
          onclick: () => toggleFlip(),
        }, h('span', {class: 'wl-flip-ico', 'aria-hidden': 'true'}, '↻'), h('span', {}, flipped ? 'العودة للوجه الأمامي' : 'اقلب البطاقة للمثال والنطق'));
        const frontFace = h('div', {class: 'wl-flip-face wl-flip-face--front', 'aria-hidden': String(flipped)},
          h('div', {class: 'wl-stage-art', 'aria-hidden': 'true'}, createWordIllustration(w.en, w.topic || '', 72)),
          h('div', {class: 'wl-big-word'}, w.en),
          h('span', {class: 'wl-flip-hint'}, 'اضغط البطاقة لقلبها ورؤية المعنى والنطق'),
        );
        const backFace = h('div', {class: 'wl-flip-face wl-flip-face--back', 'aria-hidden': String(!flipped)},
          h('div', {class: 'wl-big-ar'}, (w.emoji ? `${w.emoji} ` : '') + w.ar),
          h('div', {class: 'wl-big-word', style: {fontSize: '1.35rem'}}, w.en),
          w.ipa ? h('div', {class: 'wl-big-ipa'}, `/${w.ipa}/`) : null,
          h('span', {class: `wl-pos wl-pos--${posGroup(w.pos)}`}, posLabels[w.pos] || w.pos),
          h('span', {class: 'wl-flip-hint'}, 'اضغط مجددًا للعودة إلى الكلمة'),
        );
        const flipCardEl = h('div', {
          class: `wl-flip-card${flipped ? ' is-flipped' : ''}`,
          role: 'button', tabindex: '0', 'aria-label': 'اقلب البطاقة',
          onclick: () => toggleFlip(),
          onkeydown: e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggleFlip(); } },
        }, frontFace, backFace);

        function toggleFlip() {
          flipped = !flipped;
          flipCardEl.classList.toggle('is-flipped', flipped);
          flipBtn.setAttribute('aria-pressed', String(flipped));
          flipBtn.lastChild.textContent = flipped ? 'العودة للوجه الأمامي' : 'اقلب البطاقة للمثال والنطق';
          frontFace.setAttribute('aria-hidden', String(flipped));
          backFace.setAttribute('aria-hidden', String(!flipped));
        }

        const listenBtn = h('button', {
          type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--eq',
          onclick: () => speak(w.en, {eqNodes: [eqSpan, listenBtn], onPlayed: () => recordWord(w.id, 3)}),
        }, 'استمع', eqSpan);

        clearAndAppend(host, h('div', {class: 'wl-stage'},
          h('div', {class: 'wl-stage-top'},
            levelPicker(lv, n => { lv = n; deck = shuffle(levelWords(n)); idx = 0; flipped = false; known = 0; draw(); }),
            flipBtn,
            h('span', {class: 'wl-tag'}, `أعرفها: ${known} · المراجَعة: ${state.flashReviewed}`),
          ),
          h('div', {class: 'wl-flip-scene'}, flipCardEl),
          h('div', {class: 'wl-stage-actions'},
            listenBtn,
            h('button', {
              type: 'button', class: 'wl-btn wl-btn--ok',
              onclick: () => {
                known++;
                state.flashReviewed++;
                commitProgress(3);
                if (state.gameSfx) playSfx('correct');
                idx = (idx + 1) % deck.length; flipped = false; draw();
              },
            }, '✓ أعرفها'),
            h('button', {
              type: 'button', class: 'wl-btn wl-btn--ghost',
              onclick: () => {
                state.flashReviewed++;
                commitProgress(1);
                idx = (idx + 1) % deck.length; flipped = false; draw();
              },
            }, '↻ أعدها لاحقًا'),
          ),
        ));
      }
      draw();
    }
  }

  // ---------------- PAGE 5: GUIDED GAME ROUNDS ----------------
  function initRounds() {
    const setupEl = document.getElementById('wl-round-setup');
    const gameEl = document.getElementById('wl-game');
    const wrapEl = document.getElementById('wl-stage-wrap');
    const bookSel = document.getElementById('wl-round-book');
    const unitSel = document.getElementById('wl-round-unit');
    const levelSel = document.getElementById('wl-round-level');
    const sfxBtn = document.getElementById('wl-sfx-toggle');
    const fsBtn = document.getElementById('wl-fs-toggle');
    const startBtn = document.getElementById('wl-round-start');
    const histHost = root.querySelector('[data-wl-mount="history"]');

    let booksMeta = [];
    try { booksMeta = JSON.parse(unitSel?.dataset?.booksMeta || '[]'); } catch { booksMeta = []; }
    function syncRoundUnits(bookId, preferUnitId) {
      if (!unitSel) return;
      const srcBooks = booksMeta.length ? booksMeta : (DATA?.books || []);
      const b = srcBooks.find(x => x.id === bookId) || srcBooks[0];
      const units = b?.units || [];
      if (!units.length) return;
      clearAndAppend(unitSel, units.map(u => {
        const cnt = typeof u.count === 'number' ? u.count : (u.words?.length || 0);
        return h('option', {value: u.id}, cnt ? `${u.title} (${AR_D(cnt)} ${cnt >= 3 && cnt <= 10 ? 'كلمات' : 'كلمة'})` : u.title);
      }));
      if (preferUnitId && units.some(u => u.id === preferUnitId)) unitSel.value = preferUnitId;
    }
    bookSel?.addEventListener('change', () => syncRoundUnits(bookSel.value));
    const urlP = new URLSearchParams(location.search);
    const initBook = urlP.get('book');
    const initUnit = urlP.get('unit');
    if (bookSel && initBook && [...bookSel.options].some(o => o.value === initBook)) bookSel.value = initBook;
    if (bookSel) syncRoundUnits(bookSel.value, initUnit || '');

    let src = 'book'; // 'book' | 'level'
    let act = 'meaning'; // 'meaning' | 'listen' | 'spell'

    const srcBtns = [...root.querySelectorAll('[data-wl-src]')];
    srcBtns.forEach(b => b.addEventListener('click', () => {
      src = b.dataset.wlSrc;
      srcBtns.forEach(x => x.setAttribute('aria-checked', String(x.dataset.wlSrc === src)));
      root.querySelectorAll('[data-wl-src-field]').forEach(f => { f.hidden = f.dataset.wlSrcField !== src; });
    }));

    const actBtns = [...root.querySelectorAll('[data-wl-act]')];
    actBtns.forEach(b => b.addEventListener('click', () => {
      act = b.dataset.wlAct;
      actBtns.forEach(x => x.setAttribute('aria-checked', String(x.dataset.wlAct === act)));
    }));

    if (sfxBtn) {
      sfxBtn.setAttribute('aria-pressed', String(state.gameSfx));
      sfxBtn.addEventListener('click', () => {
        state.gameSfx = !state.gameSfx;
        saveState();
        sfxBtn.setAttribute('aria-pressed', String(state.gameSfx));
        sfxBtn.textContent = state.gameSfx ? '🔊 المؤثرات الصوتية' : '🔇 المؤثرات صامتة';
      });
    }

    if (fsBtn && wrapEl) {
      fsBtn.addEventListener('click', () => {
        if (!document.fullscreenElement) {
          wrapEl.requestFullscreen?.().catch(() => {});
        } else {
          document.exitFullscreen?.().catch(() => {});
        }
      });
      document.addEventListener('fullscreenchange', () => {
        const on = Boolean(document.fullscreenElement);
        fsBtn.setAttribute('aria-pressed', String(on));
        fsBtn.textContent = on ? '⛶ إنهاء ملء الشاشة' : '⛶ ملء الشاشة';
      });
    }

    async function drawHistory() {
      const nodes = [];
      try {
        const r = await fetch('/api/wisaa/language/progress', {credentials: 'same-origin'});
        if (r.ok) {
          const d = await r.json();
          const s = d.counts || d.summary || {};
          nodes.push(h('div', {class: 'wl-hist-row'},
            h('strong', {}, 'تقدّم المنهج المحفوظ في المنصة:'),
            h('span', {}, `عُرض: ${AR_D(s.viewedCount ?? 0)} · استُمع: ${AR_D(s.listenedCount ?? 0)} · مكتمل: ${AR_D(s.completedCount ?? 0)} · إتقان مستقل: ${AR_D(s.independentMasteryCount ?? 0)}`),
          ));
        }
      } catch {}
      const recent = state.rounds.toReversed().slice(0, 5);
      if (recent.length) {
        nodes.push(h('strong', {style: {fontSize: '.92rem'}}, 'آخر جولاتك على هذا الجهاز:'));
        recent.forEach(item => {
          nodes.push(h('div', {class: 'wl-hist-row'},
            h('span', {}, `${item.label} — ${item.actAr}`),
            h('span', {class: 'wl-tag'}, `${AR_D(item.score)} / ${AR_D(item.total)}${item.perfect ? ' 💯' : ''}`),
          ));
        });
      }
      clearAndAppend(histHost, nodes);
    }
    drawHistory();

    const ACT_LABELS = {meaning: 'اختر المعنى', listen: 'استمع واختر', spell: 'تهجئة الكلمة'};

    startBtn?.addEventListener('click', async () => {
      startBtn.disabled = true;
      try {
        if (src === 'book') {
          const bookId = bookSel?.value || 'we-can';
          const unitId = unitSel?.value || '';
          const apiAct = act === 'spell' ? 'spelling_scramble' : 'word_to_arabic';
          const r = await fetch(`/api/wisaa/language/round?bookId=${encodeURIComponent(bookId)}${unitId ? `&unitId=${encodeURIComponent(unitId)}` : ''}&activity=${encodeURIComponent(apiAct)}`, {credentials: 'same-origin'});
          if (!r.ok) { showToast('تعذّر تحميل جولة الكتاب.'); return; }
          const round = await r.json();
          runGame({
            src: 'book',
            act,
            apiAct,
            bookId: round.bookId,
            unitId: round.unitId,
            itemKey: round.itemKey,
            label: `${round.bookTitle} — ${round.unitTitle}`,
            disclaimer: round.disclaimerAr,
            questions: round.questions || [],
          });
        } else {
          if (!DATA) await dataPromise;
          if (!DATA || !Array.isArray(DATA.words)) { showToast('تعذّر تحميل كلمات المستويات.'); return; }
          const lv = Number(levelSel?.value || 1);
          const sz = DATA.levelSize || 50;
          const pool = DATA.words.slice((lv - 1) * sz, lv * sz);
          const pick = shuffle(pool).slice(0, Math.min(8, pool.length));
          const questions = pick.map(w => {
            if (act === 'spell') {
              const letters = [...w.en.toLowerCase()];
              let scr = shuffle(letters);
              if (scr.join('') === letters.join('') && letters.length > 1) scr = [...letters.slice(1), letters[0]];
              return {id: `lv_${w.id}`, kind: 'spelling_scramble', wordEn: w.en, meaningAr: w.ar, emoji: w.emoji, letterCount: w.en.length, scrambledLetters: scr};
            }
            const dists = shuffle(pool.filter(x => x.id !== w.id)).slice(0, 3).map(x => x.ar);
            return {id: `lv_${w.id}`, kind: 'word_to_arabic', wordEn: w.en, expectedAr: w.ar, emoji: w.emoji, options: shuffle([w.ar, ...dists])};
          });
          runGame({
            src: 'level',
            act,
            label: `المستوى ${AR_D(lv)}`,
            questions,
          });
        }
      } catch {
        showToast('تعذّر تحميل بيانات الجولة؛ تحقق من الاتصال وأعد المحاولة.');
      } finally {
        startBtn.disabled = false;
      }
    });

    function runGame(cfg) {
      setupEl.hidden = true;
      gameEl.hidden = false;
      const qs = cfg.questions;
      const answers = [];
      let idx = 0;
      let finishing = false;

      function exitGame() {
        try { window.speechSynthesis?.cancel(); } catch {}
        gameEl.hidden = true;
        setupEl.hidden = false;
        drawHistory();
      }

      async function finishGame() {
        if (finishing) return;
        finishing = true;
        let score = 0, maxScore = qs.length, details = [], serverMeta = null;
        if (cfg.src === 'book') {
          clearAndAppend(gameEl,
            h('div', {class: 'wl-stage-card'},
              h('p', {class: 'wl-muted'}, 'جارٍ تصحيح وحفظ نتيجة الجولة…'),
            ),
          );
          const payload = {
            bookId: cfg.bookId,
            unitId: cfg.unitId,
            itemKey: cfg.itemKey,
            event: 'round_completed',
            activity: cfg.apiAct,
            answers: answers.map(a => cfg.act === 'spell'
              ? {questionId: a.questionId, spelledEn: a.chosen}
              : {questionId: a.questionId, chosenAr: a.chosen}),
          };
          let r, d;
          try {
            r = await fetch('/api/wisaa/language/progress', {
              method: 'POST', credentials: 'same-origin',
              headers: {'Content-Type': 'application/json'},
              body: JSON.stringify(payload),
            });
            d = await r.json().catch(() => null);
          } catch {
            r = null;
            d = null;
          }
          if (!r || !r.ok || !d) {
            finishing = false;
            const errMsg = (d && (d.messageAr || d.error)) || 'تعذّر حفظ نتيجة الجولة على الخادم؛ لم تُحتسب نتيجة خاطئة.';
            clearAndAppend(gameEl,
              h('div', {class: 'wl-stage-card'},
                h('div', {class: 'wl-feedback wl-feedback--bad', role: 'alert'}, errMsg),
                h('div', {class: 'wl-stage-actions'},
                  h('button', {type: 'button', class: 'wl-btn wl-btn--main', onclick: () => finishGame()}, 'إعادة المحاولة'),
                  h('button', {type: 'button', class: 'wl-btn wl-btn--ghost', onclick: exitGame}, 'العودة للإعدادات'),
                ),
              ),
            );
            return;
          }
          score = d.score ?? 0;
          maxScore = d.maxScore ?? qs.length;
          details = (d.results || []).map((res, ri) => ({
            prompt: qs[ri]?.wordEn || qs[ri]?.meaningAr || '',
            chosen: res.chosen || '—',
            expected: res.expected || '',
            correct: Boolean(res.correct),
          }));
          serverMeta = d.masteryLabelAr || d.masteryState || '';
        } else {
          details = answers.map((a, ri) => {
            const q = qs[ri];
            const expected = cfg.act === 'spell' ? q.wordEn : q.expectedAr;
            const ok = String(a.chosen || '').trim().toLowerCase() === String(expected || '').trim().toLowerCase();
            if (ok) score++;
            return {prompt: cfg.act === 'spell' ? q.meaningAr : q.wordEn, chosen: a.chosen || '—', expected, correct: ok};
          });
        }

        const pct = Math.round((score / Math.max(1, maxScore)) * 100);
        const perfect = maxScore > 0 && score === maxScore;
        const xpGain = score * 5 + (perfect ? 15 : 0);
        state.roundsCompleted++;
        if (perfect) state.roundsPerfect++;
        state.rounds.push({at: Date.now(), src: cfg.src, label: cfg.label, act: cfg.act, actAr: ACT_LABELS[cfg.act], score, total: maxScore, perfect});
        if (state.rounds.length > 30) state.rounds = state.rounds.slice(-30);
        commitProgress(xpGain);
        if (state.gameSfx) playSfx(perfect ? 'win' : 'correct');

        clearAndAppend(gameEl,
          h('div', {class: 'wl-stage-card'},
            h('div', {class: 'wl-ring wl-ring--lg', style: {'--p': String(pct)}}, h('span', {}, `${AR_D(pct)}٪`)),
            h('h2', {style: {margin: 0}}, perfect ? '🏆 جولة متقنة بلا خطأ!' : 'أحسنت! انتهت الجولة'),
            h('p', {class: 'wl-muted'}, `${cfg.label} · ${ACT_LABELS[cfg.act]} · النتيجة ${AR_D(score)} من ${AR_D(maxScore)} (+${AR_D(xpGain)} نقطة)`),
            serverMeta ? h('span', {class: 'wl-tag'}, `حالة المنصة: ${serverMeta}`) : null,
          ),
          h('div', {class: 'wl-res-list'}, details.map(d =>
            h('div', {class: 'wl-res-item ' + (d.correct ? 'is-ok' : 'is-bad')},
              h('strong', {}, d.prompt),
              h('span', {}, d.correct ? `✓ ${d.expected}` : `اخترت: ${d.chosen} · الصحيح: ${d.expected}`),
            ),
          )),
          h('div', {class: 'wl-stage-actions'},
            h('button', {type: 'button', class: 'wl-btn wl-btn--main', onclick: () => { exitGame(); startBtn?.click(); }}, '🔁 جولة جديدة'),
            h('button', {type: 'button', class: 'wl-btn wl-btn--ghost', onclick: exitGame}, 'تغيير الإعدادات'),
          ),
        );
      }

      function drawStep() {
        const q = qs[idx];
        const pct = Math.round((idx / Math.max(1, qs.length)) * 100);
        const hud = [
          h('div', {class: 'wl-stage-top'},
            h('span', {class: 'wl-tag'}, `${cfg.label} · ${ACT_LABELS[cfg.act]}`),
            h('span', {class: 'wl-tag', dir: 'ltr'}, `${idx + 1} / ${qs.length}`),
            h('button', {type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm', onclick: exitGame}, 'إنهاء الجولة'),
          ),
          h('div', {class: 'wl-game-bar'}, h('i', {style: {width: `${pct}%`}})),
        ];

        if (cfg.act === 'spell') {
          const letters = q.scrambledLetters || [];
          const used = []; // indices of tiles placed in order
          function drawSpell() {
            const spelled = used.map(ti => letters[ti]).join('');
            clearAndAppend(gameEl, ...hud,
              h('div', {class: 'wl-stage-card'},
                h('div', {class: 'wl-stage-art', 'aria-hidden': 'true'}, createWordIllustration(q.wordEn || '', '', 68)),
                h('div', {class: 'wl-big-ar'}, q.meaningAr),
                q.maskedExample ? h('p', {class: 'wl-muted', dir: 'ltr'}, q.maskedExample) : null,
                h('div', {class: 'wl-spell-slots'}, Array.from({length: q.letterCount || letters.length}, (_, si) => {
                  const ch = used[si] !== undefined ? letters[used[si]] : '';
                  return h('button', {
                    type: 'button', class: 'wl-spell-slot' + (ch ? ' is-filled' : ''),
                    'aria-label': ch ? `حذف الحرف ${ch}` : 'موضع فارغ',
                    onclick: () => { if (si < used.length) { used.splice(si, 1); drawSpell(); } },
                  }, ch);
                })),
                h('div', {class: 'wl-spell-tiles'}, letters.map((ch, ti) =>
                  h('button', {
                    type: 'button', class: 'wl-spell-tile', disabled: used.includes(ti),
                    onclick: () => { used.push(ti); drawSpell(); },
                  }, ch),
                )),
              ),
              h('div', {class: 'wl-stage-actions'},
                h('button', {type: 'button', class: 'wl-btn wl-btn--ghost', onclick: () => { used.length = 0; drawSpell(); }}, 'مسح الحروف'),
                h('button', {
                  type: 'button', class: 'wl-btn wl-btn--main', disabled: used.length < letters.length,
                  onclick: e => {
                    if (finishing || idx >= qs.length) return;
                    if (e.currentTarget) e.currentTarget.disabled = true;
                    answers.push({questionId: q.id, chosen: spelled});
                    idx++;
                    if (idx < qs.length) drawStep(); else finishGame();
                  },
                }, idx + 1 === qs.length ? 'إنهاء واعتماد الجولة ✓' : 'السؤال التالي ←'),
              ),
            );
          }
          drawSpell();
          return;
        }

        // Meaning or Listen-Choose
        const isListen = cfg.act === 'listen';
        const voiceOk = hasEnglishVoice(q.wordEn, wordClipId(q.wordEn));
        clearAndAppend(gameEl, ...hud,
          h('div', {class: 'wl-stage-card'},
            isListen ? [
              h('p', {class: 'wl-muted'}, 'استمع إلى الكلمة دون رؤيتها، ثم اختر معناها الصحيح:'),
              voiceOk
                ? h('button', {type: 'button', class: 'wl-btn wl-btn--main', onclick: () => speak(q.wordEn, {clipId: wordClipId(q.wordEn)})}, '🔊 استمع إلى الكلمة')
                : [
                  h('div', {class: 'wl-feedback wl-feedback--bad'}, 'لا يتوفر صوت إنجليزي مثبّت على هذا الجهاز لنمط «استمع واختر».'),
                  h('button', {type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm', onclick: () => { act = 'meaning'; cfg.act = 'meaning'; drawStep(); }}, 'التحويل إلى «اختر المعنى»'),
                ],
            ] : [
              h('div', {class: 'wl-stage-art', 'aria-hidden': 'true'}, createWordIllustration(q.wordEn || '', '', 68)),
              h('div', {class: 'wl-big-word'}, q.wordEn),
              h('button', {type: 'button', class: 'wl-btn wl-btn--ghost wl-btn--sm', onclick: () => speak(q.wordEn, {clipId: wordClipId(q.wordEn)})}, '🔊 استمع للكلمة'),
            ],
          ),
          h('div', {class: 'wl-choices'}, (q.options || []).map(opt =>
            h('button', {
              type: 'button', class: 'wl-choice', disabled: isListen && !voiceOk,
              onclick: e => {
                if (finishing || idx >= qs.length) return;
                if (e.currentTarget) e.currentTarget.disabled = true;
                answers.push({questionId: q.id, chosen: opt});
                if (state.gameSfx) {
                  if (q.expectedAr) playSfx(opt === q.expectedAr ? 'correct' : 'wrong');
                  else playSfx('correct');
                }
                idx++;
                if (idx < qs.length) drawStep(); else finishGame();
              },
            }, opt),
          )),
        );
      }

      if (!qs.length) {
        clearAndAppend(gameEl, h('p', {class: 'wl-muted'}, 'لا توجد أسئلة متاحة لهذه الجولة.'));
        return;
      }
      drawStep();
    }
  }

  // ---------------- Boot ----------------
  let dataPromise = null;
  async function boot() {
    initSpeedToggle();
    syncProgressUI();
    refreshLocalRecordings();
    fetch('/api/wisaa/audio/manifest', {credentials: 'same-origin'})
      .then(r => (r.ok ? r.json() : null))
      .then(m => { if (m && m.ok) audioManifest = m; })
      .catch(() => {});
    if (WL_PAGE === 'landing') initLanding();
    else if (WL_PAGE === 'rounds') initRounds();
    dataPromise = fetch('/api/wisaa/wordlab/data', {credentials: 'same-origin'})
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    try {
      DATA = await dataPromise;
    } catch {
      const mount = root.querySelector('[data-wl-mount="levels"]');
      if (mount) clearAndAppend(mount, h('p', {class: 'wl-muted'}, 'تعذّر تحميل بيانات مختبر الكلمات؛ حدّث الصفحة للمحاولة مجددًا.'));
      return;
    }
    evaluateBadges();
    syncProgressUI();
    if (WL_PAGE === 'alphabet') initAlphabet();
    else if (WL_PAGE === 'sounds') initSounds();
    else if (WL_PAGE === 'words') initWords();
    root.dataset.wlReady = '1';
  }

  boot();
})();
