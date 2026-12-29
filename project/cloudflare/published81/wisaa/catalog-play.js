// Wisa'a interactive catalog quiz player (/wisaa/model/<id>/play).
// Supports TWO modes:
//  1. Practice Mode (default): instant server-checked feedback via POST /api/wisaa/catalog/check + hints + explanations.
//  2. Timed Simulation Mode (?mode=exam or mode toggle): calm countdown timer, hints/AI hidden, free navigation,
//     flag-for-review, and one-shot server grading via POST /api/wisaa/catalog/grade-batch on submit or timeout.
// Also provides: Flag-for-Review, Per-Skill Mastery Breakdown, Retry-Mistakes-Only round, presentation fullscreen,
// mute toggle, quick-jump grid, keyboard shortcuts, and localStorage.wisaa_library_v1 persistence.
// DOM is built strictly with createElement / createElementNS / textContent (zero innerHTML).
(function () {
  'use strict';
  const root = document.getElementById('wc-play');
  if (!root) return;

  const modelId = root.dataset.model || '';
  const initialTitle = root.dataset.title || '';
  const backHref = root.dataset.back || '/wisaa/browse';
  const urlMode = new URLSearchParams(location.search).get('mode') === 'exam' ? 'exam' : 'practice';

  const AR = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  };
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function iconSvg(name, size) {
    const s = document.createElementNS(SVG_NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('width', String(size || 20));
    s.setAttribute('height', String(size || 20));
    s.setAttribute('fill', 'none');
    s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '2');
    s.setAttribute('stroke-linecap', 'round');
    s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    const paths = {
      x: [['path', {d: 'M6 6l12 12'}], ['path', {d: 'M18 6L6 18'}]],
      grid: [
        ['rect', {x: '3', y: '3', width: '7', height: '7', rx: '1.5'}],
        ['rect', {x: '14', y: '3', width: '7', height: '7', rx: '1.5'}],
        ['rect', {x: '3', y: '14', width: '7', height: '7', rx: '1.5'}],
        ['rect', {x: '14', y: '14', width: '7', height: '7', rx: '1.5'}],
      ],
      sound: [
        ['path', {d: 'M11 5L6 9H3v6h3l5 4V5z'}],
        ['path', {d: 'M15.5 8.5a5 5 0 0 1 0 7'}],
        ['path', {d: 'M18.5 6a8.5 8.5 0 0 1 0 12'}],
      ],
      mute: [
        ['path', {d: 'M11 5L6 9H3v6h3l5 4V5z'}],
        ['path', {d: 'M22 9l-6 6'}],
        ['path', {d: 'M16 9l6 6'}],
      ],
      present: [
        ['rect', {x: '2', y: '3', width: '20', height: '14', rx: '2'}],
        ['path', {d: 'M8 21h8'}],
        ['path', {d: 'M12 17v4'}],
      ],
      flag: [
        ['path', {d: 'M5 21V4'}],
        ['path', {d: 'M5 4h11l-2 4 2 4H5'}],
      ],
      clock: [
        ['circle', {cx: '12', cy: '12', r: '9'}],
        ['path', {d: 'M12 7v5l3 2'}],
      ],
      play: [
        ['path', {d: 'M7 4l13 8-13 8z', fill: 'currentColor', stroke: 'none'}],
      ],
      pause: [
        ['rect', {x: '6', y: '4', width: '4', height: '16', rx: '1', fill: 'currentColor', stroke: 'none'}],
        ['rect', {x: '14', y: '4', width: '4', height: '16', rx: '1', fill: 'currentColor', stroke: 'none'}],
      ],
      headphones: [
        ['path', {d: 'M4 14v-2a8 8 0 0 1 16 0v2'}],
        ['rect', {x: '3', y: '14', width: '4', height: '6', rx: '1.5'}],
        ['rect', {x: '17', y: '14', width: '4', height: '6', rx: '1.5'}],
      ],
      lock: [
        ['rect', {x: '5', y: '11', width: '14', height: '10', rx: '2'}],
        ['path', {d: 'M8 11V7a4 4 0 0 1 8 0v4'}],
      ],
      fileText: [
        ['path', {d: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z'}],
        ['path', {d: 'M14 3v5h5'}],
        ['path', {d: 'M9 13h6'}],
        ['path', {d: 'M9 17h4'}],
      ],
      calc: [
        ['rect', {x: '5', y: '3', width: '14', height: '18', rx: '2'}],
        ['path', {d: 'M8 7h8'}],
        ['path', {d: 'M8 11h2'}],
        ['path', {d: 'M12 11h2'}],
        ['path', {d: 'M16 11h0.01'}],
        ['path', {d: 'M8 15h2'}],
        ['path', {d: 'M12 15h2'}],
        ['path', {d: 'M16 15h0.01'}],
      ],
      sparkle: [
        ['path', {d: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z'}],
      ],
      flame: [
        ['path', {d: 'M12 3c.5 3.5-2 5.5-2 8.5a4 4 0 0 0 8 0c0-3.5-3-6.5-6-8.5z'}],
        ['path', {d: 'M12 18a2 2 0 0 1-2-2c0-1.5 1.5-2.5 2-3.5.5 1 2 2 2 3.5a2 2 0 0 1-2 2z'}],
      ],
    }[name] || [];
    for (const [tag, attrs] of paths) {
      const node = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      s.append(node);
    }
    return s;
  }

  const LETTERS_AR = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
  const LETTERS_EN = ['A', 'B', 'C', 'D', 'E', 'F'];
  const KIND_AR = {
    mcq: 'اختيار من متعدد',
    reading: 'فهم مقروء (نص مشترك)',
    figure: 'اختيار من متعدد بشكل/رسم',
    listening: 'فهم مسموع (STEP Listening)',
  };
  const AUDIO_PROVENANCE = {
    recorded_human: {tier: 'recorded_human', labelAr: 'تسجيل بشري معتمد', tone: 'emerald'},
    studio_generated: {tier: 'studio_generated', labelAr: 'سرد صوتي مولّد مسبقًا (MP3 — غير بشري)', tone: 'sky'},
    studio_audio: {tier: 'studio_audio', labelAr: 'تسجيل استوديو حقيقي (MP3)', tone: 'sky'},
    device_fallback: {tier: 'device_fallback', labelAr: 'نطق الجهاز المؤقت (بديل عند غياب الملف الصوتي)', tone: 'amber'},
    tts_fallback: {tier: 'tts_fallback', labelAr: 'نطق تلقائي (بديل مؤقت لحين رفع تسجيل بشري)', tone: 'amber'},
  };
  const AUDIO_DB_NAME = 'wisaa_audio_studio_v1';
  const AUDIO_STORE_NAME = 'recordings';
  const LIB_KEY = 'wisaa_library_v1';
  const MUTE_KEY = 'wisaa_play_mute_v1';

  const LS = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };

  let muted = Boolean(LS.get(MUTE_KEY, false));
  let audioCtx = null;
  function chime(ok) {
    if (muted) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;
      const notes = ok ? [523.25, 659.25] : [311.13, 246.94];
      notes.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = ok ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.09);
        gain.gain.setValueAtTime(0.001, now + idx * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.09 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.16);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.18);
      });
    } catch (e) { /* ignore Web Audio errors */ }
  }

  function dayKey(d) {
    const dt = d instanceof Date ? d : new Date(d);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function fmtDuration(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    return AR(Math.floor(s / 60)) + ':' + AR(String(s % 60).padStart(2, '0'));
  }

  function practiceSummary(items, resolved) {
    let score = 0, answered = 0, earned = 0, possible = 0, answeredPossible = 0;
    items.forEach((it, idx) => {
      const units = Math.round((Number(it.points) || 1) * 100), a = resolved[idx];
      possible += units;
      if (a && (a.status === 'ok' || a.status === 'bad')) {
        answered++; answeredPossible += units;
        if (a.status === 'ok') { score++; earned += units; }
      }
    });
    const complete = answered === items.length;
    return {score, total: items.length, answered, skipped: items.length - answered, complete,
      earnedPoints: earned / 100, maxPoints: possible / 100, answeredPoints: answeredPossible / 100,
      unansweredPoints: (possible - answeredPossible) / 100,
      pct: complete && possible ? Math.round(earned / possible * 100) : null,
      answeredPct: answeredPossible ? Math.round(earned / answeredPossible * 100) : null};
  }

  const xpFor = (score, total) => score * 10 + (total > 0 ? 10 : 0);
  // Records a finished full run, or updates the existing runId entry when revisiting skipped questions.
  function recordAttempt(mObj, score, total, timeSec, rId) {
    const lib = LS.get(LIB_KEY, {});
    if (!lib.guest) lib.guest = 'زائر-' + String(Math.floor(1000 + Math.random() * 9000));
    const metrics = practiceSummary(mObj.items, answers);
    const pct = metrics.pct;
    const xpEarned = xpFor(score, total);
    if (!Array.isArray(lib.history)) lib.history = [];
    const prevIdx = lib.history.findIndex(h => h && h.runId === rId && h.modelId === mObj.id);
    if (prevIdx >= 0) {
      const prev = lib.history[prevIdx];
      lib.xp = Math.max(0, (Number(lib.xp) || 0) - (Number(prev.xp) || xpFor(Number(prev.score) || 0, Number(prev.total) || 0)) + xpEarned);
      lib.history[prevIdx] = {...prev, ...metrics, timeSec, xp: xpEarned, at: Date.now()};
      if (metrics.complete && pct !== null) lib.best = Math.max(Number(lib.best) || 0, pct);
      LS.set(LIB_KEY, lib);
      return {...metrics, xpEarned};
    }
    lib.tests = (Number(lib.tests) || 0) + 1;
    if (metrics.complete && pct !== null) lib.best = Math.max(Number(lib.best) || 0, pct);
    lib.xp = (Number(lib.xp) || 0) + xpEarned;

    const now = new Date();
    const today = dayKey(now);
    const yesterday = dayKey(new Date(now.getTime() - 86400000));
    if (lib.lastDay === today) lib.streak = Math.max(1, Number(lib.streak) || 1);
    else if (lib.lastDay === yesterday) lib.streak = (Number(lib.streak) || 0) + 1;
    else lib.streak = 1;
    lib.lastDay = today;

    lib.history.unshift({
      modelId: mObj.id,
      title: mObj.title,
      ...metrics,
      timeSec,
      xp: xpEarned,
      runId: rId,
      at: Date.now(),
    });
    lib.history = lib.history.slice(0, 100);
    LS.set(LIB_KEY, lib);
    return {...metrics, xpEarned};
  }

  // Player state
  const PLAY_DRAFT_PREFIX = 'wisaa_play_draft_v1:';
  const playDraftKey = mId => PLAY_DRAFT_PREFIX + String(mId || '');
  let fullModel = null;
  let model = null;       // active view (fullModel, or focused mistakes-only subset)
  let mistakesOnly = false;
  let mode = urlMode;     // 'practice' | 'exam'
  let cur = 0;
  let selectedChoice = null;
  let checking = false;
  let presentMode = false;
  let jumpOpen = false;
  let finished = false;
  let examSubmitted = false;
  let savedRun = false;
  let startedAt = Date.now();
  let runId = String(startedAt) + '-' + Math.floor(Math.random() * 1e6);
  const hintedItems = new Set();
  let learningSyncNote = '';
  let pendingCheck = null; // {idx, itemId, choice, clientAttemptId, assisted} persisted before fetch for F06 disconnect recovery
  let restoredDraftNotice = '';
  const newRunId = () => String(Date.now()) + '-' + Math.floor(Math.random() * 1e6);
  let runSummary = null;
  // answers[idx] = {status: 'ok'|'bad'|'skip'|'picked', choice?: number, correctIndex?: number, explanation?: string}
  let answers = [];
  let flagged = new Set();
  let practiceStreak = 0;
  let bestStreak = 0;
  let lastRenderedCur = -1;

  function readPlayDraft(mObj) {
    if (!mObj || !mObj.id || !Array.isArray(mObj.items) || !mObj.items.length) return null;
    const key = playDraftKey(mObj.id);
    let raw = null;
    try { raw = sessionStorage.getItem(key); } catch {}
    if (!raw) { try { raw = localStorage.getItem(key); } catch {} }
    if (!raw) return null;
    try {
      const d = JSON.parse(raw);
      if (!d || d.v !== 1 || d.modelId !== mObj.id || typeof d.runId !== 'string' || !d.runId) return null;
      if (!Array.isArray(d.itemIds) || d.itemIds.length !== mObj.items.length || d.itemIds.some((id, i) => id !== mObj.items[i].id)) return null;
      if (!Array.isArray(d.answers) || d.answers.length !== mObj.items.length) return null;
      if (Date.now() - Number(d.savedAt || 0) > 7 * 86400_000) return null;
      const hasProgress = d.answers.some(a => a && a.status) || Boolean(d.pendingCheck);
      return hasProgress ? d : null;
    } catch { return null; }
  }
  function savePlayDraft() {
    if (!model || !model.id || mistakesOnly || finished) return;
    const key = playDraftKey(model.id);
    const payload = JSON.stringify({
      v: 1, modelId: model.id, runId, mode, cur, startedAt,
      itemIds: model.items.map(it => it.id),
      answers, flagged: [...flagged], hinted: [...hintedItems],
      practiceStreak, bestStreak, pendingCheck, savedAt: Date.now(),
    });
    try { sessionStorage.setItem(key, payload); } catch {}
    try { localStorage.setItem(key, payload); } catch {}
  }
  function clearPlayDraft(mId) {
    const key = playDraftKey(mId || model?.id || modelId);
    try { sessionStorage.removeItem(key); } catch {}
    try { localStorage.removeItem(key); } catch {}
  }

  // Practice-only calculator, scratchpad & read-aloud state (strictly hidden in exam simulation mode)
  let calcOpen = false;
  let calcExpr = '';
  let calcResult = '0';
  let calcError = '';
  let scratchText = '';
  let stemSpeaking = false;
  let stemSpeechToken = 0;

  // Safe recursive-descent arithmetic parser (ZERO eval / ZERO Function — 100% CSP 'self')
  function evalMathExpr(raw) {
    const norm = String(raw || '')
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/٫/g, '.')
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .replace(/[−–—]/g, '-')
      .replace(/\s+/g, '');
    if (!norm) return {ok: true, value: 0, text: '0'};
    if (norm.length > 120 || !/^[0-9.+\-*/()]+$/.test(norm)) {
      return {ok: false, error: 'رموز غير مدعومة'};
    }
    const rawTokens = [];
    let i = 0;
    while (i < norm.length) {
      const ch = norm[i];
      if ((ch >= '0' && ch <= '9') || ch === '.') {
        let j = i;
        let dots = 0;
        while (j < norm.length && ((norm[j] >= '0' && norm[j] <= '9') || norm[j] === '.')) {
          if (norm[j] === '.') dots++;
          j++;
        }
        const numStr = norm.slice(i, j);
        if (dots > 1 || numStr === '.') return {ok: false, error: 'رقم غير صالح'};
        rawTokens.push({t: 'num', v: Number(numStr)});
        i = j;
      } else {
        rawTokens.push({t: 'op', v: ch});
        i++;
      }
    }
    const tokens = [];
    for (let k = 0; k < rawTokens.length; k++) {
      const curT = rawTokens[k];
      const prevT = tokens[tokens.length - 1];
      if (prevT) {
        const prevIsVal = prevT.t === 'num' || (prevT.t === 'op' && prevT.v === ')');
        const curIsStart = curT.t === 'num' || (curT.t === 'op' && curT.v === '(');
        if (prevIsVal && curIsStart) tokens.push({t: 'op', v: '*'});
      }
      tokens.push(curT);
    }
    let pos = 0;
    let depth = 0;
    function parseExpr() {
      let left = parseTerm();
      while (pos < tokens.length && tokens[pos].t === 'op' && (tokens[pos].v === '+' || tokens[pos].v === '-')) {
        const op = tokens[pos++].v;
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    }
    function parseTerm() {
      let left = parseUnary();
      while (pos < tokens.length && tokens[pos].t === 'op' && (tokens[pos].v === '*' || tokens[pos].v === '/')) {
        const op = tokens[pos++].v;
        const right = parseUnary();
        if (op === '/') {
          if (Math.abs(right) < 1e-12) throw new Error('DIV0');
          left = left / right;
        } else {
          left = left * right;
        }
      }
      return left;
    }
    function parseUnary() {
      if (pos < tokens.length && tokens[pos].t === 'op' && (tokens[pos].v === '+' || tokens[pos].v === '-')) {
        const op = tokens[pos++].v;
        const v = parseUnary();
        return op === '-' ? -v : v;
      }
      return parsePrimary();
    }
    function parsePrimary() {
      if (pos >= tokens.length) throw new Error('SYNTAX');
      const tk = tokens[pos];
      if (tk.t === 'num') {
        pos++;
        return tk.v;
      }
      if (tk.t === 'op' && tk.v === '(') {
        if (++depth > 32) throw new Error('DEPTH');
        pos++;
        const v = parseExpr();
        if (pos >= tokens.length || tokens[pos].t !== 'op' || tokens[pos].v !== ')') throw new Error('PAREN');
        pos++;
        depth--;
        return v;
      }
      throw new Error('SYNTAX');
    }
    try {
      const val = parseExpr();
      if (pos !== tokens.length) return {ok: false, error: 'صيغة غير مكتملة'};
      if (!Number.isFinite(val) || Math.abs(val) > 1e15) return {ok: false, error: 'الناتج خارج النطاق'};
      const rounded = Math.round(val * 1e10) / 1e10;
      const clean = Object.is(rounded, -0) ? 0 : rounded;
      return {ok: true, value: clean, text: String(clean)};
    } catch (err) {
      if (err && err.message === 'DIV0') return {ok: false, error: 'لا يمكن القسمة على صفر'};
      if (err && err.message === 'PAREN') return {ok: false, error: 'تأكد من إغلاق الأقواس'};
      return {ok: false, error: 'تحقق من الصيغة الحسابية'};
    }
  }

  function syncStemReadBtn() {
    const btn = document.getElementById('wc-tts-read');
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(stemSpeaking));
    btn.classList.toggle('is-speaking', stemSpeaking);
    const lbl = btn.querySelector('span');
    if (lbl) lbl.textContent = stemSpeaking ? 'إيقاف القراءة' : 'اقرأ السؤال صوتيًا';
  }

  function stopStemRead() {
    stemSpeechToken += 1;
    if (stemSpeaking) {
      try { window.speechSynthesis?.cancel(); } catch {}
    }
    stemSpeaking = false;
    syncStemReadBtn();
  }

  function toggleStemRead(item) {
    if (mode === 'exam' || !item || !('speechSynthesis' in window)) return;
    if (stemSpeaking) {
      stopStemRead();
      return;
    }
    stopActiveAudio();
    const text = String(item.q || '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    const myTok = ++stemSpeechToken;
    stemSpeaking = true;
    syncStemReadBtn();
    const ltr = isMostlyLatin(item);
    const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    const voice = ltr
      ? (voices.find(v => /^en-US/i.test(v.lang)) || voices.find(v => /^en/i.test(v.lang)) || null)
      : (voices.find(v => /^ar-SA/i.test(v.lang)) || voices.find(v => /^ar/i.test(v.lang)) || null);
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice?.lang || (ltr ? 'en-US' : 'ar-SA');
    if (voice) u.voice = voice;
    u.rate = 0.94;
    const done = () => {
      if (myTok !== stemSpeechToken) return;
      stemSpeaking = false;
      syncStemReadBtn();
    };
    u.onend = done;
    u.onerror = done;
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch {
      done();
    }
  }

  // ---------------- STEP Listening Audio Engine ----------------
  let audioManifest = null;
  const localAudioMeta = new Map(); // clipId -> {clipId, durationSec, mimeType, speakerName, recordedAt, tier}
  const AUDIO_PLAYS_PREFIX = 'wisaa_play_audio_v1:';
  function loadPersistedPlayCounts(mId) {
    const map = new Map();
    if (!mId) return map;
    try {
      const raw = JSON.parse(sessionStorage.getItem(AUDIO_PLAYS_PREFIX + mId) || 'null');
      if (raw && typeof raw === 'object') {
        for (const [k, v] of Object.entries(raw)) {
          const n = Math.max(0, Math.trunc(Number(v) || 0));
          if (n > 0) map.set(k, n);
        }
      }
    } catch {}
    return map;
  }
  function persistPlayCounts(mId, map) {
    if (!mId || mode !== 'exam') return;
    try {
      sessionStorage.setItem(AUDIO_PLAYS_PREFIX + mId, JSON.stringify(Object.fromEntries(map.entries())));
    } catch {}
  }
  function clearPersistedPlayCounts(mId) {
    if (!mId) return;
    try { sessionStorage.removeItem(AUDIO_PLAYS_PREFIX + mId); } catch {}
  }
  let clipPlayCounts = new Map();   // clipId -> listens started during this run
  let transcriptOpen = new Set();   // clipId -> whether post-answer drawer is open
  let endTranscriptsOpen = true;
  let audioSlow = false;
  let activeAudio = {
    clipId: null,
    kind: null, // 'media' | 'tts'
    el: null,
    blobUrl: null,
    state: 'idle', // 'idle' | 'playing' | 'paused'
    currentTime: 0,
    duration: 0,
    ttsTimer: null,
    ttsStartMs: 0,
    ttsElapsedBase: 0,
    ttsRunId: 0,
    statusMsg: '',
    statusTone: 'info',
    downgradedToTts: false,
  };

  function fmtTimeLtr(sec) {
    const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function isSafeAudioUrl(u) {
    const s = String(u || '').trim();
    if (!s || s.includes('..')) return false;
    if (/^\/(?!\/)[a-zA-Z0-9/_.-]+\.(?:mp3|webm|wav|ogg|m4a)$/i.test(s)) return true;
    try {
      const parsed = new URL(s, location.origin);
      if (parsed.origin === location.origin && /\.(?:mp3|webm|wav|ogg|m4a)$/i.test(parsed.pathname)) return true;
    } catch {}
    return false;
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

  async function loadLocalAudioIndex() {
    const db = await openAudioDb();
    if (!db) return;
    await new Promise(resolve => {
      try {
        const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
        const store = tx.objectStore(AUDIO_STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => {
          localAudioMeta.clear();
          for (const rec of req.result || []) {
            if (rec && rec.clipId && rec.blob) {
              localAudioMeta.set(rec.clipId, {
                clipId: rec.clipId,
                durationSec: Number(rec.durationSec) || 0,
                mimeType: rec.mimeType || 'audio/webm',
                speakerName: rec.speakerName || '',
                recordedAt: rec.recordedAt || null,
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
  }

  async function getLocalAudioBlob(clipId) {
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

  function resolveItemAudioSpec(item, mObj) {
    if (!item || !mObj) return null;
    const ps = item.p && mObj.passages ? mObj.passages[item.p] : null;
    const explicitClipId = String(item.audioClipId || (ps && ps.audioClipId) || '').trim();
    const explicitUrl = String(item.audioUrl || (ps && ps.audioUrl) || '').trim();
    const isListenPassage = Boolean(
      item.p && (/^step-listen-\d+$/i.test(item.p) || /^audio-/i.test(item.p) || (audioManifest && audioManifest.clips && audioManifest.clips[item.p])),
    );
    if (!explicitClipId && !explicitUrl && !isListenPassage) return null;

    const clipId = explicitClipId || (isListenPassage ? item.p : ('clip-' + item.id));
    const mClip = (audioManifest && audioManifest.clips && audioManifest.clips[clipId]) || null;
    const localMeta = localAudioMeta.get(clipId) || null;
    const transcript = String(item.transcript || (ps && ps.text) || (mClip && mClip.transcript) || '').trim();
    const title = String((ps && ps.title) || (mClip && mClip.title) || 'STEP Listening Clip').trim();
    const titleAr = String((mClip && mClip.titleAr) || '').trim();
    const maxReplays = Math.max(1, Number(item.maxReplaysExam || (mClip && mClip.maxReplaysExam) || 2));
    const estDur = Math.max(6, Math.round(((transcript.split(/\s+/).filter(Boolean).length || 24) / 2.6)));

    let tier = 'tts_fallback';
    let source = 'web_speech_tts';
    let audioUrl = null;
    let speakerName = '';
    if (localMeta) {
      tier = 'recorded_human';
      source = 'local_indexeddb';
      speakerName = localMeta.speakerName || '';
    } else if (explicitUrl && isSafeAudioUrl(explicitUrl)) {
      audioUrl = explicitUrl;
      source = 'hosted_audio';
      const rawTier = item.audioTier || (ps && ps.audioTier) || (mClip && mClip.tier) || 'studio_generated';
      tier = rawTier === 'recorded_human' ? 'recorded_human' : rawTier === 'studio_audio' ? 'studio_audio' : 'studio_generated';
    } else if (mClip && mClip.audioUrl && isSafeAudioUrl(mClip.audioUrl)) {
      audioUrl = mClip.audioUrl;
      source = 'hosted_audio';
      tier = mClip.tier === 'recorded_human' ? 'recorded_human' : mClip.tier === 'studio_audio' ? 'studio_audio' : 'studio_generated';
      speakerName = mClip.recordedBy || '';
    } else if (!mClip && /^step-listen-[123]$/i.test(clipId)) {
      // Static-asset studio_generated MP3 route (auto-downgrades cleanly to tts_fallback if asset fetch fails).
      audioUrl = '/api/wisaa/audio/clip/' + clipId + '.mp3';
      source = 'hosted_audio';
      tier = 'studio_generated';
    }
    if (activeAudio.clipId === clipId && activeAudio.downgradedToTts) {
      tier = 'tts_fallback';
      source = 'web_speech_tts';
    }
    const prov = AUDIO_PROVENANCE[tier] || AUDIO_PROVENANCE.tts_fallback;
    return {
      clipId,
      title,
      titleAr,
      transcript,
      lang: String(item.lang || (mClip && mClip.lang) || 'en-US'),
      durationSec: Number(localMeta?.durationSec || mClip?.durationSec || estDur),
      maxReplays,
      tier: prov.tier,
      provenanceLabelAr: prov.labelAr,
      provenanceTone: prov.tone,
      source,
      audioUrl,
      speakerName,
    };
  }

  function hasAudioItems(mObj) {
    if (!mObj || !Array.isArray(mObj.items)) return false;
    return mObj.items.some(it => Boolean(resolveItemAudioSpec(it, mObj)));
  }

  function stopActiveAudio({preserveStatus = false} = {}) {
    stopStemRead();
    activeAudio.ttsRunId += 1;
    if (activeAudio.ttsTimer) {
      clearInterval(activeAudio.ttsTimer);
      activeAudio.ttsTimer = null;
    }
    if (activeAudio.el) {
      try { activeAudio.el.pause(); activeAudio.el.src = ''; } catch {}
      activeAudio.el = null;
    }
    if (activeAudio.blobUrl) {
      try { URL.revokeObjectURL(activeAudio.blobUrl); } catch {}
      activeAudio.blobUrl = null;
    }
    try { window.speechSynthesis?.cancel(); } catch {}
    activeAudio.state = 'idle';
    activeAudio.kind = null;
    activeAudio.currentTime = 0;
    activeAudio.ttsElapsedBase = 0;
    if (!preserveStatus) {
      activeAudio.statusMsg = '';
      activeAudio.statusTone = 'info';
    }
  }

  function syncPlayerDom(spec) {
    const playBtn = document.getElementById('wc-audio-play');
    const seekEl = document.getElementById('wc-audio-seek');
    const fillEl = document.getElementById('wc-audio-fill');
    const timeEl = document.getElementById('wc-audio-time');
    const replayEl = document.getElementById('wc-audio-replay');
    const statusEl = document.getElementById('wc-audio-status');
    const slowBtn = document.getElementById('wc-audio-slow');
    const isSame = activeAudio.clipId === spec.clipId;
    const isPlaying = isSame && activeAudio.state === 'playing';
    const isPaused = isSame && activeAudio.state === 'paused';
    const used = clipPlayCounts.get(spec.clipId) || 0;
    const examLocked = mode === 'exam' && !examSubmitted && !finished;
    const exhausted = examLocked && used >= spec.maxReplays && !isPlaying && !isPaused;
    const dur = Math.max(1, (isSame && activeAudio.duration > 0) ? activeAudio.duration : spec.durationSec);
    const curT = isSame ? Math.min(dur, Math.max(0, activeAudio.currentTime)) : 0;
    const pct = Math.min(100, Math.round((curT / dur) * 100));

    if (playBtn) {
      playBtn.disabled = exhausted;
      playBtn.setAttribute('aria-label', isPlaying ? 'إيقاف مؤقت' : isPaused ? 'متابعة الاستماع' : 'تشغيل المقطع الصوتي');
      playBtn.setAttribute('aria-pressed', String(isPlaying));
      playBtn.replaceChildren(iconSvg(isPlaying ? 'pause' : 'play', 18), el('span', '', isPlaying ? 'إيقاف مؤقت' : isPaused ? 'متابعة' : exhausted ? 'اكتمل الاستماع' : 'استمع'));
    }
    if (fillEl) fillEl.style.inlineSize = pct + '%';
    if (seekEl) {
      seekEl.value = String(pct);
      seekEl.disabled = examLocked || activeAudio.kind !== 'media' || !isSame;
    }
    if (timeEl) timeEl.textContent = fmtTimeLtr(curT) + ' / ' + fmtTimeLtr(dur);
    if (replayEl) {
      replayEl.textContent = examLocked
        ? 'الاستماع ' + AR(used) + ' من ' + AR(spec.maxReplays)
        : (used > 0 ? 'مرات الاستماع: ' + AR(used) + ' (تدريب مفتوح)' : 'استماع مفتوح في وضع التدريب');
      replayEl.dataset.replayCount = String(used);
      replayEl.classList.toggle('is-limit', exhausted);
    }
    if (slowBtn) {
      slowBtn.setAttribute('aria-pressed', String(audioSlow));
      slowBtn.classList.toggle('is-on', audioSlow);
    }
    const tierEl = document.getElementById('wc-audio-tier');
    if (tierEl && isSame && activeAudio.downgradedToTts) {
      const fb = AUDIO_PROVENANCE.tts_fallback;
      tierEl.textContent = fb.labelAr;
      tierEl.dataset.audioTier = fb.tier;
      tierEl.className = 'wa-tier-pill wa-tier--' + fb.tone;
    }
    if (statusEl) {
      const msg = isSame && activeAudio.statusMsg
        ? activeAudio.statusMsg
        : exhausted
          ? 'استُنفدت محاولتا الاستماع المسموحتان لهذا المقطع في وضع المحاكاة.'
          : '';
      statusEl.textContent = msg;
      statusEl.hidden = !msg;
      statusEl.className = 'wa-player-status' + (activeAudio.statusTone === 'warn' ? ' is-warn' : '');
    }
  }

  function startTtsPlayback(spec, onRollBackCount) {
    if (!('speechSynthesis' in window)) {
      onRollBackCount();
      activeAudio.statusMsg = 'المتصفح لا يدعم النطق التلقائي؛ يمكنك تسجيل صوت بشري من مختبر الكلمات لتشغيل هذا المقطع مباشرة.';
      activeAudio.statusTone = 'warn';
      syncPlayerDom(spec);
      return;
    }
    const allVoices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    const enVoices = allVoices.filter(v => /^en/i.test(v.lang));
    const voice = enVoices.find(v => /en-US/i.test(v.lang)) || enVoices.find(v => /en-GB/i.test(v.lang)) || enVoices[0] || null;
    if (!spec.transcript) {
      onRollBackCount();
      activeAudio.statusMsg = 'لا يتوفر نص لهذا المقطع الصوتي.';
      activeAudio.statusTone = 'warn';
      syncPlayerDom(spec);
      return;
    }
    const runToken = ++activeAudio.ttsRunId;
    const estDur = Math.max(4, Math.round(spec.durationSec / (audioSlow ? 0.8 : 1)));
    activeAudio.clipId = spec.clipId;
    activeAudio.kind = 'tts';
    activeAudio.state = 'playing';
    activeAudio.currentTime = 0;
    activeAudio.duration = estDur;
    activeAudio.ttsStartMs = Date.now();
    activeAudio.ttsElapsedBase = 0;
    activeAudio.statusMsg = 'جارٍ تشغيل النطق التلقائي المؤقت…';
    activeAudio.statusTone = 'info';

    const u = new SpeechSynthesisUtterance(spec.transcript);
    u.lang = voice?.lang || spec.lang || 'en-US';
    if (voice) u.voice = voice;
    u.rate = audioSlow ? 0.78 : 0.94;
    let started = false;

    const startGuard = setTimeout(() => {
      if (!started && runToken === activeAudio.ttsRunId && activeAudio.state === 'playing') {
        stopActiveAudio({preserveStatus: true});
        onRollBackCount();
        activeAudio.clipId = spec.clipId;
        activeAudio.statusMsg = 'لا يتوفر صوت إنجليزي مثبّت على هذا المتصفح؛ سجّل صوتًا بشريًا في مختبر الكلمات أو ارفع ملف MP3.';
        activeAudio.statusTone = 'warn';
        syncPlayerDom(spec);
      }
    }, 3000);

    u.onstart = () => {
      if (runToken !== activeAudio.ttsRunId) return;
      started = true;
      clearTimeout(startGuard);
      activeAudio.ttsStartMs = Date.now();
      activeAudio.statusMsg = '';
      syncPlayerDom(spec);
    };
    u.onend = () => {
      clearTimeout(startGuard);
      if (runToken !== activeAudio.ttsRunId) return;
      if (activeAudio.ttsTimer) { clearInterval(activeAudio.ttsTimer); activeAudio.ttsTimer = null; }
      activeAudio.state = 'idle';
      activeAudio.currentTime = activeAudio.duration;
      activeAudio.statusMsg = '';
      syncPlayerDom(spec);
    };
    u.onerror = () => {
      clearTimeout(startGuard);
      if (runToken !== activeAudio.ttsRunId) return;
      if (!started) onRollBackCount();
      stopActiveAudio({preserveStatus: true});
      activeAudio.clipId = spec.clipId;
      activeAudio.statusMsg = 'تعذّر تشغيل النطق التلقائي على هذا الجهاز؛ يُنصح برفع تسجيل بشري أو ملف MP3.';
      activeAudio.statusTone = 'warn';
      syncPlayerDom(spec);
    };

    activeAudio.ttsTimer = setInterval(() => {
      if (runToken !== activeAudio.ttsRunId || activeAudio.state !== 'playing') return;
      const elapsed = activeAudio.ttsElapsedBase + (Date.now() - activeAudio.ttsStartMs) / 1000;
      activeAudio.currentTime = Math.min(activeAudio.duration * 0.96, elapsed);
      syncPlayerDom(spec);
    }, 200);

    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch {
      clearTimeout(startGuard);
      onRollBackCount();
      stopActiveAudio({preserveStatus: true});
      activeAudio.clipId = spec.clipId;
      activeAudio.statusMsg = 'تعذّر تشغيل النطق التلقائي على هذا المتصفح.';
      activeAudio.statusTone = 'warn';
    }
    syncPlayerDom(spec);
  }

  async function toggleAudioPlayback(spec) {
    const examLocked = mode === 'exam' && !examSubmitted && !finished;
    const isSame = activeAudio.clipId === spec.clipId;

    // Pause if currently playing this clip
    if (isSame && activeAudio.state === 'playing') {
      if (activeAudio.kind === 'media' && activeAudio.el) {
        activeAudio.el.pause();
        activeAudio.state = 'paused';
      } else if (activeAudio.kind === 'tts') {
        try {
          if (typeof window.speechSynthesis?.pause === 'function') {
            window.speechSynthesis.pause();
            activeAudio.ttsElapsedBase = activeAudio.currentTime;
            activeAudio.state = 'paused';
          } else {
            stopActiveAudio();
          }
        } catch {
          stopActiveAudio();
        }
      }
      syncPlayerDom(spec);
      return;
    }

    // Resume if paused on this clip
    if (isSame && activeAudio.state === 'paused') {
      if (activeAudio.kind === 'media' && activeAudio.el) {
        activeAudio.el.playbackRate = audioSlow ? 0.8 : 1.0;
        activeAudio.state = 'playing';
        activeAudio.el.play().catch(() => { activeAudio.state = 'paused'; syncPlayerDom(spec); });
        syncPlayerDom(spec);
        return;
      }
      if (activeAudio.kind === 'tts') {
        try {
          window.speechSynthesis.resume();
          activeAudio.ttsStartMs = Date.now();
          activeAudio.state = 'playing';
          syncPlayerDom(spec);
          return;
        } catch {
          stopActiveAudio();
        }
      }
    }

    // Starting a new listen
    const used = clipPlayCounts.get(spec.clipId) || 0;
    if (examLocked && used >= spec.maxReplays) {
      activeAudio.clipId = spec.clipId;
      activeAudio.statusMsg = 'استُنفدت محاولتا الاستماع المسموحتان لهذا المقطع في وضع المحاكاة.';
      activeAudio.statusTone = 'warn';
      syncPlayerDom(spec);
      return;
    }

    stopActiveAudio();
    const nextCount = used + 1;
    clipPlayCounts.set(spec.clipId, nextCount);
    persistPlayCounts(model?.id || modelId, clipPlayCounts);
    const rollbackCount = () => {
      const c = clipPlayCounts.get(spec.clipId) || 0;
      if (c > used) {
        clipPlayCounts.set(spec.clipId, used);
        persistPlayCounts(model?.id || modelId, clipPlayCounts);
      }
    };

    // Tier 1: Local human recording in IndexedDB
    if (spec.source === 'local_indexeddb') {
      const rec = await getLocalAudioBlob(spec.clipId);
      if (rec && rec.blob) {
        const blobUrl = URL.createObjectURL(rec.blob);
        const audio = new Audio(blobUrl);
        audio.muted = muted;
        audio.playbackRate = audioSlow ? 0.8 : 1.0;
        activeAudio.clipId = spec.clipId;
        activeAudio.kind = 'media';
        activeAudio.el = audio;
        activeAudio.blobUrl = blobUrl;
        activeAudio.state = 'playing';
        activeAudio.duration = Number(rec.durationSec) || spec.durationSec;
        activeAudio.currentTime = 0;
        activeAudio.downgradedToTts = false;
        audio.addEventListener('loadedmetadata', () => {
          if (Number.isFinite(audio.duration) && audio.duration > 0) activeAudio.duration = audio.duration;
          syncPlayerDom(spec);
        });
        audio.addEventListener('timeupdate', () => {
          if (activeAudio.el !== audio) return;
          activeAudio.currentTime = audio.currentTime;
          syncPlayerDom(spec);
        });
        audio.addEventListener('ended', () => {
          if (activeAudio.el !== audio) return;
          activeAudio.state = 'idle';
          activeAudio.currentTime = activeAudio.duration;
          syncPlayerDom(spec);
        });
        audio.addEventListener('error', () => {
          if (activeAudio.el !== audio) return;
          stopActiveAudio();
          activeAudio.clipId = spec.clipId;
          activeAudio.downgradedToTts = true;
          startTtsPlayback({...spec, source: 'web_speech_tts', tier: 'tts_fallback'}, rollbackCount);
        });
        audio.play().catch(() => {
          rollbackCount();
          stopActiveAudio({preserveStatus: true});
          activeAudio.clipId = spec.clipId;
          activeAudio.statusMsg = 'تعذّر تشغيل التسجيل البشري؛ اضغط مجددًا للسماح بالصوت.';
          activeAudio.statusTone = 'warn';
          syncPlayerDom(spec);
        });
        syncPlayerDom(spec);
        return;
      }
    }

    // Tier 1/2: Hosted real audio file (MP3/WebM/WAV)
    if (spec.source === 'hosted_audio' && spec.audioUrl) {
      const audio = new Audio(spec.audioUrl);
      audio.muted = muted;
      audio.playbackRate = audioSlow ? 0.8 : 1.0;
      activeAudio.clipId = spec.clipId;
      activeAudio.kind = 'media';
      activeAudio.el = audio;
      activeAudio.state = 'playing';
      activeAudio.duration = spec.durationSec;
      activeAudio.currentTime = 0;
      activeAudio.downgradedToTts = false;
      audio.addEventListener('loadedmetadata', () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) activeAudio.duration = audio.duration;
        syncPlayerDom(spec);
      });
      audio.addEventListener('timeupdate', () => {
        if (activeAudio.el !== audio) return;
        activeAudio.currentTime = audio.currentTime;
        syncPlayerDom(spec);
      });
      audio.addEventListener('ended', () => {
        if (activeAudio.el !== audio) return;
        activeAudio.state = 'idle';
        activeAudio.currentTime = activeAudio.duration;
        syncPlayerDom(spec);
      });
      audio.addEventListener('error', () => {
        if (activeAudio.el !== audio) return;
        stopActiveAudio();
        activeAudio.clipId = spec.clipId;
        activeAudio.downgradedToTts = true;
        startTtsPlayback({...spec, source: 'web_speech_tts', tier: 'tts_fallback'}, rollbackCount);
      });
      audio.play().catch(() => {
        stopActiveAudio();
        activeAudio.clipId = spec.clipId;
        activeAudio.downgradedToTts = true;
        startTtsPlayback({...spec, source: 'web_speech_tts', tier: 'tts_fallback'}, rollbackCount);
      });
      syncPlayerDom(spec);
      return;
    }

    // Tier 3: Honest Web Speech TTS fallback
    startTtsPlayback(spec, rollbackCount);
  }

  function renderAudioPlayer(spec, {allowTranscript = false} = {}) {
    const examLocked = mode === 'exam' && !examSubmitted && !finished;
    const used = clipPlayCounts.get(spec.clipId) || 0;
    const isSame = activeAudio.clipId === spec.clipId;
    const isPlaying = isSame && activeAudio.state === 'playing';
    const isPaused = isSame && activeAudio.state === 'paused';
    const exhausted = examLocked && used >= spec.maxReplays && !isPlaying && !isPaused;

    const wrap = el('section', 'wa-player');
    wrap.id = 'wc-audio-player';
    wrap.dataset.clipId = spec.clipId;
    wrap.dataset.audioTier = spec.tier;
    wrap.setAttribute('aria-label', 'مشغّل المقطع الصوتي');

    const top = el('div', 'wa-player-top');
    const titleWrap = el('div', 'wa-player-title');
    const badgeIcon = el('span', 'wa-player-ico');
    badgeIcon.append(iconSvg('headphones', 18));
    const titleTexts = el('div', 'wa-player-headings');
    const enTitle = el('strong', '', spec.title);
    enTitle.dir = 'ltr';
    titleTexts.append(enTitle);
    if (spec.titleAr) titleTexts.append(el('small', '', spec.titleAr));
    titleWrap.append(badgeIcon, titleTexts);

    const pills = el('div', 'wa-player-pills');
    const tierPill = el('span', 'wa-tier-pill wa-tier--' + spec.provenanceTone, spec.provenanceLabelAr);
    tierPill.id = 'wc-audio-tier';
    tierPill.dataset.audioTier = spec.tier;
    if (spec.speakerName) tierPill.title = 'بصوت: ' + spec.speakerName;

    const replayPill = el('span', 'wa-replay-pill' + (exhausted ? ' is-limit' : ''));
    replayPill.id = 'wc-audio-replay';
    replayPill.dataset.replayCount = String(used);
    replayPill.dataset.replayMax = String(spec.maxReplays);
    replayPill.textContent = examLocked
      ? 'الاستماع ' + AR(used) + ' من ' + AR(spec.maxReplays)
      : (used > 0 ? 'مرات الاستماع: ' + AR(used) + ' (تدريب مفتوح)' : 'استماع مفتوح في وضع التدريب');

    pills.append(tierPill, replayPill);
    top.append(titleWrap, pills);
    wrap.append(top);

    const controls = el('div', 'wa-controls');
    const playBtn = el('button', 'wa-play-btn');
    playBtn.type = 'button';
    playBtn.id = 'wc-audio-play';
    playBtn.disabled = exhausted;
    playBtn.setAttribute('aria-pressed', String(isPlaying));
    playBtn.setAttribute('aria-label', isPlaying ? 'إيقاف مؤقت' : 'تشغيل المقطع الصوتي');
    playBtn.append(iconSvg(isPlaying ? 'pause' : 'play', 18), el('span', '', isPlaying ? 'إيقاف مؤقت' : isPaused ? 'متابعة' : exhausted ? 'اكتمل الاستماع' : 'استمع'));
    playBtn.addEventListener('click', () => { toggleAudioPlayback(spec); });

    const trackWrap = el('div', 'wa-progress-wrap');
    trackWrap.dir = 'ltr';
    const track = el('div', 'wa-progress-track');
    const fill = el('i', 'wa-progress-fill');
    fill.id = 'wc-audio-fill';
    const dur = Math.max(1, (isSame && activeAudio.duration > 0) ? activeAudio.duration : spec.durationSec);
    const curT = isSame ? Math.min(dur, Math.max(0, activeAudio.currentTime)) : 0;
    const pct = Math.min(100, Math.round((curT / dur) * 100));
    fill.style.inlineSize = pct + '%';
    track.append(fill);

    const seek = el('input', 'wa-progress-range');
    seek.type = 'range';
    seek.id = 'wc-audio-seek';
    seek.min = '0';
    seek.max = '100';
    seek.value = String(pct);
    seek.disabled = examLocked || activeAudio.kind !== 'media' || !isSame;
    seek.setAttribute('aria-label', 'شريط تقدم الصوت');
    seek.addEventListener('input', () => {
      if (examLocked || activeAudio.kind !== 'media' || !activeAudio.el) return;
      const targetSec = (Number(seek.value) / 100) * Math.max(1, activeAudio.duration || spec.durationSec);
      activeAudio.el.currentTime = targetSec;
      activeAudio.currentTime = targetSec;
      syncPlayerDom(spec);
    });
    trackWrap.append(track, seek);

    const timeEl = el('span', 'wa-time', fmtTimeLtr(curT) + ' / ' + fmtTimeLtr(dur));
    timeEl.id = 'wc-audio-time';
    timeEl.dir = 'ltr';

    const slowBtn = el('button', 'wa-speed-btn' + (audioSlow ? ' is-on' : ''), '0.8×');
    slowBtn.type = 'button';
    slowBtn.id = 'wc-audio-slow';
    slowBtn.dir = 'ltr';
    slowBtn.title = 'إبطاء سرعة التشغيل إلى 0.8×';
    slowBtn.setAttribute('aria-label', 'سرعة أبطأ 0.8×');
    slowBtn.setAttribute('aria-pressed', String(audioSlow));
    slowBtn.addEventListener('click', () => {
      audioSlow = !audioSlow;
      if (activeAudio.kind === 'media' && activeAudio.el) {
        activeAudio.el.playbackRate = audioSlow ? 0.8 : 1.0;
      }
      syncPlayerDom(spec);
    });

    controls.append(playBtn, trackWrap, timeEl, slowBtn);
    wrap.append(controls);

    const statusEl = el('p', 'wa-player-status');
    statusEl.id = 'wc-audio-status';
    statusEl.setAttribute('aria-live', 'polite');
    statusEl.hidden = true;
    wrap.append(statusEl);

    // Post-Answer / Post-Submit Transcript Drawer
    if (spec.transcript) {
      if (!allowTranscript) {
        const lockedBox = el('div', 'wa-transcript-locked');
        lockedBox.dataset.transcriptState = 'locked';
        lockedBox.append(
          iconSvg('lock', 15),
          el('span', '', examLocked
            ? 'النص الصوتي (Transcript) مخفي أثناء وضع المحاكاة بالوقت، وسيُفتح تلقائيًا بعد تسليم الاختبار لمراجعة كل كلمة سمعتها.'
            : 'النص الصوتي (Transcript) مخفي قبل الإجابة لتدريب مهارة الاستماع أولًا، ويُفتح فور التحقق من إجابتك.'),
        );
        wrap.append(lockedBox);
      } else {
        const isOpen = transcriptOpen.has(spec.clipId);
        const drawer = el('div', 'wa-transcript');
        drawer.dataset.transcriptState = 'unlocked';
        const toggleBtn = el('button', 'wa-transcript-toggle');
        toggleBtn.type = 'button';
        toggleBtn.id = 'wc-transcript-toggle';
        toggleBtn.dataset.waTranscriptToggle = '1';
        toggleBtn.setAttribute('aria-expanded', String(isOpen));
        toggleBtn.setAttribute('aria-controls', 'wc-transcript-body');
        toggleBtn.append(iconSvg('fileText', 16), el('span', '', isOpen ? 'إخفاء النص الصوتي (Transcript)' : 'عرض النص الصوتي (Transcript) للتحقق'));
        const body = el('div', 'wa-transcript-body');
        body.id = 'wc-transcript-body';
        body.dir = 'ltr';
        body.hidden = !isOpen;
        body.append(el('p', '', spec.transcript));
        toggleBtn.addEventListener('click', () => {
          if (transcriptOpen.has(spec.clipId)) transcriptOpen.delete(spec.clipId);
          else transcriptOpen.add(spec.clipId);
          const nowOpen = transcriptOpen.has(spec.clipId);
          toggleBtn.setAttribute('aria-expanded', String(nowOpen));
          toggleBtn.querySelector('span').textContent = nowOpen ? 'إخفاء النص الصوتي (Transcript)' : 'عرض النص الصوتي (Transcript) للتحقق';
          body.hidden = !nowOpen;
        });
        drawer.append(toggleBtn, body);
        wrap.append(drawer);
      }
    }

    syncPlayerDom(spec);
    return wrap;
  }

  window.addEventListener('pagehide', () => stopActiveAudio());

  // Exam timer
  let examSecondsTotal = 0;
  let examSecondsLeft = 0;
  let examTimerId = null;

  function stopTimer() {
    if (examTimerId) {
      clearInterval(examTimerId);
      examTimerId = null;
    }
  }
  function defaultDurationSec(mObj) {
    const mins = Number(mObj && mObj.durationMin);
    if (Number.isFinite(mins) && mins >= 5 && mins <= 180) return Math.round(mins * 60);
    return Math.max(10, Math.round(((mObj && mObj.items ? mObj.items.length : 10) * 1.5))) * 60;
  }
  function examDeadlineKey() {
    return 'wisaa_exam_deadline_v1:' + String(model?.id || modelId || 'default');
  }
  function clearExamDeadline() {
    try { localStorage.removeItem(examDeadlineKey()); } catch {}
  }
  function startExamTimer() {
    stopTimer();
    examSecondsTotal = defaultDurationSec(model);
    const key = examDeadlineKey();
    let deadline = 0;
    try { deadline = Number(localStorage.getItem(key) || 0); } catch {}
    const now = Date.now();
    if (!Number.isFinite(deadline) || deadline <= now || deadline - now > (examSecondsTotal + 60) * 1000) {
      deadline = now + examSecondsTotal * 1000;
      try { localStorage.setItem(key, String(deadline)); } catch {}
    }
    examSecondsLeft = Math.max(0, Math.ceil((deadline - now) / 1000));
    const badge0 = document.getElementById('wc-play-timer');
    if (badge0) {
      badge0.textContent = fmtDuration(examSecondsLeft);
      badge0.classList.toggle('is-low', examSecondsLeft <= 120);
    }
    examTimerId = setInterval(() => {
      if (finished || mode !== 'exam') { stopTimer(); clearExamDeadline(); return; }
      examSecondsLeft = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      const badge = document.getElementById('wc-play-timer');
      if (badge) {
        badge.textContent = fmtDuration(examSecondsLeft);
        badge.classList.toggle('is-low', examSecondsLeft <= 120);
      }
      if (examSecondsLeft === 0) {
        stopTimer();
        clearExamDeadline();
        submitExamBatch(true);
      }
    }, 1000);
  }

  function hasAnyActivity() {
    return answers.some(a => a && (a.status === 'ok' || a.status === 'bad' || a.status === 'picked'));
  }

  function syncAiFabVisibility() {
    const fab = document.getElementById('wisaa-ai-fab');
    const drawer = document.getElementById('wisaa-ai-drawer');
    const hideHelp = (mode === 'exam' && !finished && !examSubmitted) || !drawer;
    if (fab) fab.hidden = hideHelp;
    if (drawer && hideHelp) drawer.hidden = true;
  }

  function syncLearnerHelpDrawer() {
    syncAiFabVisibility();
    const out = document.getElementById('wisaa-ai-output');
    if (!out || !model || !model.items.length) return;
    if (mode === 'exam' && !finished && !examSubmitted) {
      out.replaceChildren(el('p', 'wisaa-muted', 'المساعدة والتلميحات مغلقة أثناء وضع المحاكاة بالوقت.'));
      return;
    }
    if (finished || (mode === 'exam' && examSubmitted)) {
      out.replaceChildren(el('p', 'wisaa-muted', 'انتهى الاختبار. يمكنك مراجعة تحليل مهاراتك أدناه أو مراجعة الأسئلة التي تحتاج تدريبًا.'));
      return;
    }
    const item = model.items[cur];
    if (!item) return;
    const nodes = [];
    if (item.s) nodes.push(el('p', '', 'المهارة: ' + item.s));
    if (item.h) nodes.push(el('p', '', item.h));
    else nodes.push(el('p', 'wisaa-muted', 'اقرأ السؤال والخيارات بتأنٍ، واستبعد الخيارات غير المنطقية قبل التحقق.'));
    nodes.push(el('p', 'wisaa-muted', 'تلميح توجيهي فقط — لا تُكشف الإجابة الصحيحة إلا بعد اختيارك والضغط على «تحقق من الإجابة».'));
    out.replaceChildren(...nodes);
  }

  const aiFab = document.getElementById('wisaa-ai-fab');
  if (aiFab) {
    aiFab.addEventListener('click', () => {
      setTimeout(() => {
        const drawer = document.getElementById('wisaa-ai-drawer');
        if (drawer && !drawer.hidden) syncLearnerHelpDrawer();
      }, 0);
    });
  }

  function isMostlyLatin(item) {
    const txt = (item.q || '') + ' ' + (item.o || []).join(' ');
    const latin = (txt.match(/[A-Za-z]/g) || []).length;
    const arabic = (txt.match(/[\u0600-\u06FF]/g) || []).length;
    return latin > arabic * 2 && latin > 8;
  }

  // Pure-DOM Math/BiDi formatter: guarantees every arithmetic expression, fraction, equation,
  // coordinate or signed number is isolated inside <bdi dir="ltr"> so RTL NEVER reverses `3.25 − 1.8`.
  const BIDI_AR_INDIC_RE = /[\u0660-\u0669]+(?:[٬,][\u0660-\u0669]{3}(?![\u0660-\u0669]))*(?:[.٫][\u0660-\u0669]+)?/g;
  const BIDI_ALG_PRE = /(?:^|[\s0-9\u0660-\u0669:،(])[سصعنهك][²³]?\s*[+−–—\-×÷]?\s*$/;
  const BIDI_ALG_POST = /^\s*[سصعنهك](?![\u0621-\u064A])/;
  const BIDI_MATH_RE = /((?:(?:[±−\-]\s*)?(?:[0-9\u0660-\u0669]+(?:[٬,][0-9\u0660-\u0669]{3})*(?:[.٫][0-9\u0660-\u0669]+)?|[A-Za-zπ][0-9²³⁴⁵⁶⁷⁸⁹⁰¹]*|\([^()]{1,28}\))(?:\s*(?:<=|>=|≤|≥|≠|=|<|>|\+|[−–—\-]|×|÷|·|\*|\/|\^)\s*(?:[±−\-]\s*)?(?:[0-9\u0660-\u0669]+(?:[٬,][0-9\u0660-\u0669]{3})*(?:[.٫][0-9\u0660-\u0669]+)?|[A-Za-zπ][0-9²³⁴⁵⁶⁷⁸⁹⁰¹]*|\([^()]{1,28}\)))+)|(?<![A-Za-z0-9_\u0660-\u0669])(?:[±−\-]\s*[0-9\u0660-\u0669]+(?:[.٫][0-9\u0660-\u0669]+)?|[0-9\u0660-\u0669]+\/[0-9\u0660-\u0669]+|\(\s*[−\-]?[0-9\u0660-\u0669A-Za-z]+(?:[.٫][0-9\u0660-\u0669]+)?(?:\s*[,،]\s*[−\-]?[0-9\u0660-\u0669A-Za-z]+(?:[.٫][0-9\u0660-\u0669]+)?){1,3}\s*\))(?![A-Za-z0-9_\u0660-\u0669]))/g;

  function appendIsolatedMathInner(target, str) {
    if (!/[\u0660-\u0669]/.test(str)) {
      target.append(document.createTextNode(str));
      return;
    }
    BIDI_AR_INDIC_RE.lastIndex = 0;
    let last = 0, m;
    while ((m = BIDI_AR_INDIC_RE.exec(str)) !== null) {
      if (m.index > last) target.append(document.createTextNode(str.slice(last, m.index)));
      const an = el('span', 'w-an', m[0]);
      an.dir = 'ltr';
      target.append(an);
      last = m.index + m[0].length;
    }
    if (last < str.length) target.append(document.createTextNode(str.slice(last)));
  }

  function appendFallbackBidiText(parent, str) {
    BIDI_MATH_RE.lastIndex = 0;
    let last = 0, m;
    while ((m = BIDI_MATH_RE.exec(str)) !== null) {
      const raw = m[0];
      const pre = str.slice(0, m.index);
      const post = str.slice(m.index + raw.length);
      if (BIDI_ALG_PRE.test(pre) || BIDI_ALG_POST.test(post)) continue;
      if (m.index > last) parent.append(document.createTextNode(str.slice(last, m.index)));
      const bdi = el('bdi', 'w-math');
      bdi.dir = 'ltr';
      appendIsolatedMathInner(bdi, raw);
      parent.append(bdi);
      last = m.index + raw.length;
    }
    if (last < str.length) parent.append(document.createTextNode(str.slice(last)));
  }

  function appendMathNodes(parent, text, ltrPara) {
    const s = String(text ?? '');
    if (!s) return;
    if (window.WisaaMath?.appendMathNodes) {
      const frag = document.createDocumentFragment();
      window.WisaaMath.appendMathNodes(frag, s, ltrPara);
      for (const child of Array.from(frag.childNodes)) {
        if (child.nodeType === 1 && child.tagName === 'BDI') {
          parent.append(child);
        } else if (child.nodeType === 1 && child.tagName === 'SPAN' && (child.classList.contains('w-math') || child.classList.contains('w-ltr'))) {
          const bdi = document.createElement('bdi');
          bdi.className = child.className;
          bdi.dir = child.getAttribute('dir') || 'ltr';
          while (child.firstChild) bdi.append(child.firstChild);
          parent.append(bdi);
        } else if (child.nodeType === 3 && !ltrPara) {
          appendFallbackBidiText(parent, child.nodeValue || '');
        } else {
          parent.append(child);
        }
      }
      return;
    }
    if (ltrPara) {
      parent.append(document.createTextNode(s));
      return;
    }
    appendFallbackBidiText(parent, s);
  }

  function allResolved() {
    return answers.length > 0 && answers.every(a => a && (a.status === 'ok' || a.status === 'bad'));
  }

  function nextUnansweredIndex(fromIdx) {
    const n = model.items.length;
    for (let step = 1; step <= n; step++) {
      const idx = (fromIdx + step) % n;
      const a = answers[idx];
      if (!a || a.status === 'skip') return idx;
    }
    return -1;
  }

  function paintPresent() {
    root.classList.toggle('wc-present', presentMode);
    const b = document.getElementById('wc-play-present');
    if (b) {
      b.setAttribute('aria-pressed', String(presentMode));
      b.title = presentMode ? 'إنهاء وضع العرض' : 'وضع العرض';
      b.setAttribute('aria-label', presentMode ? 'إنهاء وضع العرض وملء الشاشة' : 'وضع العرض على السبورة (ملء الشاشة)');
    }
  }
  function setPresent(on) {
    presentMode = on;
    paintPresent();
    const de = document.documentElement;
    if (on && !document.fullscreenElement && de.requestFullscreen) {
      de.requestFullscreen().catch(() => {});
    } else if (!on && document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && presentMode) { presentMode = false; paintPresent(); }
  });

  function startRun(targetModel, {isMistakes = false, nextMode = mode, resetAudioCounts = false, resetTimer = false, restoreDraft = null} = {}) {
    stopTimer();
    stopActiveAudio();
    model = targetModel;
    mistakesOnly = Boolean(isMistakes);
    const useDraft = !mistakesOnly && restoreDraft && restoreDraft.modelId === targetModel.id;
    mode = isMistakes ? 'practice' : (useDraft && (restoreDraft.mode === 'exam' || restoreDraft.mode === 'practice') ? restoreDraft.mode : nextMode);
    cur = useDraft ? Math.max(0, Math.min(model.items.length - 1, Math.trunc(Number(restoreDraft.cur) || 0))) : 0;
    selectedChoice = null;
    checking = false;
    jumpOpen = false;
    finished = false;
    examSubmitted = false;
    savedRun = false;
    runSummary = null;
    startedAt = useDraft && Number.isFinite(Number(restoreDraft.startedAt)) ? Number(restoreDraft.startedAt) : Date.now();
    runId = useDraft ? String(restoreDraft.runId) : newRunId();
    hintedItems.clear();
    if (useDraft && Array.isArray(restoreDraft.hinted)) restoreDraft.hinted.forEach(id => hintedItems.add(String(id)));
    learningSyncNote = '';
    answers = useDraft ? restoreDraft.answers.map(a => (a && typeof a === 'object' ? {...a} : null)) : model.items.map(() => null);
    flagged = new Set(useDraft && Array.isArray(restoreDraft.flagged) ? restoreDraft.flagged.filter(i => Number.isInteger(i) && i >= 0 && i < model.items.length) : []);
    practiceStreak = useDraft ? Math.max(0, Number(restoreDraft.practiceStreak) || 0) : 0;
    bestStreak = useDraft ? Math.max(0, Number(restoreDraft.bestStreak) || 0) : 0;
    pendingCheck = useDraft && restoreDraft.pendingCheck && Number.isInteger(restoreDraft.pendingCheck.idx) ? {...restoreDraft.pendingCheck} : null;
    restoredDraftNotice = useDraft ? 'تمت استعادة إجاباتك المحفوظة دون تسجيل دخول خارجي — أكمل محاولتك.' : '';
    if (pendingCheck) {
      cur = Math.max(0, Math.min(model.items.length - 1, pendingCheck.idx));
      selectedChoice = Number.isInteger(pendingCheck.choice) ? pendingCheck.choice : null;
    } else if (useDraft && mode === 'exam' && answers[cur] && answers[cur].status === 'picked') {
      selectedChoice = answers[cur].choice;
    }
    if (!useDraft && !mistakesOnly) clearPlayDraft(model.id);
    if (resetTimer) clearExamDeadline();
    lastRenderedCur = -1;
    if (resetAudioCounts) clearPersistedPlayCounts(model?.id || modelId);
    clipPlayCounts = mode === 'exam' && !resetAudioCounts ? loadPersistedPlayCounts(model?.id || modelId) : new Map();
    transcriptOpen = new Set();
    endTranscriptsOpen = true;
    calcOpen = false;
    calcExpr = '';
    calcResult = '0';
    calcError = '';
    scratchText = '';
    if (mode === 'exam') startExamTimer();
    render();
    if (pendingCheck) replayPendingCheck();
  }

  function syncCalcDisplay() {
    const exprEl = document.getElementById('wc-calc-expr');
    const resEl = document.getElementById('wc-calc-res');
    if (exprEl) exprEl.textContent = calcExpr || '0';
    if (resEl) {
      resEl.classList.toggle('is-err', Boolean(calcError));
      if (calcError) {
        resEl.dir = 'rtl';
        resEl.textContent = calcError;
      } else {
        resEl.dir = 'ltr';
        const arMirror = AR(String(calcResult).replace('.', '٫'));
        resEl.textContent = '= ' + calcResult + (arMirror !== String(calcResult) ? '  (' + arMirror + ')' : '');
      }
    }
  }

  function pressCalcKey(key) {
    if (key === 'clear') {
      calcExpr = '';
      calcResult = '0';
      calcError = '';
      syncCalcDisplay();
      return;
    }
    if (key === 'back') {
      calcExpr = calcExpr.slice(0, -1);
      calcError = '';
      if (!calcExpr) calcResult = '0';
      syncCalcDisplay();
      return;
    }
    if (key === 'eq') {
      const r = evalMathExpr(calcExpr);
      if (r.ok) {
        calcResult = r.text;
        calcError = '';
      } else {
        calcError = r.error || 'خطأ في الصيغة';
      }
      syncCalcDisplay();
      return;
    }
    if (calcExpr.length >= 80) return;
    calcExpr += key;
    calcError = '';
    syncCalcDisplay();
  }

  function renderPracticeTools(item, audioSpec) {
    // Strictly hidden in timed exam simulation mode to preserve Qudrat/Tahsili/Nafes authenticity
    if (mode === 'exam' || finished) return null;
    const wrap = el('section', 'wcalc-wrap');
    wrap.setAttribute('aria-label', 'أدوات التدريب المساعدة');

    const bar = el('div', 'wcalc-bar');
    const calcBtn = el('button', 'wcalc-toggle-btn' + (calcOpen ? ' is-open' : ''));
    calcBtn.type = 'button';
    calcBtn.id = 'wc-calc-toggle';
    calcBtn.setAttribute('aria-expanded', String(calcOpen));
    calcBtn.setAttribute('aria-controls', 'wc-calc-drawer');
    calcBtn.append(iconSvg('calc', 17), el('span', '', 'آلة حاسبة ومسودة تدريب'));
    calcBtn.addEventListener('click', () => {
      calcOpen = !calcOpen;
      calcBtn.classList.toggle('is-open', calcOpen);
      calcBtn.setAttribute('aria-expanded', String(calcOpen));
      const dr = document.getElementById('wc-calc-drawer');
      if (dr) dr.hidden = !calcOpen;
    });
    bar.append(calcBtn);

    if ('speechSynthesis' in window && !audioSpec) {
      const ttsBtn = el('button', 'wcalc-tts-btn' + (stemSpeaking ? ' is-speaking' : ''));
      ttsBtn.type = 'button';
      ttsBtn.id = 'wc-tts-read';
      ttsBtn.setAttribute('aria-pressed', String(stemSpeaking));
      ttsBtn.append(iconSvg('sound', 17), el('span', '', stemSpeaking ? 'إيقاف القراءة' : 'اقرأ السؤال صوتيًا'));
      ttsBtn.addEventListener('click', () => toggleStemRead(item));
      bar.append(ttsBtn);
    }

    const hint = el('span', 'wcalc-kbd-hint', 'اختصارات: ١–٤ خيار · Enter تحقق · F علم · H تلميح · ←/→ تنقل');
    bar.append(hint);
    wrap.append(bar);

    const drawer = el('div', 'wcalc-drawer is-docked');
    drawer.id = 'wc-calc-drawer';
    drawer.hidden = !calcOpen;
    drawer.setAttribute('role', 'region');
    drawer.setAttribute('aria-label', 'آلة حاسبة ومسودة تدريب');

    const dHead = el('div', 'wcalc-head');
    dHead.append(
      el('strong', '', 'آلة حاسبة ومسودة تدريب'),
      el('small', '', 'نافذة عائمة للتدريب فقط — تُخفى تلقائيًا في محاكاة الاختبار'),
    );
    const closeBtn = el('button', 'wisaa-icon-btn wcalc-close');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'إغلاق الآلة الحاسبة والمسودة');
    closeBtn.append(iconSvg('x', 16));
    closeBtn.addEventListener('click', () => {
      calcOpen = false;
      drawer.hidden = true;
      calcBtn.classList.remove('is-open');
      calcBtn.setAttribute('aria-expanded', 'false');
    });
    dHead.append(closeBtn);
    drawer.append(dHead);

    const body = el('div', 'wcalc-body');

    // Calculator panel
    const calcBox = el('div', 'wcalc-calc');
    const screen = el('div', 'wcalc-screen');
    screen.setAttribute('aria-live', 'polite');
    const exprOut = el('div', 'wcalc-expr', calcExpr || '0');
    exprOut.id = 'wc-calc-expr';
    exprOut.dir = 'ltr';
    const resOut = el('div', 'wcalc-res' + (calcError ? ' is-err' : ''));
    resOut.id = 'wc-calc-res';
    if (calcError) {
      resOut.dir = 'rtl';
      resOut.textContent = calcError;
    } else {
      resOut.dir = 'ltr';
      const arMirror = AR(String(calcResult).replace('.', '٫'));
      resOut.textContent = '= ' + calcResult + (arMirror !== String(calcResult) ? '  (' + arMirror + ')' : '');
    }
    screen.append(exprOut, resOut);

    const grid = el('div', 'wcalc-grid');
    grid.dir = 'ltr';
    const KEYS = [
      ['C', 'clear', 'is-fn', 'مسح الكل'],
      ['(', '(', 'is-fn', 'قوس فتح'],
      [')', ')', 'is-fn', 'قوس إغلاق'],
      ['÷', '÷', 'is-op', 'قسمة'],
      ['7', '7', '', '٧'],
      ['8', '8', '', '٨'],
      ['9', '9', '', '٩'],
      ['×', '×', 'is-op', 'ضرب'],
      ['4', '4', '', '٤'],
      ['5', '5', '', '٥'],
      ['6', '6', '', '٦'],
      ['−', '−', 'is-op', 'طرح'],
      ['1', '1', '', '١'],
      ['2', '2', '', '٢'],
      ['3', '3', '', '٣'],
      ['+', '+', 'is-op', 'جمع'],
      ['0', '0', '', '٠'],
      ['.', '.', '', 'فاصلة عشرية'],
      ['⌫', 'back', 'is-fn', 'حذف آخر رمز'],
      ['=', 'eq', 'is-eq', 'احسب الناتج'],
    ];
    KEYS.forEach(([label, val, cls, aria]) => {
      const b = el('button', 'wcalc-btn' + (cls ? ' ' + cls : ''), label);
      b.type = 'button';
      b.setAttribute('aria-label', aria);
      b.addEventListener('click', () => pressCalcKey(val));
      grid.append(b);
    });
    calcBox.append(screen, grid);

    // Scratchpad panel
    const pad = el('div', 'wcalc-pad');
    const padHead = el('div', 'wcalc-pad-head');
    const padLbl = el('label', '', 'مسودة خطوات الحل');
    padLbl.htmlFor = 'wc-scratchpad';
    const padClear = el('button', 'wcalc-pad-clear', 'مسح المسودة');
    padClear.type = 'button';
    const ta = el('textarea', 'wcalc-textarea');
    ta.id = 'wc-scratchpad';
    ta.rows = 3;
    ta.placeholder = 'اكتب خطوات الحل أو القوانين أثناء التدريب…';
    ta.value = scratchText;
    ta.addEventListener('input', () => { scratchText = ta.value; });
    padClear.addEventListener('click', () => {
      scratchText = '';
      ta.value = '';
      ta.focus();
    });
    padHead.append(padLbl, padClear);
    pad.append(padHead, ta);

    body.append(calcBox, pad);
    drawer.append(body);
    wrap.append(drawer);
    return wrap;
  }

  function renderTopBar() {
    const top = el('header', 'wc-ptop');
    const exit = el('a', 'wisaa-icon-btn');
    exit.href = backHref;
    exit.setAttribute('aria-label', 'خروج إلى صفحة النموذج');
    exit.title = 'خروج';
    exit.append(iconSvg('x', 19));

    const numCircle = el('span', 'wc-pnum', finished ? '✓' : AR(cur + 1));
    numCircle.setAttribute('aria-hidden', 'true');

    const mid = el('div', 'wc-pmid');
    const titleRow = el('div', 'wc-ptitle');
    const countText = finished
      ? AR(model.items.length) + ' من ' + AR(model.items.length)
      : AR(cur + 1) + ' من ' + AR(model.items.length);
    const titleText = mistakesOnly ? 'مراجعة مركزة — ' + (model.title || initialTitle) : (model.title || initialTitle);
    titleRow.append(el('span', '', titleText), el('small', '', countText));

    const segs = el('div', 'wc-segs');
    segs.setAttribute('role', 'progressbar');
    segs.setAttribute('aria-valuemin', '0');
    segs.setAttribute('aria-valuemax', String(model.items.length));
    const doneCount = answers.filter(a => a && (a.status === 'ok' || a.status === 'bad' || a.status === 'picked')).length;
    segs.setAttribute('aria-valuenow', String(doneCount));
    segs.setAttribute('aria-label', 'التقدم في الاختبار');
    for (let i = 0; i < model.items.length; i++) {
      const seg = el('i');
      const a = answers[i];
      if (!finished && i === cur) seg.className = 'is-cur';
      else if (a && a.status === 'ok') seg.className = 'is-ok';
      else if (a && a.status === 'bad') seg.className = 'is-bad';
      else if (a && a.status === 'picked') seg.className = 'is-picked';
      else if (a && a.status === 'skip') seg.className = 'is-skip';
      if (flagged.has(i)) seg.classList.add('is-flag');
      segs.append(seg);
    }
    mid.append(titleRow, segs);

    const tools = el('div', 'wc-ptools');

    if (mode === 'practice' && !finished) {
      const streakBadge = el('span', 'wplay-streak-badge' + (practiceStreak >= 2 ? ' is-hot' : '') + (practiceStreak > 0 ? ' is-lit' : ''));
      streakBadge.id = 'wc-play-streak';
      streakBadge.setAttribute('aria-live', 'polite');
      streakBadge.title = 'سلسلة الإجابات الصحيحة المتتالية';
      streakBadge.append(iconSvg('flame', 15), el('b', '', AR(practiceStreak)), el('span', '', 'سلسلة'));
      tools.append(streakBadge);
    }

    if (mode === 'exam' && !finished && !examSubmitted) {
      const timer = el('span', 'wc-timer' + (examSecondsLeft <= 120 ? ' is-low' : ''));
      timer.setAttribute('aria-live', 'off');
      timer.title = 'الوقت المتبقي للمحاكاة';
      timer.append(iconSvg('clock', 16), el('b', '', fmtDuration(examSecondsLeft)));
      timer.querySelector('b').id = 'wc-play-timer';
      tools.append(timer);
    }

    const presBtn = el('button', 'wisaa-icon-btn');
    presBtn.type = 'button';
    presBtn.id = 'wc-play-present';
    presBtn.setAttribute('aria-label', 'وضع العرض على السبورة');
    presBtn.setAttribute('aria-pressed', String(presentMode));
    presBtn.title = 'وضع العرض';
    presBtn.append(iconSvg('present', 19));
    presBtn.addEventListener('click', () => setPresent(!presentMode));

    const muteBtn = el('button', 'wisaa-icon-btn');
    muteBtn.type = 'button';
    muteBtn.id = 'wc-play-mute';
    muteBtn.setAttribute('aria-label', muted ? 'تفعيل الصوت' : 'كتم الصوت');
    muteBtn.setAttribute('aria-pressed', String(muted));
    muteBtn.title = muted ? 'تفعيل الصوت' : 'كتم الصوت';
    muteBtn.append(iconSvg(muted ? 'mute' : 'sound', 19));
    muteBtn.addEventListener('click', () => {
      muted = !muted;
      LS.set(MUTE_KEY, muted);
      if (activeAudio.el) activeAudio.el.muted = muted;
      if (muted && activeAudio.kind === 'tts') stopActiveAudio();
      muteBtn.setAttribute('aria-pressed', String(muted));
      muteBtn.setAttribute('aria-label', muted ? 'تفعيل الصوت' : 'كتم الصوت');
      muteBtn.title = muted ? 'تفعيل الصوت' : 'كتم الصوت';
      muteBtn.replaceChildren(iconSvg(muted ? 'mute' : 'sound', 19));
    });

    const jumpBtn = el('button', 'wisaa-icon-btn');
    jumpBtn.type = 'button';
    jumpBtn.id = 'wc-play-jump-btn';
    jumpBtn.setAttribute('aria-label', 'الانتقال السريع بين الأسئلة');
    jumpBtn.setAttribute('aria-expanded', String(jumpOpen));
    jumpBtn.setAttribute('aria-controls', 'wc-jump');
    jumpBtn.title = 'قائمة الأسئلة';
    jumpBtn.append(iconSvg('grid', 19));
    jumpBtn.addEventListener('click', () => {
      jumpOpen = !jumpOpen;
      jumpBtn.setAttribute('aria-expanded', String(jumpOpen));
      const panel = document.getElementById('wc-jump');
      if (panel) panel.hidden = !jumpOpen;
    });

    tools.append(presBtn, muteBtn, jumpBtn);
    top.append(exit, numCircle, mid, tools);
    return top;
  }

  function renderModeBar() {
    if (finished || mistakesOnly || hasAnyActivity()) return null;
    const bar = el('div', 'wc-modebar');
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'اختر وضع الحل');
    const mins = Math.round(defaultDurationSec(model) / 60);
    const pBtn = el('button', 'wc-mode-btn' + (mode === 'practice' ? ' is-on' : ''), 'تدريب فوري (شرح وتلميح)');
    pBtn.type = 'button';
    pBtn.id = 'wc-mode-practice';
    pBtn.setAttribute('aria-pressed', String(mode === 'practice'));
    pBtn.addEventListener('click', () => { if (mode !== 'practice') startRun(fullModel, {nextMode: 'practice'}); });

    const eBtn = el('button', 'wc-mode-btn' + (mode === 'exam' ? ' is-on' : ''), 'محاكاة بالوقت (' + AR(mins) + ' د)');
    eBtn.type = 'button';
    eBtn.id = 'wc-mode-exam';
    eBtn.setAttribute('aria-pressed', String(mode === 'exam'));
    eBtn.addEventListener('click', () => { if (mode !== 'exam') startRun(fullModel, {nextMode: 'exam', resetTimer: true}); });

    bar.append(pBtn, eBtn);
    return bar;
  }

  function renderJumpGrid() {
    const panel = el('nav', 'wc-jump');
    panel.id = 'wc-jump';
    panel.hidden = !jumpOpen;
    panel.setAttribute('aria-label', 'الانتقال السريع بين الأسئلة');
    for (let i = 0; i < model.items.length; i++) {
      const b = el('button', '', AR(i + 1) + (flagged.has(i) ? ' ⚑' : ''));
      b.type = 'button';
      const a = answers[i];
      if (a && a.status === 'ok') b.classList.add('is-ok');
      else if (a && a.status === 'bad') b.classList.add('is-bad');
      else if (a && a.status === 'picked') b.classList.add('is-picked');
      else if (a && a.status === 'skip') b.classList.add('is-skip');
      if (flagged.has(i)) b.classList.add('is-flag');
      if (!finished && i === cur) b.classList.add('is-cur');
      b.setAttribute('aria-label', 'السؤال ' + AR(i + 1) + (flagged.has(i) ? ' — مُعلَّم للمراجعة' : '') + (a && a.status === 'ok' ? ' — صحيح' : a && a.status === 'bad' ? ' — خطأ' : a && a.status === 'picked' ? ' — مُجاب' : a && a.status === 'skip' ? ' — متخطّى' : ''));
      b.addEventListener('click', () => {
        if (checking) return;
        stopActiveAudio();
        finished = false;
        cur = i;
        selectedChoice = (mode === 'exam' && answers[i] && answers[i].status === 'picked') ? answers[i].choice : null;
        jumpOpen = false;
        render();
      });
      panel.append(b);
    }
    return panel;
  }

  function syncProgressChrome(bumpStreak) {
    // Update segmented progress bar in place
    const segs = root.querySelector('.wc-segs');
    if (segs) {
      const doneCount = answers.filter(a => a && (a.status === 'ok' || a.status === 'bad' || a.status === 'picked')).length;
      segs.setAttribute('aria-valuenow', String(doneCount));
      const nodes = segs.querySelectorAll('i');
      nodes.forEach((seg, i) => {
        const a = answers[i];
        seg.className = '';
        if (!finished && i === cur) seg.className = 'is-cur';
        else if (a && a.status === 'ok') seg.className = 'is-ok';
        else if (a && a.status === 'bad') seg.className = 'is-bad';
        else if (a && a.status === 'picked') seg.className = 'is-picked';
        else if (a && a.status === 'skip') seg.className = 'is-skip';
        if (flagged.has(i)) seg.classList.add('is-flag');
      });
    }
    // Update jump grid buttons in place
    const jumpEl = document.getElementById('wc-jump');
    if (jumpEl) {
      const jBtns = jumpEl.querySelectorAll('button');
      jBtns.forEach((b, i) => {
        const a = answers[i];
        b.textContent = AR(i + 1) + (flagged.has(i) ? ' ⚑' : '');
        b.className = '';
        if (a && a.status === 'ok') b.classList.add('is-ok');
        else if (a && a.status === 'bad') b.classList.add('is-bad');
        else if (a && a.status === 'picked') b.classList.add('is-picked');
        else if (a && a.status === 'skip') b.classList.add('is-skip');
        if (flagged.has(i)) b.classList.add('is-flag');
        if (!finished && i === cur) b.classList.add('is-cur');
        b.setAttribute('aria-label', 'السؤال ' + AR(i + 1) + (flagged.has(i) ? ' — مُعلَّم للمراجعة' : '') + (a && a.status === 'ok' ? ' — صحيح' : a && a.status === 'bad' ? ' — خطأ' : a && a.status === 'picked' ? ' — مُجاب' : a && a.status === 'skip' ? ' — متخطّى' : ''));
      });
    }
    // Hide modebar cleanly once activity begins
    if (hasAnyActivity()) {
      const mb = root.querySelector('.wc-modebar');
      if (mb) mb.remove();
    }
    // Update live streak badge in place
    const streakEl = document.getElementById('wc-play-streak');
    if (streakEl) {
      const b = streakEl.querySelector('b');
      if (b) b.textContent = AR(practiceStreak);
      streakEl.classList.toggle('is-lit', practiceStreak > 0);
      streakEl.classList.toggle('is-hot', practiceStreak >= 2);
      if (bumpStreak) {
        streakEl.classList.remove('is-bump');
        void streakEl.offsetWidth;
        streakEl.classList.add('is-bump');
      }
    }
    // Update flag button in place
    const flagBtn = document.getElementById('wc-pflag');
    if (flagBtn) {
      const isF = flagged.has(cur);
      flagBtn.classList.toggle('is-on', isF);
      flagBtn.setAttribute('aria-pressed', String(isF));
      const lbl = flagBtn.querySelector('span');
      if (lbl) lbl.textContent = isF ? 'مُعلَّم للمراجعة' : 'علّم للمراجعة';
    }
    // Update exam-mode submit controls in place
    if (mode === 'exam' && !examSubmitted && !finished) {
      const answeredCount = answers.filter(a => a && a.status === 'picked').length;
      const isLast = cur === model.items.length - 1;
      const mainBtn = document.getElementById('wc-pmain');
      if (mainBtn && isLast) {
        mainBtn.textContent = 'تسليم المحاكاة (' + AR(answeredCount) + ' من ' + AR(model.items.length) + ')' + (flagged.size ? ' · ⚑ ' + AR(flagged.size) : '');
        mainBtn.disabled = answeredCount === 0;
      }
      const submitEarly = document.getElementById('wc-psubmit-now');
      if (submitEarly) submitEarly.hidden = isLast || answeredCount === 0;
    }
  }

  function spawnXpFloat(anchorEl, text) {
    if (!anchorEl) return;
    if (document.documentElement.getAttribute('data-reading-calm') === 'true') return;
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const badge = el('span', 'wplay-xp-float', text || '+١٠ XP');
    badge.setAttribute('aria-hidden', 'true');
    anchorEl.append(badge);
    const cleanup = () => { if (badge.parentNode) badge.remove(); };
    badge.addEventListener('animationend', cleanup, {once: true});
    setTimeout(cleanup, 1300);
  }

  function applyPracticeResolutionInPlace(targetIdx) {
    const card = root.querySelector('.wc-qcard');
    if (!card || cur !== targetIdx) return false;
    const item = model.items[targetIdx];
    const ans = answers[targetIdx];
    if (!item || !ans) return false;
    const qLtr = isMostlyLatin(item);
    const letters = qLtr ? LETTERS_EN : LETTERS_AR;

    // Lock & animate options in place
    const optBtns = card.querySelectorAll('.wc-opt');
    let pickedBtn = null;
    optBtns.forEach(b => {
      const idx = Number(b.dataset.choice);
      b.disabled = true;
      b.setAttribute('aria-pressed', String(idx === ans.choice));
      b.classList.remove('is-right', 'is-wrong', 'wplay-shake', 'wplay-pick-pop');
      if (idx === ans.correctIndex) b.classList.add('is-right');
      else if (idx === ans.choice && ans.status === 'bad') b.classList.add('is-wrong', 'wplay-shake');
      if (idx === ans.choice) pickedBtn = b;
    });

    if (ans.status === 'ok') {
      spawnXpFloat(pickedBtn || card, practiceStreak >= 3 ? '+١٠ XP · 🔥' : '+١٠ XP');
    }

    // Unlock audio transcript if STEP listening item
    const audioSpec = resolveItemAudioSpec(item, model);
    if (audioSpec) {
      const oldPlayer = card.querySelector('#wc-audio-player');
      if (oldPlayer) oldPlayer.replaceWith(renderAudioPlayer(audioSpec, {allowTranscript: true}));
    }

    // Remove hint & any previous alert/feedback, then append kinetic feedback card
    card.querySelectorAll('.wc-hint, .wc-feedback').forEach(n => n.remove());
    const fb = el('div', 'wc-feedback wplay-fb-enter ' + (ans.status === 'ok' ? 'is-ok' : 'is-bad'));
    fb.setAttribute('aria-live', 'polite');
    if (ans.status === 'ok') {
      fb.append(el('strong', '', practiceStreak >= 3 ? 'إجابة صحيحة! سلسلة رائعة (' + AR(practiceStreak) + ')' : 'إجابة صحيحة!'));
    } else {
      const rightText = item.o[ans.correctIndex] || '';
      const stEl = el('strong');
      stEl.append(document.createTextNode('إجابة غير صحيحة — الصحيح: ' + (letters[ans.correctIndex] || '') + ') '));
      appendMathNodes(stEl, rightText, qLtr);
      fb.append(stEl);
    }
    if (ans.explanation) {
      const expEl = el('span');
      appendMathNodes(expEl, ans.explanation, false);
      fb.append(expEl);
    }
    card.append(fb);
    if (learningSyncNote) {
      const sync = el('p', 'wc-note', learningSyncNote + ' '), link = el('a', '', 'دفتر التعلم');
      link.href = '/wisaa/learn'; sync.append(link); card.append(sync);
    }

    // Swap primary bottom button cleanly in place
    const oldMain = document.getElementById('wc-pmain');
    if (oldMain) {
      const restoreFocus = document.activeElement === oldMain || card.contains(document.activeElement);
      const nextMain = el('button', 'wc-pmain');
      nextMain.type = 'button';
      nextMain.id = 'wc-pmain';
      const nextIdx = nextUnansweredIndex(cur);
      const hasNext = !allResolved() && nextIdx >= 0 && nextIdx !== cur;
      nextMain.textContent = !hasNext ? 'عرض النتيجة' : (cur === model.items.length - 1 ? 'السؤال المتخطّى' : 'السؤال التالي');
      nextMain.disabled = false;
      nextMain.addEventListener('click', advanceFromCurrent);
      oldMain.replaceWith(nextMain);
      if (restoreFocus) nextMain.focus({preventScroll:true});
    }
    const skipBtn = document.getElementById('wc-pskip');
    if (skipBtn) skipBtn.hidden = true;

    syncProgressChrome(ans.status === 'ok');
    syncLearnerHelpDrawer();
    return true;
  }

  async function replayPendingCheck() {
    if (!pendingCheck || checking || !model || finished) return;
    const p = pendingCheck;
    const item = model.items[p.idx];
    if (!item || item.id !== p.itemId) { pendingCheck = null; savePlayDraft(); return; }
    if (answers[p.idx] && (answers[p.idx].status === 'ok' || answers[p.idx].status === 'bad')) {
      pendingCheck = null; savePlayDraft(); return;
    }
    cur = p.idx;
    selectedChoice = p.choice;
    await checkAnswer(document.getElementById('wc-pmain'), p);
  }
  window.addEventListener('online', () => { if (pendingCheck) replayPendingCheck(); });

  async function checkAnswer(btnEl, replay = null) {
    const targetIdx = replay ? replay.idx : cur;
    const picked = replay ? replay.choice : selectedChoice;
    if (checking || picked === null || picked === undefined) return;
    const item = model.items[targetIdx];
    if (!item) return;
    const reusedKey = (replay && replay.clientAttemptId)
      || (pendingCheck && pendingCheck.idx === targetIdx && pendingCheck.itemId === item.id && pendingCheck.clientAttemptId)
      || ('catalog:' + runId + ':' + targetIdx);
    const isAssisted = replay ? Boolean(replay.assisted) : hintedItems.has(item.id);
    pendingCheck = {idx: targetIdx, itemId: item.id, choice: picked, clientAttemptId: reusedKey, assisted: isAssisted};
    savePlayDraft();
    checking = true;
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = 'جارٍ التحقق…';
    }
    const skipEl = document.getElementById('wc-pskip');
    if (skipEl) skipEl.disabled = true;
    try {
      const r = await fetch('/api/wisaa/catalog/check', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json', Accept: 'application/json'},
        body: JSON.stringify({modelId: model.id, itemId: item.id, choice: picked,
          clientAttemptId: reusedKey, clientAttemptKey: reusedKey, assisted: isAssisted}),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        checking = false;
        render(d.messageAr || 'تعذّر التحقق من الإجابة. حاول مرة أخرى.');
        return;
      }
      pendingCheck = null;
      answers[targetIdx] = {
        status: d.correct ? 'ok' : 'bad',
        choice: picked,
        correctIndex: Number(d.correctIndex),
        explanation: String(d.explanation || ''), earnedPoints: d.earnedPoints, maxPoints: d.maxPoints,
      };
      learningSyncNote = d.learning?.saved
        ? (d.learning.claimed ? 'حُفظت المحاولة في دفتر التعلم المرتبط بحسابك.' : 'حُفظت المحاولة في دفتر تعلم هذا المتصفح؛ اربطه بحسابك لاستعادته على جهاز آخر.')
        : (d.learning?.noteAr || 'نتيجة هذه المحاولة معروضة هنا؛ لم تؤكد الخدمة حفظها في دفتر التعلم.');
      if (d.correct) {
        practiceStreak += 1;
        if (practiceStreak > bestStreak) bestStreak = practiceStreak;
      } else {
        practiceStreak = 0;
      }
      savePlayDraft();
      if (savedRun && !mistakesOnly) {
        const total = model.items.length;
        const score = answers.filter(a => a && a.status === 'ok').length;
        const timeSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        const rec = recordAttempt(model, score, total, timeSec, runId);
        runSummary = {...rec, timeSec};
      }
      chime(Boolean(d.correct));
    } catch (e) {
      checking = false;
      render('حُفظت إجابتك محليًا؛ تعذّر الاتصال بالخادم. عند عودة الاتصال أعد المحاولة أو أعد التحميل للاستئناف مرة واحدة دون تكرار.');
      return;
    }
    checking = false;
    if (cur === targetIdx) selectedChoice = null;
    if (!applyPracticeResolutionInPlace(targetIdx)) render();
  }

  async function submitExamBatch(timedOut) {
    if (checking || examSubmitted) return;
    const payload = [];
    model.items.forEach((it, idx) => {
      const a = answers[idx];
      if (a && a.status === 'picked' && Number.isInteger(a.choice)) {
        payload.push({itemId: it.id, choice: a.choice});
      }
    });
    if (!payload.length) {
      if (timedOut) {
        clearExamDeadline();
        finishRun();
        return;
      }
      render('أجب عن سؤال واحد على الأقل قبل تسليم المحاكاة.');
      return;
    }
    checking = true;
    const mainBtn = document.getElementById('wc-pmain');
    if (mainBtn) { mainBtn.disabled = true; mainBtn.textContent = 'جارٍ تصحيح المحاكاة…'; }
    const earlyBtn = document.getElementById('wc-psubmit-now');
    if (earlyBtn) { earlyBtn.disabled = true; earlyBtn.hidden = true; }
    try {
      const r = await fetch('/api/wisaa/catalog/grade-batch', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json', Accept: 'application/json'},
        body: JSON.stringify({modelId: model.id, answers: payload}),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !Array.isArray(d.results)) {
        checking = false;
        render(d.messageAr || 'تعذّر تصحيح المحاكاة. حاول مرة أخرى.');
        return;
      }
      clearExamDeadline();
      const byId = new Map(d.results.map(x => [x.itemId, x]));
      model.items.forEach((it, idx) => {
        const res = byId.get(it.id);
        if (res && (res.status === 'ok' || res.status === 'bad')) {
          answers[idx] = {status: res.status, choice: res.choice, correctIndex: res.correctIndex, explanation: res.explanation || '', earnedPoints: res.earnedPoints, maxPoints: res.maxPoints};
        } else {
          answers[idx] = {status: 'skip'};
        }
      });
      checking = false;
      stopTimer();
      finishRun();
    } catch (e) {
      checking = false;
      render('تعذّر الاتصال بالخادم أثناء التسليم. أعد المحاولة.');
    }
  }

  function finishRun() {
    stopTimer();
    stopActiveAudio();
    finished = true;
    pendingCheck = null;
    if (mode === 'exam') examSubmitted = true;
    jumpOpen = false;
    const total = model.items.length;
    const score = answers.filter(a => a && a.status === 'ok').length;
    const timeSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    if (!mistakesOnly) {
      clearPlayDraft(model.id);
      const rec = recordAttempt(model, score, total, timeSec, runId);
      savedRun = true;
      runSummary = {...rec, timeSec};
    } else {
      runSummary = {...practiceSummary(model.items, answers), xpEarned: score * 10, timeSec};
    }
    render();
  }

  function advanceFromCurrent() {
    stopActiveAudio();
    if (allResolved()) {
      finishRun();
      return;
    }
    const nextIdx = nextUnansweredIndex(cur);
    if (nextIdx >= 0 && nextIdx !== cur) {
      cur = nextIdx;
      selectedChoice = null;
      savePlayDraft();
      render();
      return;
    }
    finishRun();
  }

  function skillBreakdown() {
    const map = new Map();
    model.items.forEach((it, idx) => {
      const sk = it.s || 'مهارة عامة';
      if (!map.has(sk)) map.set(sk, {skill: sk, items: [], answers: []});
      const row = map.get(sk); row.items.push(it); row.answers.push(answers[idx]);
    });
    return [...map.values()].map(row => {
      const metrics = practiceSummary(row.items, row.answers);
      return {...metrics, skill: row.skill, ok: metrics.score};
    }).sort((a, b) => (a.answeredPct ?? -1) - (b.answeredPct ?? -1) || b.total - a.total);
  }

  function renderEndScreen() {
    const metrics = practiceSummary(model.items, answers);
    const {total, score, skipped, complete, earnedPoints, maxPoints, answeredPoints, unansweredPoints, answered} = metrics;
    const missedIndices = [];
    model.items.forEach((_, idx) => {
      const a = answers[idx];
      if (!a || a.status !== 'ok') missedIndices.push(idx);
    });
    const pct = complete ? metrics.pct : metrics.answeredPct;
    const mastery = complete && pct !== null && pct >= 80;
    const timeSec = runSummary ? runSummary.timeSec : Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    const xpEarned = mistakesOnly ? score * 10 : xpFor(score, total);

    const box = el('section', 'wc-end' + (mastery ? ' is-mastery' : ''));
    if (mastery) {
      const confetti = el('div', 'wplay-confetti');
      confetti.setAttribute('aria-hidden', 'true');
      for (let ci = 1; ci <= 18; ci++) confetti.append(el('span', 'wplay-confetti-p wplay-confetti-p--' + ci));
      box.append(confetti);
      const badge = el('span', 'wplay-mastery-badge');
      badge.append(iconSvg('sparkle', 15), el('span', '', 'إتقان متميّز · ٨٠٪ فأعلى'));
      box.append(badge);
    }
    if (mistakesOnly) box.append(el('span', 'wc-subrun-pill', 'جولة مراجعة مركزة'));
    box.append(
      el('h1', '', !complete ? 'محاولة غير مكتملة' : pct >= 80 ? 'أحسنت! نتيجة ممتازة' : pct >= 50 ? 'أداء جيد، استمر!' : 'انتهى الاختبار'),
      el('p', 'wisaa-muted', model.title + (mode === 'exam' ? ' · محاكاة بالوقت' : ''))
    );

    const ring = el('div', 'wc-ring');
    ring.style.setProperty('--p', String(pct ?? 0));
    ring.setAttribute('aria-label', (complete ? 'النتيجة النهائية ' : 'دقة الإجابات المقدمة فقط ') + (pct === null ? 'لا توجد إجابات مصححة' : AR(pct) + ' بالمئة'));
    const ringSpan = el('span', 'wstu-pct', pct === null ? '—' : AR(pct) + ' ٪');
    ringSpan.dir = 'rtl';
    ring.append(ringSpan);
    box.append(ring, el('p', 'wisaa-muted', complete ? 'النسبة النهائية محسوبة من أوزان الأسئلة.' : 'النسبة تخص الإجابات المقدمة فقط؛ لا تمثل نتيجة نهائية أو إتقان النموذج.'));

    const stats = el('div', 'wc-end-stats');
    stats.append(
      el('span', '', 'النقاط: ' + AR(earnedPoints) + ' من ' + AR(complete ? maxPoints : answeredPoints)),
      el('span', '', 'صحيح: ' + AR(score) + ' من ' + AR(answered) + ' إجابة مقدمة'),
      el('span', '', 'الوقت: ' + fmtDuration(timeSec)),
      el('span', '', '+' + AR(xpEarned) + ' نقطة خبرة')
    );
    if (bestStreak >= 2) stats.append(el('span', '', 'أطول سلسلة: ' + AR(bestStreak)));
    if (skipped > 0) stats.append(el('span', '', 'لم تُجب عن ' + AR(skipped) + ' سؤال — نقاطها ' + AR(unansweredPoints) + ' من مجموع النموذج ' + AR(maxPoints)));
    box.append(stats);

    const actions = el('div', 'wc-end-actions');
    if (missedIndices.length > 0 && missedIndices.length < total) {
      const missBtn = el('button', 'wisaa-btn wisaa-btn-primary', (skipped > 0 ? 'راجع الأخطاء وغير المجاب (' : 'تدرّب على أخطائي فقط (') + AR(missedIndices.length) + ')');
      missBtn.type = 'button';
      missBtn.id = 'wc-play-retry-missed';
      missBtn.addEventListener('click', () => {
        const subModel = {...fullModel, items: missedIndices.map(i => model.items[i])};
        startRun(subModel, {isMistakes: true, nextMode: 'practice'});
      });
      actions.append(missBtn);
    }
    const retryBtn = el('button', missedIndices.length > 0 && missedIndices.length < total ? 'wisaa-btn wisaa-btn-secondary' : 'wisaa-btn wisaa-btn-primary', mistakesOnly ? 'أعد النموذج الكامل' : 'أعد الاختبار');
    retryBtn.type = 'button';
    retryBtn.id = 'wc-play-retry';
    retryBtn.addEventListener('click', () => startRun(fullModel, {isMistakes: false, nextMode: mode, resetAudioCounts: true, resetTimer: true}));

    const backBtn = el('a', 'wisaa-btn wisaa-btn-secondary', 'العودة للنموذج');
    backBtn.href = backHref;
    const libBtn = el('a', 'wisaa-btn wisaa-btn-ghost', 'سجلّي');
    libBtn.href = '/wisaa/library';
    actions.append(retryBtn, backBtn, libBtn);
    box.append(actions);

    // Per-skill mastery breakdown
    const skills = skillBreakdown();
    if (skills.length > 0) {
      const skBox = el('div', 'wc-skills-box');
      skBox.append(el('h2', '', 'تحليل أدائك حسب المهارة'));
      skills.forEach(sk => {
        const shownPct = sk.complete ? sk.pct : sk.answeredPct;
        const tone = !sk.complete ? 'mid' : sk.pct >= 80 ? 'ok' : sk.pct >= 50 ? 'mid' : 'low';
        const tag = !sk.complete ? 'غير مكتمل' : sk.pct >= 80 ? 'متقَن' : sk.pct >= 50 ? 'يحتاج تقوية' : 'أولوية مراجعة';
        const row = el('div', 'wc-skill-row');
        const head = el('div', 'wc-skill-head');
        head.append(
          el('strong', '', sk.skill),
          el('span', 'wc-skill-tag is-' + tone, tag + ' · ' + AR(sk.earnedPoints) + '/' + AR(sk.complete ? sk.maxPoints : sk.answeredPoints) + ' نقطة' + (shownPct === null ? ' — بلا إجابات' : ' (' + AR(shownPct) + ' ٪' + (sk.complete ? ')' : ' من المجاب)')))
        );
        const bar = el('div', 'wc-skill-bar');
        const fill = el('i', 'is-' + tone);
        fill.style.inlineSize = (shownPct ?? 0) + '%';
        bar.append(fill);
        row.append(head, bar);
        skBox.append(row);
      });
      box.append(skBox);
    }

    // Post-submit Listening Transcripts Review Drawer (revealed only after finishing/submitting)
    const uniqueClips = [];
    const seenClips = new Set();
    model.items.forEach(it => {
      const sp = resolveItemAudioSpec(it, model);
      if (sp && sp.transcript && !seenClips.has(sp.clipId)) {
        seenClips.add(sp.clipId);
        uniqueClips.push(sp);
      }
    });
    if (uniqueClips.length > 0) {
      const trBox = el('section', 'wa-end-transcripts');
      trBox.id = 'wc-end-transcripts';
      trBox.dataset.transcriptState = 'unlocked';
      const trHead = el('div', 'wa-end-transcripts-head');
      trHead.append(el('h2', '', 'النصوص الصوتية للمقاطع (للمراجعة بعد التسليم)'));
      const trToggle = el('button', 'wa-transcript-toggle');
      trToggle.type = 'button';
      trToggle.id = 'wc-transcript-toggle';
      trToggle.dataset.waTranscriptToggle = '1';
      trToggle.setAttribute('aria-expanded', String(endTranscriptsOpen));
      trToggle.append(iconSvg('fileText', 16), el('span', '', endTranscriptsOpen ? 'إخفاء النصوص الصوتية' : 'عرض النصوص الصوتية'));
      trHead.append(trToggle);
      trBox.append(trHead);

      const trList = el('div', 'wa-end-transcripts-list');
      trList.id = 'wc-transcript-body';
      trList.hidden = !endTranscriptsOpen;
      uniqueClips.forEach(sp => {
        const row = el('article', 'wa-end-clip');
        row.dataset.clipId = sp.clipId;
        const rowHead = el('div', 'wa-end-clip-head');
        const t = el('strong', '', sp.title);
        t.dir = 'ltr';
        const pill = el('span', 'wa-tier-pill wa-tier--' + sp.provenanceTone, sp.provenanceLabelAr);
        pill.dataset.audioTier = sp.tier;
        const replay = el('button', 'wisaa-btn wisaa-btn-ghost wa-mini-play');
        replay.type = 'button';
        replay.append(iconSvg('play', 14), el('span', '', 'استمع مجددًا'));
        replay.addEventListener('click', () => { toggleAudioPlayback(sp); });
        rowHead.append(t, pill, replay);
        const body = el('p', 'wa-transcript-body', sp.transcript);
        body.dir = 'ltr';
        row.append(rowHead, body);
        trList.append(row);
      });
      trToggle.addEventListener('click', () => {
        endTranscriptsOpen = !endTranscriptsOpen;
        trToggle.setAttribute('aria-expanded', String(endTranscriptsOpen));
        trToggle.querySelector('span').textContent = endTranscriptsOpen ? 'إخفاء النصوص الصوتية' : 'عرض النصوص الصوتية';
        trList.hidden = !endTranscriptsOpen;
      });
      trBox.append(trList);
      box.append(trBox);
    }

    const review = el('ol', 'wc-review');
    model.items.forEach((it, idx) => {
      const a = answers[idx];
      const status = a ? a.status : 'skip';
      const li = el('li', status === 'ok' ? 'is-ok' : status === 'bad' ? 'is-bad' : 'is-skip');
      const mark = el('i', '', status === 'ok' ? '✓' : status === 'bad' ? '×' : '–');
      const letters = isMostlyLatin(it) ? LETTERS_EN : LETTERS_AR;
      const body = el('div');
      const revQ = el('span');
      const revLtr = isMostlyLatin(it);
      revQ.append(document.createTextNode(AR(idx + 1) + '. '));
      appendMathNodes(revQ, it.q, revLtr);
      body.append(revQ);
      const revNote = el('small');
      if (status === 'ok') {
        revNote.append(document.createTextNode('إجابتك صحيحة (' + (letters[a.choice] || '') + ')'));
        if (a.explanation) { revNote.append(document.createTextNode(' — ')); appendMathNodes(revNote, a.explanation, false); }
      } else if (status === 'bad') {
        const rightText = it.o[a.correctIndex] || '';
        revNote.append(document.createTextNode('الإجابة الصحيحة: ' + (letters[a.correctIndex] || '') + ') '));
        appendMathNodes(revNote, rightText, revLtr);
        if (a.explanation) { revNote.append(document.createTextNode(' — ')); appendMathNodes(revNote, a.explanation, false); }
      } else {
        revNote.textContent = 'لم يُجب عن هذا السؤال في هذه المحاولة.';
      }
      body.append(revNote);
      li.append(mark, body);
      review.append(li);
    });
    box.append(review);
    return box;
  }

  function renderQuestion(errorMsg) {
    const item = model.items[cur];
    const ans = answers[cur];
    const resolved = Boolean(ans && (ans.status === 'ok' || ans.status === 'bad'));
    const letters = isMostlyLatin(item) ? LETTERS_EN : LETTERS_AR;
    const isFlagged = flagged.has(cur);
    const audioSpec = resolveItemAudioSpec(item, model);

    const animateEnter = cur !== lastRenderedCur;
    lastRenderedCur = cur;
    const card = el('section', 'wc-qcard' + (animateEnter ? ' wplay-q-enter' : ''));
    const head = el('div', 'wc-qcard-head');
    const meta = el('div', 'wc-qcard-meta');
    meta.append(el('span', 'wc-qtype', audioSpec ? KIND_AR.listening : (KIND_AR[item.kind] || 'اختيار من متعدد')));
    if (item.s) meta.append(el('span', 'wc-qskill', item.s));

    const flagBtn = el('button', 'wc-flag-btn' + (isFlagged ? ' is-on' : ''));
    flagBtn.type = 'button';
    flagBtn.id = 'wc-pflag';
    flagBtn.setAttribute('aria-pressed', String(isFlagged));
    flagBtn.append(iconSvg('flag', 15), el('span', '', isFlagged ? 'مُعلَّم للمراجعة' : 'علّم للمراجعة'));
    flagBtn.addEventListener('click', () => {
      if (flagged.has(cur)) flagged.delete(cur);
      else flagged.add(cur);
      syncProgressChrome(false);
    });
    head.append(meta, flagBtn);
    card.append(head);

    if (audioSpec) {
      const allowTranscript = mode === 'exam' ? Boolean(examSubmitted || finished) : Boolean(resolved);
      card.append(renderAudioPlayer(audioSpec, {allowTranscript}));
    } else if (item.p && model.passages && model.passages[item.p]) {
      const ps = model.passages[item.p];
      const passBox = el('div', 'wc-qpass');
      passBox.setAttribute('aria-label', 'نص قرائي');
      passBox.append(el('strong', '', ps.title), el('p', '', ps.text));
      card.append(passBox);
    }

    const qLtr = isMostlyLatin(item);
    const stem = el('h1', 'wc-qstem');
    if (qLtr) stem.dir = 'ltr';
    appendMathNodes(stem, item.q, qLtr);
    card.append(stem);

    if (item.img) {
      const img = el('img', 'wc-qimg');
      img.src = item.img;
      img.alt = item.alt || 'شكل السؤال';
      card.append(img);
    }

    const opts = el('div', 'wc-opts');
    opts.setAttribute('role', 'group');
    opts.setAttribute('aria-label', 'خيارات الإجابة');

    item.o.forEach((optText, idx) => {
      const btn = el('button', 'wc-opt');
      btn.type = 'button';
      btn.dataset.choice = String(idx);
      const pickedInExam = mode === 'exam' && ans && ans.status === 'picked' && ans.choice === idx;
      const isSelected = resolved ? ans.choice === idx : (mode === 'exam' ? pickedInExam : selectedChoice === idx);
      btn.setAttribute('aria-pressed', String(isSelected));
      const locked = resolved || (mode === 'exam' && examSubmitted);
      if (locked) {
        btn.disabled = true;
        if (resolved) {
          if (idx === ans.correctIndex) btn.classList.add('is-right');
          else if (idx === ans.choice && ans.status === 'bad') btn.classList.add('is-wrong');
        }
      } else {
        btn.addEventListener('click', () => {
          if (checking || (mode === 'exam' && examSubmitted)) return;
          selectedChoice = idx;
          opts.querySelectorAll('.wc-opt').forEach(b => {
            const on = b === btn;
            b.setAttribute('aria-pressed', String(on));
            b.classList.remove('wplay-pick-pop');
          });
          void btn.offsetWidth;
          btn.classList.add('wplay-pick-pop');
          if (mode === 'exam') {
            answers[cur] = {status: 'picked', choice: idx};
            savePlayDraft();
            syncProgressChrome(false);
            return;
          }
          const mainBtn = document.getElementById('wc-pmain');
          if (mainBtn) {
            mainBtn.disabled = false;
            mainBtn.textContent = 'تحقق من الإجابة';
          }
        });
      }
      const txtSpan = el('span');
      if (qLtr) txtSpan.dir = 'ltr';
      appendMathNodes(txtSpan, optText, qLtr);
      btn.append(el('b', '', letters[idx] || AR(idx + 1)), txtSpan);
      opts.append(btn);
    });
    card.append(opts);

    if (errorMsg) {
      const err = el('div', 'wc-feedback is-bad');
      err.setAttribute('role', 'alert');
      err.append(el('strong', '', 'تنبيه'), el('span', '', errorMsg));
      card.append(err);
    }

    if (resolved) {
      const fb = el('div', 'wc-feedback ' + (ans.status === 'ok' ? 'is-ok' : 'is-bad'));
      fb.setAttribute('aria-live', 'polite');
      if (ans.status === 'ok') {
        fb.append(el('strong', '', 'إجابة صحيحة!'));
      } else {
        const rightText = item.o[ans.correctIndex] || '';
        const stEl = el('strong');
        stEl.append(document.createTextNode('إجابة غير صحيحة — الصحيح: ' + (letters[ans.correctIndex] || '') + ') '));
        appendMathNodes(stEl, rightText, qLtr);
        fb.append(stEl);
      }
      if (ans.explanation) {
        const expEl = el('span');
        appendMathNodes(expEl, ans.explanation, false);
        fb.append(expEl);
      }
      card.append(fb);
    } else if (mode === 'practice' && item.h) {
      const det = el('details', 'wc-hint');
      const hintP = el('p');
      hintP.textContent = 'افتح التلميح عند الحاجة؛ يُسجل استخدامه كمساعدة.';
      det.append(el('summary', '', 'تلميح'), hintP);
      det.addEventListener('toggle', async () => {
        if (!det.open || det.dataset.loaded) return;
        hintedItems.add(item.id); det.dataset.loaded = '1'; savePlayDraft();
        try {
          const response = await fetch('/api/wisaa/catalog/hint', {method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({modelId:model.id,itemId:item.id})});
          const data = await response.json();
          if (!response.ok) throw new Error(data.messageAr || 'تعذر تسجيل التلميح.');
          hintP.replaceChildren(); appendMathNodes(hintP, data.hintAr || item.h, false);
        } catch {
          hintP.textContent = 'تعذر الاتصال لتسجيل المساعدة؛ أعد فتح التلميح للمحاولة مجددًا.'; delete det.dataset.loaded;
        }
      });
      card.append(det);
    }

    const bottom = el('div', 'wc-pbottom');
    if (mode === 'exam') {
      const prevBtn = el('button', 'wc-pskip', 'السابق');
      prevBtn.type = 'button';
      prevBtn.disabled = cur === 0;
      prevBtn.addEventListener('click', () => { if (cur > 0) { stopActiveAudio(); cur -= 1; savePlayDraft(); render(); } });

      const isLast = cur === model.items.length - 1;
      const mainBtn = el('button', 'wc-pmain');
      mainBtn.type = 'button';
      mainBtn.id = 'wc-pmain';
      if (examSubmitted) {
        mainBtn.textContent = 'عرض النتيجة';
        mainBtn.disabled = false;
        mainBtn.addEventListener('click', () => { stopActiveAudio(); finished = true; render(); });
        const nextBtn = el('button', 'wc-pskip', 'التالي');
        nextBtn.type = 'button';
        nextBtn.disabled = isLast;
        nextBtn.addEventListener('click', () => { if (cur < model.items.length - 1) { stopActiveAudio(); cur += 1; render(); } });
        bottom.append(prevBtn, mainBtn, nextBtn);
      } else {
        const answeredCount = answers.filter(a => a && a.status === 'picked').length;
        if (isLast) {
          mainBtn.textContent = 'تسليم المحاكاة (' + AR(answeredCount) + ' من ' + AR(model.items.length) + ')' + (flagged.size ? ' · ⚑ ' + AR(flagged.size) : '');
          mainBtn.disabled = answeredCount === 0;
          mainBtn.addEventListener('click', () => submitExamBatch(false));
        } else {
          mainBtn.textContent = 'السؤال التالي';
          mainBtn.disabled = false;
          mainBtn.addEventListener('click', () => { stopActiveAudio(); cur += 1; savePlayDraft(); render(); });
        }

        const submitEarly = el('button', 'wc-pskip', 'تسليم الآن');
        submitEarly.type = 'button';
        submitEarly.id = 'wc-psubmit-now';
        submitEarly.hidden = isLast || answeredCount === 0;
        submitEarly.addEventListener('click', () => submitExamBatch(false));

        bottom.append(prevBtn, mainBtn, submitEarly);
      }
    } else {
      const mainBtn = el('button', 'wc-pmain');
      mainBtn.type = 'button';
      mainBtn.id = 'wc-pmain';
      if (resolved) {
        const nextIdx = nextUnansweredIndex(cur);
        const hasNext = !allResolved() && nextIdx >= 0 && nextIdx !== cur;
        mainBtn.textContent = !hasNext ? 'عرض النتيجة' : (cur === model.items.length - 1 ? 'السؤال المتخطّى' : 'السؤال التالي');
        mainBtn.disabled = false;
        mainBtn.addEventListener('click', advanceFromCurrent);
      } else if (selectedChoice !== null) {
        mainBtn.textContent = 'تحقق من الإجابة';
        mainBtn.disabled = false;
        mainBtn.addEventListener('click', () => checkAnswer(mainBtn));
      } else {
        mainBtn.textContent = 'اختر إجابة';
        mainBtn.disabled = true;
        mainBtn.addEventListener('click', () => checkAnswer(mainBtn));
      }

      const skipBtn = el('button', 'wc-pskip', resolved ? (allResolved() ? 'النتيجة' : 'تخطّ') : 'تخطّ');
      skipBtn.type = 'button';
      skipBtn.id = 'wc-pskip';
      skipBtn.hidden = resolved;
      skipBtn.addEventListener('click', () => {
        if (checking) return;
        stopActiveAudio();
        if (!answers[cur]) answers[cur] = {status: 'skip'};
        if (cur < model.items.length - 1) {
          cur += 1;
          selectedChoice = null;
          savePlayDraft();
          render();
        } else {
          finishRun();
        }
      });

      bottom.append(mainBtn, skipBtn);
    }
    return [card, bottom];
  }

  let renderedQuestionKey = '';
  const questionAnnouncer = el('p', 'wisaa-sr-only');
  questionAnnouncer.setAttribute('role', 'status');
  questionAnnouncer.setAttribute('aria-live', 'polite');
  root.before(questionAnnouncer);
  function render(errorMsg) {
    const previousFocus = root.contains(document.activeElement) ? document.activeElement : null;
    const priorId = previousFocus?.id;
    const priorChoice = previousFocus?.getAttribute('data-choice');
    const questionKey = finished ? 'finished:' + runId : runId + ':' + cur;
    const changedQuestion = renderedQuestionKey && renderedQuestionKey !== questionKey;
    root.classList.toggle('wc-present', presentMode);
    const nodes = [renderTopBar()];
    const mb = renderModeBar();
    if (mb) nodes.push(mb);
    nodes.push(renderJumpGrid());
    if (finished) {
      nodes.push(renderEndScreen());
    } else {
      if (typeof restoredDraftNotice !== 'undefined' && restoredDraftNotice) {
        const notice = el('p', 'wc-note', restoredDraftNotice);
        notice.id = 'wc-restored-notice';
        notice.setAttribute('role', 'status');
        nodes.push(notice);
      }
      const curItem = model.items[cur];
      const tools = renderPracticeTools(curItem, resolveItemAudioSpec(curItem, model));
      if (tools) nodes.push(tools);
      nodes.push(...renderQuestion(errorMsg));
    }
    root.replaceChildren(...nodes);
    if (learningSyncNote) {
      const sync = el('p', 'wc-note', learningSyncNote + ' ');
      const link = el('a', '', 'فتح دفتر التعلم'); link.href = '/wisaa/learn'; sync.append(link); root.append(sync);
    }
    const heading = root.querySelector('.wc-qtext, h1, h2, h3');
    if (changedQuestion && heading) {
      heading.tabIndex = -1; heading.focus({preventScroll:false});
      questionAnnouncer.textContent = finished ? 'انتهت المحاولة. النتيجة والمراجعة.' : 'السؤال ' + AR(cur + 1) + ' من ' + AR(model.items.length);
    } else if (previousFocus) {
      const replacement = priorId ? document.getElementById(priorId) : priorChoice !== null && priorChoice !== undefined ? root.querySelector('[data-choice="' + priorChoice + '"]') : null;
      if (replacement && !replacement.disabled) replacement.focus({preventScroll:true});
    }
    renderedQuestionKey = questionKey;
    paintPresent();
    syncLearnerHelpDrawer();
  }

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && calcOpen) {
      calcOpen = false;
      const dr = document.getElementById('wc-calc-drawer');
      const tg = document.getElementById('wc-calc-toggle');
      if (dr) dr.hidden = true;
      if (tg) { tg.classList.remove('is-open'); tg.setAttribute('aria-expanded', 'false'); }
      return;
    }
    if (!model || finished || checking) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const active = document.activeElement;
    if (/input|textarea|select/i.test(active?.tagName || '') || active?.isContentEditable) return;
    const gsearch = document.getElementById('wisaa-gsearch');
    if ((gsearch && !gsearch.hidden) || document.querySelector('.wui-backdrop')) return;
    const ans = answers[cur];
    const resolved = Boolean(ans && (ans.status === 'ok' || ans.status === 'bad'));
    const arDigitIdx = '١٢٣٤'.indexOf(e.key);
    if (!resolved && !(mode === 'exam' && examSubmitted) && (/^[1-4]$/.test(e.key) || arDigitIdx >= 0)) {
      const idx = arDigitIdx >= 0 ? arDigitIdx : Number(e.key) - 1;
      const btn = root.querySelector('.wc-opt[data-choice="' + idx + '"]');
      if (btn && !btn.disabled) btn.click();
    } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && active?.tagName !== 'BUTTON' && active?.tagName !== 'A' && active?.tagName !== 'SUMMARY') {
      const mainBtn = document.getElementById('wc-pmain');
      if (mainBtn && !mainBtn.disabled) {
        e.preventDefault();
        mainBtn.click();
      }
    } else if (e.key.toLowerCase() === 'f' || e.code === 'KeyF') {
      const flagBtn = document.getElementById('wc-pflag');
      if (flagBtn) {
        e.preventDefault();
        flagBtn.click();
      }
    } else if ((e.key.toLowerCase() === 'h' || e.code === 'KeyH') && mode !== 'exam') {
      const det = root.querySelector('.wc-hint');
      if (det) {
        e.preventDefault();
        det.open = !det.open;
      } else {
        const fab = document.getElementById('wisaa-ai-fab');
        if (fab && !fab.hidden) {
          e.preventDefault();
          fab.click();
        }
      }
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const isRtl = getComputedStyle(root).direction !== 'ltr';
      const delta = e.key === 'ArrowLeft' ? (isRtl ? 1 : -1) : (isRtl ? -1 : 1);
      const nextIdx = cur + delta;
      if (nextIdx >= 0 && nextIdx < model.items.length) {
        e.preventDefault();
        stopActiveAudio();
        cur = nextIdx;
        selectedChoice = (mode === 'exam' && answers[cur] && answers[cur].status === 'picked') ? answers[cur].choice : null;
        render();
      }
    }
  });

  async function init() {
    try {
      const r = await fetch('/api/wisaa/catalog/model/' + encodeURIComponent(modelId), {
        credentials: 'same-origin',
        headers: {Accept: 'application/json'},
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.model || !Array.isArray(d.model.items) || !d.model.items.length) {
        const box = el('div', 'wisaa-empty');
        box.append(el('strong', '', 'تعذّر تحميل أسئلة النموذج'), el('p', '', d.messageAr || 'تحقق من الرابط أو عد إلى صفحة النموذج.'));
        const a = el('a', 'wisaa-btn wisaa-btn-primary', 'العودة للنموذج');
        a.href = backHref;
        box.append(a);
        root.replaceChildren(box);
        return;
      }
      fullModel = d.model;
      const savedDraft = readPlayDraft(fullModel);
      if (!savedDraft && fullModel.community && (fullModel.skipped || fullModel.unresolvedResources)) {
        renderedQuestionKey = 'preflight:' + runId;
        const gate = el('section', 'wisaa-card wc-partial-notice');
        gate.append(el('h1', '', 'قبل بدء التدريب'), el('p', '', 'هذا المصدر يضم ' + AR(fullModel.totalQuestions || 0) + ' سؤالًا. التدريب هنا يضم ' + AR(fullModel.items.length) + ' سؤالًا بإجابة واحدة وتصحيح فوري. بقية الأنواع تحتاج مراجعة المعلم.'));
        const back = el('a', 'wisaa-btn wisaa-btn-secondary', 'العودة لصفحة النموذج'); back.href = backHref;
        const start = el('button', 'wisaa-btn wisaa-btn-primary', 'ابدأ تدريب الأسئلة المتاحة فقط'); start.type = 'button';
        gate.append(back, start); root.replaceChildren(gate);
        await new Promise(resolve => start.addEventListener('click', resolve, {once:true}));
      }
      if (hasAudioItems(fullModel)) {
        await Promise.all([
          loadLocalAudioIndex(),
          fetch('/api/wisaa/audio/manifest', {credentials: 'same-origin', headers: {Accept: 'application/json'}})
            .then(mr => (mr.ok ? mr.json() : null))
            .then(md => { if (md && md.ok) audioManifest = md; })
            .catch(() => {}),
        ]);
      }
      startRun(fullModel, {isMistakes: false, nextMode: savedDraft?.mode || urlMode, restoreDraft: savedDraft});
    } catch (e) {
      const box = el('div', 'wisaa-empty');
      box.append(el('strong', '', 'تعذّر الاتصال بالخادم'), el('p', '', 'تحقق من الاتصال ثم أعد تحميل الصفحة.'));
      const a = el('a', 'wisaa-btn wisaa-btn-primary', 'العودة للنموذج');
      a.href = backHref;
      box.append(a);
      root.replaceChildren(box);
    }
  }

  init();
})();
