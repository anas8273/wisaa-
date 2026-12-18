// Wisa'a Interactive Initiatives Client — Hub & Focused Player (strict CSP, pure DOM).
(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const AR = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  const $ = id => document.getElementById(id);

  const PROVENANCE = {
    recorded_human: {tier: 'recorded_human', labelAr: 'تسجيل بشري معتمد'},
    studio_generated: {tier: 'studio_generated', labelAr: 'سرد صوتي مولّد مسبقًا (MP3 — غير بشري)'},
    studio_audio: {tier: 'studio_audio', labelAr: 'تسجيل استوديو حقيقي (MP3)'},
    device_fallback: {tier: 'device_fallback', labelAr: 'نطق الجهاز المؤقت (بديل عند غياب الملف الصوتي)'},
    tts_fallback: {tier: 'tts_fallback', labelAr: 'نطق تلقائي مؤقت من الجهاز'},
  };

  const AUDIO_DB_NAME = 'wisaa_audio_studio_v1';
  const AUDIO_STORE_NAME = 'recordings';
  const PREFS_KEY = 'wisaa_init_prefs_v1';
  const RUN_STORE_PREFIX = 'wisaa_init_run_v1:';
  const SCOPE_KEY = 'wisaa_scope';

  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'href') el.setAttribute('href', safeHref(v));
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of children.flat()) {
      if (c !== null && c !== undefined && c !== false) {
        el.append(c instanceof Node ? c : document.createTextNode(String(c)));
      }
    }
    return el;
  }

  function svgEl(tag, attrs, ...children) {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v !== null && v !== undefined) n.setAttribute(k, String(v));
    }
    for (const c of children.flat()) {
      if (c !== null && c !== undefined && c !== false) {
        n.append(c instanceof Node ? c : document.createTextNode(String(c)));
      }
    }
    return n;
  }

  function safeHref(v) {
    const s = String(v || '');
    return /^\/(?!\/)/.test(s) ? s : '#';
  }

  function show(target, ...nodes) {
    const node = typeof target === 'string' ? $(target) : target;
    if (!node) return;
    node.replaceChildren(...nodes.flat().filter(Boolean));
  }

  function alertBox(text, kind = 'warn') {
    return h('div', {
      class: kind === 'ok' ? 'wisaa-alert-ok' : 'wisaa-alert-warn',
      role: kind === 'ok' ? 'status' : 'alert',
    }, text);
  }

  function readLs(k, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(k) || 'null');
      return v === null ? fallback : v;
    } catch {
      return fallback;
    }
  }

  function writeLs(k, val) {
    try { localStorage.setItem(k, JSON.stringify(val)); } catch {}
  }

  function selectedSchool() {
    try { return localStorage.getItem(SCOPE_KEY) || ''; } catch { return ''; }
  }

  let cachedCsrf = null;
  async function ensureTeacherCsrf() {
    if (cachedCsrf) return cachedCsrf;
    try {
      const s = await fetch('/api/wisaa/catalog/session', {credentials: 'same-origin'});
      const sess = s.ok ? await s.json() : null;
      if (!sess?.signedIn) return null;
      const r = await fetch('/api/classroom/me', {credentials: 'same-origin'});
      if (r.ok) {
        const d = await r.json();
        cachedCsrf = d.csrf || null;
      }
    } catch {}
    return cachedCsrf;
  }

  async function api(url, {method = 'GET', body = null, teacherWrite = false} = {}) {
    const headers = {};
    const sel = selectedSchool();
    if (sel) headers['X-Wisaa-School'] = sel;
    if (body !== null) headers['Content-Type'] = 'application/json';
    if (teacherWrite) {
      const tok = await ensureTeacherCsrf();
      if (tok) headers['X-CSRF-Token'] = tok;
    }
    try {
      const res = await fetch(url, {
        method,
        credentials: 'same-origin',
        headers,
        body: body !== null ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      return {ok: res.ok, status: res.status, data};
    } catch {
      return {ok: false, status: 0, data: {messageAr: 'تعذر الاتصال بالخادم؛ حاول مجددًا.'}};
    }
  }

  function failBox(r) {
    return alertBox(r?.data?.messageAr || 'تعذر تنفيذ الطلب؛ تأكد من تسجيل الدخول أو أعد المحاولة.', 'warn');
  }

  // ==================== HUB PAGE (/wisaa/initiatives) ====================
  const hubRoot = $('wi-hub');
  if (hubRoot) {
    const resumeForm = $('wi-hub-resume-form');
    resumeForm?.addEventListener('submit', e => {
      e.preventDefault();
      const initId = $('wi-hub-resume-init')?.value || 'init-reading-mystery';
      const code = String($('wi-hub-resume-code')?.value || '').trim().toUpperCase();
      if (!code || code.length < 6) {
        show('wi-hub-resume-msg', alertBox('أدخل رمز الاستكمال الصحيح (مثل RES-XXXX-XXXX).', 'warn'));
        return;
      }
      location.href = `/wisaa/initiative/${encodeURIComponent(initId)}?resume=${encodeURIComponent(code)}`;
    });

    async function createAssignLink(initId) {
      const className = String($('wi-assign-class')?.value || '').trim() || 'الصف النشط';
      const r = await api(`/api/wisaa/initiatives/${encodeURIComponent(initId)}/assign`, {
        method: 'POST',
        body: {className},
        teacherWrite: true,
      });
      if (!r.ok) {
        show('wi-assign-out', failBox(r));
        return;
      }
      const a = r.data.assignment;
      const fullUrl = location.origin + a.sharePath;
      show('wi-assign-out', h('div', {class: 'wisaa-alert-ok', role: 'status'},
        h('strong', {}, 'تم إنشاء رابط مشاركة للفصل (' + a.className + ') — رمز التعيين: ' + a.assignCode),
        h('div', {class: 'wi-actions-row', style: 'margin-block-start:.45rem'},
          h('input', {class: 'wisaa-input', readonly: true, dir: 'ltr', value: fullUrl, 'aria-label': 'رابط مشاركة المبادرة'}),
          h('a', {class: 'wisaa-btn wisaa-btn-secondary', href: a.sharePath}, 'فتح الرابط كمتعلم'),
          h('button', {
            type: 'button',
            class: 'wisaa-btn wisaa-btn-ghost',
            onclick: () => { try { navigator.clipboard?.writeText(fullUrl); } catch {} },
          }, 'نسخ الرابط'))));
    }

    async function loadEvidence(initId) {
      const r = await api(`/api/wisaa/initiatives/${encodeURIComponent(initId)}/evidence`);
      if (!r.ok) {
        show('wi-ev-out', failBox(r));
        return;
      }
      const d = r.data;
      const c = d.counts || {};
      const masteryText = c.completedCount > 0 ? `${AR(c.transferPassedCount)} / ${AR(c.completedCount)} (${AR(c.transferMasteryPct)}%)` : '—';
      const rows = (d.participants || []).map(p => h('tr', {},
        h('td', {}, p.name + (p.studentRef ? ' (' + p.studentRef + ')' : '')),
        h('td', {}, p.statusAr),
        h('td', {}, p.resumedFromCheckpoint ? 'نعم' : 'لا'),
        h('td', {}, AR(p.audioPlayedCount || 0)),
        h('td', {}, p.transferPassed === null ? 'قيد التنفيذ' : (p.transferPassed ? 'أتقن مستقلًا' : 'يحتاج تدعيمًا')),
      ));
      show('wi-ev-out',
        h('div', {class: 'wi-ev-kpis'},
          h('div', {class: 'wi-ev-kpi'}, h('strong', {}, AR(c.startedCount || 0)), h('span', {}, 'بدؤوا النشاط')),
          h('div', {class: 'wi-ev-kpi'}, h('strong', {}, AR(c.completedCount || 0)), h('span', {}, 'مكتمل')),
          h('div', {class: 'wi-ev-kpi'}, h('strong', {}, AR(c.inProgressCount || 0)), h('span', {}, 'قيد التنفيذ')),
          h('div', {class: 'wi-ev-kpi'}, h('strong', {}, masteryText), h('span', {}, 'إتقان النقل المستقل')),
        ),
        h('p', {class: 'wisaa-muted', style: 'margin:0'}, d.denominatorNoteAr || ''),
        rows.length
          ? h('div', {class: 'wi-ev-table-wrap'},
              h('table', {class: 'wi-ev-table'},
                h('thead', {}, h('tr', {},
                  h('th', {}, 'المتعلم'),
                  h('th', {}, 'الحالة'),
                  h('th', {}, 'استئناف'),
                  h('th', {}, 'مقاطع صوتية'),
                  h('th', {}, 'مهمة النقل المستقلة'),
                )),
                h('tbody', {}, ...rows)))
          : h('p', {class: 'wisaa-muted'}, 'لا توجد مشاركات مسجلة في نطاقك لهذه المبادرة بعد. أنشئ رابط مشاركة للفصل وجرّب إكمال النشاط.'));
    }

    async function generateTeacherReport(initId) {
      const btn = $('wi-gen-report-btn');
      if (btn) btn.disabled = true;
      const r = await api(`/api/wisaa/initiatives/${encodeURIComponent(initId)}/generate-report`, {
        method: 'POST',
        body: {},
        teacherWrite: true,
      });
      if (btn) btn.disabled = false;
      if (!r.ok) {
        show('wi-report-out', failBox(r));
        return;
      }
      const rep = r.data.report;
      const evCount = Array.isArray(r.data.evidence) ? r.data.evidence.length : 0;
      show('wi-report-out', h('div', {class: 'wisaa-alert-ok', role: 'status'},
        h('strong', {}, `تم توليد تقرير المبادرة بنجاح دون اختبار: ${rep.title}`),
        h('p', {style: 'margin:.35rem 0'}, `العائلة: البرامج والمبادرات · الإصدار: v${rep.version} · الشواهد المرتبطة تلقائيًا: ${AR(evCount)} · المؤشرات محسوبة ومقفلة ضد التعديل اليدوي.`),
        h('div', {class: 'wi-actions-row'},
          h('a', {class: 'wisaa-btn wisaa-btn-primary', href: '/wisaa/reports'}, 'افتح التقرير في استوديو التقارير'),
          h('a', {class: 'wisaa-btn wisaa-btn-secondary', href: `/api/wisaa/reports/${encodeURIComponent(rep.id)}/export.docx`}, 'تنزيل Word (.docx)'))));
    }

    function activateHubTab(tabId) {
      if (typeof window.WisaaActivateTab === 'function' && window.WisaaActivateTab(tabId)) return;
      const wrap = hubRoot.querySelector('[data-ws-tabs="initiatives"]');
      if (!wrap) return;
      wrap.querySelectorAll('.ws-tab-btn[data-tab-target]').forEach(b => {
        const on = b.dataset.tabTarget === tabId;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
      });
      wrap.querySelectorAll('.ws-tab-panel[data-tab-id]').forEach(p => {
        const on = p.dataset.tabId === tabId;
        p.classList.toggle('is-active', on);
        p.setAttribute('aria-hidden', on ? 'false' : 'true');
      });
    }

    if (location.hash === '#wi-evidence-sec') activateHubTab('evidence');
    else if (location.hash === '#wi-generator-sec') activateHubTab('create');

    $('wi-create-assign-btn')?.addEventListener('click', () => {
      activateHubTab('evidence');
      const id = $('wi-ev-select')?.value || 'init-reading-mystery';
      createAssignLink(id);
    });
    $('wi-load-ev-btn')?.addEventListener('click', () => {
      activateHubTab('evidence');
      const id = $('wi-ev-select')?.value || 'init-reading-mystery';
      loadEvidence(id);
    });
    $('wi-gen-report-btn')?.addEventListener('click', () => {
      activateHubTab('evidence');
      const id = $('wi-ev-select')?.value || 'init-reading-mystery';
      generateTeacherReport(id);
    });

    hubRoot.querySelectorAll('[data-wi-share-init]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.wiShareInit;
        if ($('wi-ev-select')) $('wi-ev-select').value = id;
        activateHubTab('evidence');
        createAssignLink(id);
        $('wi-evidence-sec')?.scrollIntoView({behavior: 'smooth', block: 'start'});
      });
    });

    hubRoot.querySelectorAll('[data-wi-evidence-init]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.wiEvidenceInit;
        if ($('wi-ev-select')) $('wi-ev-select').value = id;
        activateHubTab('evidence');
        loadEvidence(id);
        $('wi-evidence-sec')?.scrollIntoView({behavior: 'smooth', block: 'start'});
      });
    });

    $('wi-generator-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = $('wig-submit-btn');
      if (btn) btn.disabled = true;
      const payload = {
        titleAr: $('wig-title')?.value || '',
        subjectAr: $('wig-subject')?.value || '',
        gradeAr: $('wig-grade')?.value || '',
        theme: $('wig-theme')?.value || 'civic',
        skillAr: $('wig-skill')?.value || '',
        openingText: $('wig-opening')?.value || '',
        decisionPrompt: $('wig-prompt')?.value || '',
        optimalChoiceLabel: $('wig-opt-label')?.value || '',
        optimalExplanation: $('wig-opt-exp')?.value || '',
        altChoiceLabel: $('wig-alt-label')?.value || '',
        altExplanation: $('wig-alt-exp')?.value || '',
        transferStem: $('wig-tr-stem')?.value || '',
        transferCorrectOption: $('wig-tr-ok')?.value || '',
        transferWrongOption1: $('wig-tr-bad1')?.value || '',
        className: $('wi-assign-class')?.value || 'الصف النشط',
      };
      const r = await api('/api/wisaa/initiatives', {method: 'POST', body: payload, teacherWrite: true});
      if (btn) btn.disabled = false;
      if (!r.ok) {
        show('wig-out', failBox(r));
        return;
      }
      const created = r.data.initiative;
      const assign = r.data.assignment;
      if ($('wi-ev-select')) {
        $('wi-ev-select').append(h('option', {value: created.id}, `${created.titleAr} (${created.subjectAr})`));
        $('wi-ev-select').value = created.id;
      }
      if ($('wi-hub-resume-init')) {
        $('wi-hub-resume-init').append(h('option', {value: created.id}, `${created.titleAr} (${created.subjectAr})`));
      }
      show('wig-out', h('div', {class: 'wisaa-alert-ok', role: 'status'},
        h('strong', {}, `تم إنشاء المبادرة وحفظها بنجاح: ${created.titleAr}`),
        h('div', {class: 'wi-actions-row', style: 'margin-block-start:.5rem'},
          h('a', {class: 'wisaa-btn wisaa-btn-primary', href: assign?.sharePath || `/wisaa/initiative/${encodeURIComponent(created.id)}`}, 'افتح المبادرة التفاعلية الآن'),
          h('span', {class: 'wi-mini-tag'}, 'رمز التعيين: ' + (assign?.assignCode || '—')))));
    });
    return;
  }

  // ==================== SHARED FOCUSED PLAYER (/wisaa/initiative/:id) ====================
  const root = $('wi-player-root');
  if (!root) return;

  const initId = root.dataset.initId || '';
  const initialAssignCode = root.dataset.assignCode || '';
  const initialResumeCode = root.dataset.resumeCode || '';

  const prefs = Object.assign({muted: false, captionsOn: true, slow: false}, readLs(PREFS_KEY, {}));
  let initiative = null;
  let run = null;
  let lastFeedback = null;
  let resumedBannerMsg = '';
  let audioCtx = null;

  // Single-channel interaction-gated audio state (ZERO autoplay before user gesture!)
  const activeAudio = {
    el: null,
    blobUrl: null,
    kind: null, // 'media' | 'tts'
    state: 'idle', // 'idle' | 'playing' | 'paused'
    clipId: null,
    audioUrl: null,
    transcript: '',
    tier: 'studio_generated',
    currentTime: 0,
    duration: 0,
    ttsTimer: null,
    ttsStartMs: 0,
    ttsRunId: 0,
    statusMsg: '',
  };

  function fmtLtrTime(sec) {
    const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function reducedMotionEnabled() {
    try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
  }

  // Distinct Web Audio sound cues per flagship initiative (strictly after interaction & silent when muted)
  function playSceneCue(treatment, kind = 'step') {
    if (prefs.muted) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;

      if (treatment === 'water_droplet') {
        // Gentle water droplet plink with upward pitch glide
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        const base = kind === 'warn' ? 390 : kind === 'complete' ? 620 : 520;
        osc.frequency.setValueAtTime(base, now);
        osc.frequency.exponentialRampToValueAtTime(base * 1.48, now + 0.12);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.065, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.24);
      } else {
        // Warm parchment / archival harp triad
        const notes = kind === 'warn'
          ? [329.63, 293.66]
          : kind === 'complete'
            ? [392.0, 493.88, 587.33]
            : [293.66, 369.99, 440.0];
        notes.forEach((freq, idx) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = 'triangle';
          const t0 = now + idx * 0.08;
          osc.frequency.setValueAtTime(freq, t0);
          gain.gain.setValueAtTime(0.001, t0);
          gain.gain.exponentialRampToValueAtTime(0.055, t0 + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(t0);
          osc.stop(t0 + 0.24);
        });
      }
    } catch {}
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

  async function findLocalHumanBlob(clipId) {
    if (!clipId) return null;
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

  /**
   * Stops ALL active audio cleanly — guaranteed zero overlap on every scene change, skip, or exit.
   */
  function stopNarration({keepStatus = false} = {}) {
    activeAudio.ttsRunId += 1;
    if (activeAudio.ttsTimer) {
      clearInterval(activeAudio.ttsTimer);
      activeAudio.ttsTimer = null;
    }
    if (activeAudio.el) {
      try {
        activeAudio.el.pause();
        activeAudio.el.currentTime = 0;
        activeAudio.el.removeAttribute('src');
        activeAudio.el.load();
      } catch {}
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
    if (!keepStatus) activeAudio.statusMsg = '';
    syncAudioBarUi();
  }

  window.addEventListener('pagehide', () => stopNarration());

  function currentSceneAudioSpec() {
    if (!initiative) return null;
    const phase = run?.phase || 'opening';
    if (phase === 'opening') {
      return {
        clipId: initiative.opening?.audioClipId || null,
        audioUrl: initiative.opening?.audioUrl || null,
        tier: initiative.opening?.audioTier || (initiative.opening?.audioUrl ? 'studio_generated' : 'device_fallback'),
        transcript: initiative.opening?.transcriptAr || initiative.opening?.sceneCaptionAr || '',
      };
    }
    if (phase === 'transfer') {
      const t = initiative.transferTask || {};
      const lastNode = Object.values(initiative.nodes || {}).find(n => n.kind === 'ready_for_transfer');
      return {
        clipId: lastNode?.audioClipId || null,
        audioUrl: lastNode?.audioUrl || null,
        tier: lastNode?.audioUrl ? (lastNode.audioTier || 'studio_generated') : 'device_fallback',
        transcript: `${t.titleAr || ''}. ${t.passageAr || ''} ${t.stemAr || ''}`.trim(),
      };
    }
    if (phase === 'completed') {
      return {
        clipId: null,
        audioUrl: null,
        tier: 'device_fallback',
        transcript: 'اكتملت المبادرة بنجاح وسُجلت شواهد نشاطك ومهمة النقل المستقلة.',
      };
    }
    const node = initiative.nodes?.[run?.currentNodeId || initiative.startNodeId];
    return {
      clipId: node?.audioClipId || null,
      audioUrl: node?.audioUrl || null,
      tier: node?.audioTier || (node?.audioUrl ? 'studio_generated' : 'device_fallback'),
      transcript: node?.transcriptAr || node?.narrationAr || '',
    };
  }

  function syncAudioBarUi() {
    const playBtn = $('wi-audio-play-btn');
    const fill = $('wi-audio-fill');
    const timeEl = $('wi-audio-time');
    const provEl = $('wi-audio-provenance');
    const statusEl = $('wi-audio-status');
    const captionBox = $('wi-caption-box');
    const captionText = $('wi-caption-text');
    const muteBtn = $('wi-mute-btn');
    const capBtn = $('wi-captions-btn');
    const speedBtn = $('wi-speed-btn');

    const spec = currentSceneAudioSpec();
    const playing = activeAudio.state === 'playing';
    const paused = activeAudio.state === 'paused';
    const dur = Math.max(1, activeAudio.duration || 16);
    const cur = Math.min(dur, Math.max(0, activeAudio.currentTime || 0));
    const pct = activeAudio.state === 'idle' && cur === 0 ? 0 : Math.min(100, Math.round((cur / dur) * 100));

    if (playBtn) {
      playBtn.setAttribute('aria-pressed', String(playing));
      const label = playing ? 'إيقاف مؤقت' : paused ? 'متابعة السرد' : 'استمع للسرد';
      playBtn.setAttribute('aria-label', label);
      playBtn.replaceChildren(
        svgEl('svg', {viewBox: '0 0 24 24', width: 18, height: 18, fill: 'currentColor', 'aria-hidden': 'true'},
          playing
            ? [svgEl('rect', {x: 6, y: 4, width: 4, height: 16, rx: 1}), svgEl('rect', {x: 14, y: 4, width: 4, height: 16, rx: 1})]
            : svgEl('path', {d: 'M7 4l13 8-13 8z'})),
        h('span', {}, label),
      );
    }
    if (fill) fill.style.inlineSize = pct + '%';
    if (timeEl) timeEl.textContent = fmtLtrTime(cur) + ' / ' + fmtLtrTime(activeAudio.duration || 0);
    if (provEl) {
      const effectiveTier = activeAudio.state !== 'idle' ? activeAudio.tier : (spec?.tier || 'studio_generated');
      const pInfo = PROVENANCE[effectiveTier] || PROVENANCE.device_fallback;
      provEl.dataset.audioTier = pInfo.tier;
      provEl.textContent = pInfo.labelAr;
    }
    if (statusEl) {
      statusEl.textContent = activeAudio.statusMsg || '';
      statusEl.hidden = !activeAudio.statusMsg;
    }
    if (captionBox) captionBox.hidden = !prefs.captionsOn;
    if (captionText && spec) captionText.textContent = spec.transcript || '';

    if (muteBtn) {
      muteBtn.setAttribute('aria-pressed', String(prefs.muted));
      muteBtn.classList.toggle('is-on', prefs.muted);
      const sp = muteBtn.querySelector('span');
      if (sp) sp.textContent = prefs.muted ? 'مكتوم' : 'الصوت';
    }
    if (capBtn) {
      capBtn.setAttribute('aria-pressed', String(prefs.captionsOn));
      capBtn.classList.toggle('is-on', prefs.captionsOn);
    }
    if (speedBtn) {
      speedBtn.setAttribute('aria-pressed', String(prefs.slow));
      speedBtn.classList.toggle('is-on', prefs.slow);
      const sp = speedBtn.querySelector('span');
      if (sp) sp.textContent = prefs.slow ? '٠٫٨٥×' : '١×';
    }
  }

  function sendCheckpoint(extra) {
    if (!run) return;
    api(`/api/wisaa/initiatives/${encodeURIComponent(initId)}/checkpoint`, {
      method: 'POST',
      body: Object.assign({runId: run.runId, resumeCode: run.resumeCode}, extra),
    }).catch(() => {});
  }

  function recordAudioPlayedCheckpoint(clipId, tier) {
    if (!run || !clipId) return;
    if (!run.audioPlayedClips) run.audioPlayedClips = [];
    if (!run.audioPlayedClips.includes(clipId)) run.audioPlayedClips.push(clipId);
    run.audioProvenance = tier;
    sendCheckpoint({audioClipId: clipId, audioProvenance: tier});
  }

  function startDeviceFallbackTts(spec) {
    if (prefs.muted) {
      activeAudio.statusMsg = 'الصوت مكتوم حاليًا؛ أوقف الكتم للاستماع للسرد.';
      syncAudioBarUi();
      return;
    }
    if (!('speechSynthesis' in window) || !spec.transcript) {
      activeAudio.tier = 'device_fallback';
      activeAudio.statusMsg = 'لا يتوفر صوت على هذا المتصفح؛ الترجمة النصية معروضة أدناه بالكامل.';
      syncAudioBarUi();
      return;
    }
    const token = ++activeAudio.ttsRunId;
    const allVoices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    const arVoice = allVoices.find(v => /^ar-SA/i.test(v.lang)) || allVoices.find(v => /^ar/i.test(v.lang)) || null;
    const estDur = Math.max(5, Math.round(spec.transcript.split(/\s+/).length / 2.2));
    activeAudio.kind = 'tts';
    activeAudio.state = 'playing';
    activeAudio.clipId = spec.clipId || 'tts_scene';
    activeAudio.tier = 'device_fallback';
    activeAudio.duration = estDur;
    activeAudio.currentTime = 0;
    activeAudio.ttsStartMs = Date.now();
    activeAudio.statusMsg = 'جارٍ تشغيل نطق الجهاز المؤقت…';

    const u = new SpeechSynthesisUtterance(spec.transcript);
    u.lang = arVoice?.lang || 'ar-SA';
    if (arVoice) u.voice = arVoice;
    u.rate = prefs.slow ? 0.82 : 0.96;

    u.onstart = () => {
      if (token !== activeAudio.ttsRunId) return;
      activeAudio.statusMsg = '';
      recordAudioPlayedCheckpoint(spec.clipId || 'tts_scene', 'device_fallback');
      syncAudioBarUi();
    };
    u.onend = () => {
      if (token !== activeAudio.ttsRunId) return;
      stopNarration();
    };
    u.onerror = () => {
      if (token !== activeAudio.ttsRunId) return;
      stopNarration({keepStatus: true});
      activeAudio.statusMsg = 'تعذر تشغيل نطق الجهاز؛ يمكنك متابعة القراءة عبر الترجمة النصية أدناه.';
      syncAudioBarUi();
    };

    activeAudio.ttsTimer = setInterval(() => {
      if (token !== activeAudio.ttsRunId || activeAudio.state !== 'playing') return;
      activeAudio.currentTime = Math.min(activeAudio.duration * 0.96, (Date.now() - activeAudio.ttsStartMs) / 1000);
      syncAudioBarUi();
    }, 220);

    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch {
      stopNarration({keepStatus: true});
      activeAudio.statusMsg = 'تعذر تشغيل نطق الجهاز؛ الترجمة النصية معروضة أدناه.';
    }
    syncAudioBarUi();
  }

  /**
   * Starts or toggles narration STRICTLY after a direct learner interaction.
   */
  async function playCurrentNarration({forceRestart = false} = {}) {
    const spec = currentSceneAudioSpec();
    if (!spec) return;

    if (!forceRestart && activeAudio.state === 'playing' && activeAudio.clipId === spec.clipId) {
      if (activeAudio.kind === 'media' && activeAudio.el) {
        activeAudio.el.pause();
        activeAudio.state = 'paused';
      } else {
        stopNarration();
      }
      syncAudioBarUi();
      return;
    }

    if (!forceRestart && activeAudio.state === 'paused' && activeAudio.kind === 'media' && activeAudio.el) {
      activeAudio.el.muted = prefs.muted;
      activeAudio.el.playbackRate = prefs.slow ? 0.85 : 1.0;
      activeAudio.state = 'playing';
      activeAudio.el.play().catch(() => { activeAudio.state = 'paused'; syncAudioBarUi(); });
      syncAudioBarUi();
      return;
    }

    stopNarration();

    // Priority 1: Local human recording in IndexedDB (honestly `recorded_human`)
    if (spec.clipId) {
      const localRec = await findLocalHumanBlob(spec.clipId);
      if (localRec && localRec.blob) {
        const blobUrl = URL.createObjectURL(localRec.blob);
        const audio = new Audio(blobUrl);
        audio.muted = prefs.muted;
        audio.playbackRate = prefs.slow ? 0.85 : 1.0;
        activeAudio.el = audio;
        activeAudio.blobUrl = blobUrl;
        activeAudio.kind = 'media';
        activeAudio.state = 'playing';
        activeAudio.clipId = spec.clipId;
        activeAudio.tier = 'recorded_human';
        activeAudio.duration = Number(localRec.durationSec) || 15;
        audio.addEventListener('loadedmetadata', () => {
          if (Number.isFinite(audio.duration) && audio.duration > 0) activeAudio.duration = audio.duration;
          syncAudioBarUi();
        });
        audio.addEventListener('timeupdate', () => {
          if (activeAudio.el !== audio) return;
          activeAudio.currentTime = audio.currentTime;
          syncAudioBarUi();
        });
        audio.addEventListener('ended', () => {
          if (activeAudio.el !== audio) return;
          activeAudio.state = 'idle';
          activeAudio.currentTime = activeAudio.duration;
          syncAudioBarUi();
        });
        audio.addEventListener('error', () => {
          if (activeAudio.el !== audio) return;
          stopNarration();
          startDeviceFallbackTts(spec);
        });
        try {
          await audio.play();
          recordAudioPlayedCheckpoint(spec.clipId, 'recorded_human');
          syncAudioBarUi();
          return;
        } catch {
          stopNarration();
        }
      }
    }

    // Priority 2: Studio-generated static MP3 via /api/wisaa/audio/clip/<id>.mp3 (`studio_generated`)
    if (spec.audioUrl) {
      const audio = new Audio(spec.audioUrl);
      audio.preload = 'auto';
      audio.muted = prefs.muted;
      audio.playbackRate = prefs.slow ? 0.85 : 1.0;
      activeAudio.el = audio;
      activeAudio.kind = 'media';
      activeAudio.state = 'playing';
      activeAudio.clipId = spec.clipId;
      activeAudio.audioUrl = spec.audioUrl;
      activeAudio.tier = spec.tier === 'recorded_human' ? 'recorded_human' : 'studio_generated';
      activeAudio.duration = 18;
      activeAudio.currentTime = 0;
      activeAudio.statusMsg = '';

      // Expose reference safely on root for audible verification telemetry (zero secrets)
      root._wisaaActiveAudioEl = audio;

      audio.addEventListener('loadedmetadata', () => {
        if (activeAudio.el !== audio) return;
        if (Number.isFinite(audio.duration) && audio.duration > 0) activeAudio.duration = audio.duration;
        syncAudioBarUi();
      });
      audio.addEventListener('timeupdate', () => {
        if (activeAudio.el !== audio) return;
        activeAudio.currentTime = audio.currentTime;
        syncAudioBarUi();
      });
      audio.addEventListener('ended', () => {
        if (activeAudio.el !== audio) return;
        activeAudio.state = 'idle';
        activeAudio.currentTime = activeAudio.duration;
        syncAudioBarUi();
      });
      audio.addEventListener('error', () => {
        if (activeAudio.el !== audio) return;
        stopNarration();
        startDeviceFallbackTts(spec);
      });

      syncAudioBarUi();
      try {
        await audio.play();
        recordAudioPlayedCheckpoint(spec.clipId, activeAudio.tier);
        syncAudioBarUi();
        return;
      } catch {
        stopNarration();
        startDeviceFallbackTts(spec);
        return;
      }
    }

    // Priority 3: Honest device Web Speech fallback
    startDeviceFallbackTts(spec);
  }

  // ==================== OBSERVABLE VISUAL CONSEQUENCE SVGs (IN-PLACE SMOOTH PATCHING) ====================

  function computeManuscriptVisuals(state) {
    const status = state?.manuscriptStatus || 'missing';
    const clues = Number(state?.cluesExamined) || 0;
    const strength = Math.min(100, Math.max(0, Number(state?.evidenceStrength) || 0));
    const isRestored = status === 'restored';
    const isLinked = status === 'clue_linked' || isRestored;
    const isMismatch = status === 'mismatch_alert';
    const frameStroke = isRestored ? '#047857' : isMismatch ? '#B91C1C' : '#1D4ED8';
    const sealColor = isRestored ? '#047857' : isLinked ? '#1D4ED8' : isMismatch ? '#B91C1C' : '#D97706';
    const statusLabel = isRestored
      ? 'اكتمل التوثيق — المخطوطة في الخزانة العلوية الجافة'
      : isLinked
        ? 'تم الربط النصي بالخزانة العلوية الجافة'
        : isMismatch
          ? 'تعارض نصي — راجع البطاقات والزمن'
          : 'الصفحة الأخيرة مفقودة — افحص البطاقات';
    return {clues, strength, isRestored, isLinked, isMismatch, frameStroke, sealColor, statusLabel};
  }

  function renderManuscriptSvg(state) {
    const el = svgEl('svg', {viewBox: '0 0 420 230', class: 'wi-scene-svg', 'data-svg-kind': 'manuscript', role: 'img'},
      svgEl('rect', {x: 0, y: 0, width: 420, height: 230, rx: 14, fill: 'var(--wi-s0)'}),
      svgEl('rect', {'data-ms': 'vault', class: 'wi-svg-trans', x: 245, y: 18, width: 155, height: 68, rx: 10}),
      svgEl('text', {x: 322, y: 42, 'text-anchor': 'middle', fill: 'var(--wi-si)', 'font-size': 12, 'font-weight': 700}, 'الخزانة العلوية الجافة'),
      svgEl('text', {'data-ms': 'vault-lbl', x: 322, y: 64, 'text-anchor': 'middle', 'font-size': 11}),
      svgEl('rect', {'data-ms': 'shelf', class: 'wi-svg-trans', x: 245, y: 102, width: 155, height: 60, rx: 10, fill: 'var(--wi-s2)', 'stroke-width': 1.5, 'stroke-dasharray': '5 3'}),
      svgEl('text', {x: 322, y: 128, 'text-anchor': 'middle', fill: 'var(--wi-ochre)', 'font-size': 11.5, 'font-weight': 700}, 'الرف الشرقي (رطوبة)'),
      svgEl('text', {x: 322, y: 147, 'text-anchor': 'middle', fill: 'var(--wi-sm)', 'font-size': 10.5}, 'نُقلت منه السجلات القديمة'),
      svgEl('rect', {'data-ms': 'frame', class: 'wi-svg-trans', x: 20, y: 18, width: 202, height: 146, rx: 10, fill: 'var(--wi-s3)', 'stroke-width': 2.5}),
      svgEl('line', {x1: 38, y1: 42, x2: 202, y2: 42, stroke: 'var(--wi-sa)', 'stroke-width': 2.5, opacity: 0.8}),
      svgEl('line', {x1: 38, y1: 62, x2: 194, y2: 62, stroke: 'var(--wi-si)', 'stroke-width': 2, opacity: 0.3}),
      svgEl('line', {x1: 38, y1: 80, x2: 186, y2: 80, stroke: 'var(--wi-si)', 'stroke-width': 2, opacity: 0.3}),
      svgEl('rect', {'data-ms': 'slot', class: 'wi-svg-trans', x: 38, y: 96, width: 162, height: 48, rx: 8}),
      svgEl('text', {'data-ms': 'slot-lbl', x: 119, y: 124, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700}),
      ...[0, 1, 2].map(idx => svgEl('circle', {'data-ms': `clue-c-${idx}`, class: 'wi-svg-trans', cx: 48 + idx * 34, cy: 194, r: 12, stroke: 'var(--wi-sa)', 'stroke-width': 1.5})),
      ...[0, 1, 2].map(idx => svgEl('text', {'data-ms': `clue-t-${idx}`, x: 48 + idx * 34, y: 198, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700}, AR(idx + 1))),
      svgEl('circle', {'data-ms': 'seal', cx: 380, cy: 194, r: 17, class: 'wi-svg-trans'}),
      svgEl('text', {'data-ms': 'strength', x: 380, y: 199, 'text-anchor': 'middle', fill: '#FFFFFF', 'font-size': 12, 'font-weight': 800}),
      svgEl('text', {'data-ms': 'status', x: 248, y: 198, 'text-anchor': 'middle', fill: 'var(--wi-si)', 'font-size': 11.5, 'font-weight': 700}));
    patchManuscriptSvg(el, state);
    return el;
  }

  function patchManuscriptSvg(svgNode, state) {
    const m = computeManuscriptVisuals(state);
    const q = key => svgNode.querySelector(`[data-ms="${key}"]`);
    const sa = (key, attrs, txt) => {
      const n = q(key);
      if (!n) return;
      for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
      if (txt !== undefined) n.textContent = txt;
    };
    svgNode.setAttribute('aria-label', `لوحة أرشيف المخطوطة: ${m.statusLabel} — قوة الاستدلال ${m.strength}%`);
    sa('vault', {fill: m.isLinked ? 'var(--wi-sok)' : 'var(--wi-s1)', stroke: m.isLinked ? '#047857' : 'var(--wi-sb)', 'stroke-width': m.isLinked ? 2.5 : 1.5});
    sa('vault-lbl', {fill: m.isLinked ? '#047857' : 'var(--wi-sm)'}, m.isLinked ? '✓ الموقع المثبّت بالدليل' : 'غرفة الأرشيف');
    sa('shelf', {stroke: m.isMismatch ? '#B91C1C' : 'var(--wi-sb)'});
    sa('frame', {stroke: m.frameStroke});
    sa('slot', {fill: m.isRestored ? 'var(--wi-sok)' : 'var(--wi-s4)', stroke: m.frameStroke, 'stroke-dasharray': m.isRestored ? 'none' : '4 3'});
    sa('slot-lbl', {fill: m.isRestored ? '#047857' : 'var(--wi-ochre)'}, m.isRestored ? '✓ الصفحة الأخيرة مُستعادة' : 'موضع الصفحة المفقودة');
    for (let idx = 0; idx < 3; idx++) {
      sa(`clue-c-${idx}`, {fill: idx < m.clues ? '#1D4ED8' : 'var(--wi-s1)'});
      sa(`clue-t-${idx}`, {fill: idx < m.clues ? '#FFFFFF' : 'var(--wi-sm)'});
    }
    const seal = q('seal');
    if (seal) { seal.setAttribute('fill', m.sealColor); seal.classList.toggle('wi-anim-seal', m.isRestored); }
    sa('strength', null, `${AR(m.strength)}٪`);
    sa('status', null, m.statusLabel);
  }

  function computeWaterVisuals(state) {
    const tankPct = Math.min(100, Math.max(0, Number(state?.tankLevelPct) || 0));
    const savedL = Math.max(0, Number(state?.litersSavedDaily) || 0);
    const budget = Math.max(0, Number(state?.budgetRemainingSar) || 0);
    const sust = Math.max(0, Number(state?.sustainabilityScore) || 0);
    const leakActive = Number(state?.pipeLeakActive) === 1;
    const evap = state?.evaporationLevel || 'high';
    const waterH = Math.max(6, Math.round((tankPct / 100) * 116));
    const waterY = 148 - waterH;
    const waterColor = tankPct >= 70 ? '#1D4ED8' : tankPct >= 50 ? '#10B981' : '#D97706';
    const budgetColor = budget < 200 ? '#B91C1C' : 'var(--wi-si)';
    const sunFill = evap === 'low' ? '#10B981' : evap === 'medium' ? '#F59E0B' : '#D97706';
    const sunOpacity = evap === 'low' ? '0.45' : '0.88';
    const evapLabel = evap === 'low' ? 'ري الفجر · تبخر منخفض' : evap === 'medium' ? 'ري المساء · تبخر متوسط' : 'شمس الظهيرة · تبخر مرتفع';
    return {tankPct, savedL, budget, sust, leakActive, waterH, waterY, waterColor, budgetColor, sunFill, sunOpacity, evapLabel};
  }

  function renderWaterTankSvg(state) {
    const el = svgEl('svg', {viewBox: '0 0 420 230', class: 'wi-scene-svg', 'data-svg-kind': 'water', role: 'img'},
      svgEl('rect', {x: 0, y: 0, width: 420, height: 230, rx: 14, fill: 'var(--wi-s0)'}),
      svgEl('circle', {'data-wt': 'sun', class: 'wi-svg-trans', cx: 66, cy: 42, r: 18}),
      svgEl('text', {'data-wt': 'evap-lbl', x: 66, y: 74, 'text-anchor': 'middle', fill: 'var(--wi-si)', 'font-size': 10.5, 'font-weight': 700}),
      svgEl('rect', {x: 142, y: 26, width: 136, height: 126, rx: 14, fill: 'var(--wi-s3)', stroke: 'var(--wi-sa)', 'stroke-width': 2.8}),
      svgEl('rect', {'data-wt': 'water', class: 'wi-tank-water', x: 147, width: 126, rx: 9, opacity: 0.9}),
      svgEl('g', {'data-wt': 'wave-wrap', class: 'wi-tank-wave-wrap'},
        svgEl('path', {d: 'M147 0 Q178 -5 210 0 T273 0', fill: 'none', stroke: '#E6F4F0', 'stroke-width': 2.6, 'stroke-linecap': 'round', opacity: 0.72, class: reducedMotionEnabled() ? '' : 'wi-anim-wave'})),
      svgEl('text', {'data-wt': 'pct', x: 210, y: 95, 'text-anchor': 'middle', 'font-size': 22, 'font-weight': 800}),
      svgEl('text', {'data-wt': 'sub', x: 210, y: 115, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700}, 'خزان المدرسة'),
      svgEl('line', {x1: 278, y1: 118, x2: 368, y2: 118, stroke: 'var(--wi-sa)', 'stroke-width': 8, 'stroke-linecap': 'round'}),
      svgEl('circle', {'data-wt': 'valve', class: 'wi-svg-trans', cx: 332, cy: 118, r: 11}),
      svgEl('text', {'data-wt': 'valve-lbl', x: 344, y: 94, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700}),
      svgEl('g', {'data-wt': 'leak-drip', class: 'wi-leak-group'},
        svgEl('g', {class: reducedMotionEnabled() ? '' : 'wi-anim-drip'},
          svgEl('path', {d: 'M332 132 C332 132 325 144 332 148 C339 144 332 132 332 132 Z', fill: '#0E9F6E'}))),
      svgEl('text', {'data-wt': 'leak-sealed', class: 'wi-leak-sealed', x: 332, y: 146, 'text-anchor': 'middle', fill: '#047857', 'font-size': 10.5, 'font-weight': 700}, '٠ قطرة هدر'),
      svgEl('rect', {x: 24, y: 144, width: 92, height: 14, rx: 6, fill: '#047857', opacity: 0.78}),
      svgEl('circle', {cx: 50, cy: 130, r: 15, fill: '#0E9F6E'}),
      svgEl('circle', {cx: 86, cy: 126, r: 18, fill: '#047857'}),
      svgEl('rect', {x: 18, y: 174, width: 384, height: 42, rx: 10, fill: 'var(--wi-s3)', stroke: 'var(--wi-sb)', 'stroke-width': 1.4}),
      svgEl('text', {'data-wt': 'saved', x: 330, y: 199, 'text-anchor': 'middle', fill: '#047857', 'font-size': 12.5, 'font-weight': 800}),
      svgEl('text', {'data-wt': 'budget', x: 205, y: 199, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 800}),
      svgEl('text', {'data-wt': 'sust', x: 84, y: 199, 'text-anchor': 'middle', fill: 'var(--wi-sa)', 'font-size': 12.5, 'font-weight': 800}));
    patchWaterTankSvg(el, state);
    return el;
  }

  function patchWaterTankSvg(svgNode, state) {
    const w = computeWaterVisuals(state);
    const sa = (key, attrs, txt) => {
      const n = svgNode.querySelector(`[data-wt="${key}"]`);
      if (!n) return;
      for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
      if (txt !== undefined) n.textContent = txt;
    };
    svgNode.setAttribute('aria-label', `محاكاة خزان مياه المدرسة: مستوى الخزان ${w.tankPct}%، الوفر اليومي ${w.savedL} لتر، المتبقي من الميزانية ${w.budget} ريال، ${w.leakActive ? 'يوجد تسرب نشط' : 'التسرب مغلق'}`);
    sa('sun', {fill: w.sunFill, opacity: w.sunOpacity});
    sa('evap-lbl', null, w.evapLabel);
    sa('water', {y: w.waterY, height: w.waterH, fill: w.waterColor, 'data-water-level': w.tankPct});
    const waveWrap = svgNode.querySelector('[data-wt="wave-wrap"]');
    if (waveWrap) waveWrap.style.transform = `translateY(${w.waterY}px)`;
    sa('pct', {fill: w.tankPct >= 52 ? '#FFFFFF' : 'var(--wi-si)'}, `${AR(w.tankPct)}٪`);
    sa('sub', {fill: w.tankPct >= 52 ? '#E6F4F0' : 'var(--wi-sm)'});
    const vc = w.leakActive ? '#B91C1C' : '#047857';
    sa('valve', {fill: vc});
    sa('valve-lbl', {fill: vc}, w.leakActive ? 'تسرب نشط!' : 'صمام محكم ✓');
    sa('leak-drip', {opacity: w.leakActive ? 1 : 0});
    sa('leak-sealed', {opacity: w.leakActive ? 0 : 1});
    sa('saved', null, `+${AR(w.savedL)} لتر/يوم`);
    sa('budget', {fill: w.budgetColor}, `الميزانية: ${AR(w.budget)} ريال`);
    sa('sust', null, `استدامة: ${AR(w.sust)}`);
  }

  function renderVisualStage(state) {
    if (initiative?.theme === 'water') return renderWaterTankSvg(state);
    return renderManuscriptSvg(state);
  }

  function patchVisualStageInPlace(visualPanel, state) {
    const svgNode = visualPanel?.querySelector('svg.wi-scene-svg');
    if (!svgNode) return false;
    const expectedKind = initiative?.theme === 'water' ? 'water' : 'manuscript';
    if (svgNode.dataset.svgKind !== expectedKind) return false;
    if (expectedKind === 'water') patchWaterTankSvg(svgNode, state);
    else patchManuscriptSvg(svgNode, state);
    return true;
  }

  function patchMetersInPlace(visualPanel, state) {
    const meters = initiative?.meters || [];
    for (const m of meters) {
      const card = visualPanel?.querySelector(`.wi-meter-card[data-meter-key="${CSS.escape(m.key)}"]`);
      if (!card) continue;
      const val = Number(state?.[m.key]) || 0;
      const pct = m.max > m.min ? Math.min(100, Math.max(0, Math.round(((val - m.min) / (m.max - m.min)) * 100))) : 0;
      const valEl = card.querySelector('.wi-meter-top strong');
      if (valEl) valEl.textContent = `${AR(val)} ${m.unitAr || ''}`.trim();
      const bar = card.querySelector('.wi-meter-bar');
      if (bar) bar.setAttribute('aria-valuenow', String(val));
      const fill = card.querySelector('.wi-meter-fill');
      if (fill) fill.style.inlineSize = `${pct}%`;
    }
  }

  function renderMeters(state) {
    const grid = h('div', {class: 'wi-meters-grid', 'aria-label': 'مؤشرات الأثر الحية'},
      ...(initiative?.meters || []).map(m => h('div', {class: 'wi-meter-card', 'data-meter-key': m.key},
        h('div', {class: 'wi-meter-top'}, h('span', {}, m.labelAr), h('strong', {})),
        h('div', {class: 'wi-meter-bar', role: 'progressbar', 'aria-valuemin': String(m.min), 'aria-valuemax': String(m.max), 'aria-label': m.labelAr},
          h('span', {class: `wi-meter-fill wi-meter-fill--${m.tone || 'teal'}`})))));
    patchMetersInPlace(grid, state);
    return grid;
  }

  function persistLocalRunPointer() {
    if (!run) return;
    writeLs(RUN_STORE_PREFIX + initId, {
      runId: run.runId,
      resumeCode: run.resumeCode,
      phase: run.phase,
      updatedAt: Date.now(),
    });
    const chip = $('wi-resume-chip');
    if (chip && run.resumeCode) {
      chip.hidden = false;
      chip.textContent = 'رمز الاستكمال: ' + run.resumeCode;
    }
    const saveStatus = $('wi-save-status');
    if (saveStatus) {
      saveStatus.textContent = run.status === 'completed'
        ? 'اكتملت المبادرة وحُفظت شواهدها على الخادم'
        : `محفوظ تلقائيًا · رمز الاستكمال: ${run.resumeCode}`;
    }
  }

  function renderResumeBar() {
    if (!run || !run.resumeCode) return null;
    const resumeUrl = `${location.origin}/wisaa/initiative/${encodeURIComponent(initId)}?resume=${encodeURIComponent(run.resumeCode)}`;
    const copyFeedback = h('span', {class: 'wisaa-muted'}, '');
    return h('div', {class: 'wi-resume-bar', id: 'wi-resume-bar'},
      h('div', {},
        'للاستكمال من أي متصفح أو جهاز آخر استخدم الرمز: ',
        h('span', {class: 'wi-resume-code', id: 'wi-active-resume-code', dir: 'ltr'}, run.resumeCode)),
      h('div', {class: 'wi-actions-row'},
        h('button', {
          type: 'button',
          class: 'wisaa-btn wisaa-btn-ghost',
          id: 'wi-copy-resume-btn',
          onclick: () => {
            try { navigator.clipboard?.writeText(resumeUrl); } catch {}
            copyFeedback.textContent = 'تم نسخ رابط الاستكمال';
          },
        }, 'نسخ رابط الاستكمال'),
        copyFeedback));
  }

  async function startNewRun({skipOpening = false, playAudio = false, learnerName = '', learnerRef = ''} = {}) {
    stopNarration();
    const r = await api(`/api/wisaa/initiatives/${encodeURIComponent(initId)}/start`, {
      method: 'POST',
      body: {
        assignCode: initialAssignCode,
        openingSkipped: skipOpening,
        learnerName: learnerName || 'متعلم',
        learnerRef: learnerRef || undefined,
        muted: prefs.muted,
        captionsOn: prefs.captionsOn,
      },
    });
    if (!r.ok) {
      show('wi-stage-mount', failBox(r));
      return;
    }
    run = r.data.run;
    lastFeedback = null;
    if (!skipOpening) {
      // Transition cleanly from opening to first interactive node right after starting run
      run.phase = 'node';
      await api(`/api/wisaa/initiatives/${encodeURIComponent(initId)}/checkpoint`, {
        method: 'POST',
        body: {runId: run.runId, resumeCode: run.resumeCode, phase: 'node', openingSkipped: false},
      });
    }
    persistLocalRunPointer();
    renderStage();
    playSceneCue(initiative?.soundTreatment, 'step');
    if (playAudio && !prefs.muted) {
      await playCurrentNarration({forceRestart: true});
    }
  }

  async function handleInspectCard(cardId) {
    if (!run) return;
    if (!run.inspectedCards) run.inspectedCards = [];
    if (run.inspectedCards.includes(cardId)) return;
    const r = await api(`/api/wisaa/initiatives/${encodeURIComponent(initId)}/checkpoint`, {
      method: 'POST',
      body: {runId: run.runId, resumeCode: run.resumeCode, inspectedCardId: cardId},
    });
    if (r.ok && r.data.run) {
      run = r.data.run;
      persistLocalRunPointer();
      playSceneCue(initiative?.soundTreatment, 'step');
      renderStage();
      return;
    }
    const dec = $('wi-decision-panel');
    dec?.querySelector('.wi-inspect-err')?.remove();
    const err = alertBox(r?.data?.messageAr || 'تعذر فتح بطاقة الدليل الآن؛ أعد المحاولة.', 'warn');
    err.classList.add('wi-inspect-err');
    const card = dec && [...dec.querySelectorAll('[data-ev-card]')].find(n => n.dataset.evCard === cardId);
    if (card) card.append(err);
    else if (dec) dec.prepend(err);
    else show('wi-stage-mount', failBox(r));
  }

  async function handleChoice(nodeId, choiceId) {
    if (!run) return;
    // Stop old narration immediately on every scene/branch transition (ZERO audio overlap!)
    stopNarration();
    const nextSeq = (Number(run.stepSeq) || 0) + 1;
    const r = await api(`/api/wisaa/initiatives/${encodeURIComponent(initId)}/checkpoint`, {
      method: 'POST',
      body: {
        runId: run.runId,
        resumeCode: run.resumeCode,
        event: 'choice',
        nodeId,
        choiceId,
        stepSeq: nextSeq,
      },
    });
    if (!r.ok) {
      show('wi-stage-mount', failBox(r));
      return;
    }
    run = r.data.run;
    lastFeedback = r.data.lastFeedback || null;
    persistLocalRunPointer();
    playSceneCue(initiative?.soundTreatment, lastFeedback?.tone === 'risk' ? 'warn' : 'step');
    renderStage();
  }

  async function handleSubmitTransfer(choiceId) {
    if (!run) return;
    stopNarration();
    const r = await api(`/api/wisaa/initiatives/${encodeURIComponent(initId)}/transfer`, {
      method: 'POST',
      body: {runId: run.runId, resumeCode: run.resumeCode, choiceId},
    });
    if (!r.ok) {
      const box = $('wi-transfer-err');
      if (box) show(box, failBox(r));
      return;
    }
    run = r.data.run;
    persistLocalRunPointer();
    playSceneCue(initiative?.soundTreatment, 'complete');
    renderStage();
  }

  function renderStage() {
    if (!initiative) return;
    syncAudioBarUi();

    // 1. Opening Scene (before run starts OR phase === 'opening')
    if (!run || run.phase === 'opening') {
      const op = initiative.opening || {};
      const nameInput = h('input', {id: 'wi-learner-name', class: 'wisaa-input', placeholder: 'اختياري: اسمك للشواهد (مثال: ريم العتيبي)', maxlength: '80'});
      const refInput = h('input', {id: 'wi-learner-ref', class: 'wisaa-input', placeholder: 'اختياري: رقم الطالب أو الفصل', maxlength: '60'});
      show('wi-stage-mount',
        h('section', {class: 'wi-opening-stage', id: 'wi-opening-scene', 'data-scene-phase': 'opening'},
          h('div', {class: 'wi-opening-copy'},
            h('span', {class: 'wi-step-tag'}, op.eyebrowAr || initiative.subjectAr),
            h('h2', {}, op.headlineAr || initiative.titleAr),
            h('p', {}, op.sceneCaptionAr || initiative.subtitleAr),
            h('div', {class: 'wi-opening-cta-row'},
              h('button', {
                type: 'button',
                id: 'wi-start-audio-btn',
                class: 'wisaa-btn wisaa-btn-primary wi-instant-start-btn',
                onclick: () => startNewRun({skipOpening: false, playAudio: true, learnerName: nameInput.value.trim(), learnerRef: refInput.value.trim()}),
              }, 'ابدأ المغامرة فورًا'),
              h('button', {
                type: 'button',
                id: 'wi-open-listen-btn',
                class: 'wisaa-btn wisaa-btn-secondary',
                onclick: () => playCurrentNarration({forceRestart: true}),
              }, 'استمع للمقدمة'),
              op.skippable !== false ? h('button', {
                type: 'button',
                id: 'wi-skip-opening-btn',
                class: 'wisaa-btn wisaa-btn-ghost',
                onclick: () => startNewRun({skipOpening: true, playAudio: false, learnerName: nameInput.value.trim(), learnerRef: refInput.value.trim()}),
              }, op.skipLabelAr || 'تخطّي المقدمة') : null,
            ),
            h('div', {class: 'wi-learner-entry'},
              h('label', {}, 'اسمك (اختياري — لشواهد المعلم)', nameInput),
              h('label', {}, 'الفصل / المعرّف (اختياري)', refInput),
            )),
          h('div', {class: 'wi-scene-svg-box'}, renderVisualStage(initiative.initialState))));
      return;
    }

    // 2. Fresh Independent Transfer Task
    if (run.phase === 'transfer') {
      const task = initiative.transferTask || {};
      let pickedOpt = '';
      const errBox = h('div', {id: 'wi-transfer-err'});
      const submitBtn = h('button', {
        type: 'button',
        id: 'wi-transfer-submit-btn',
        class: 'wisaa-btn wisaa-btn-primary',
        onclick: () => {
          if (!pickedOpt) {
            show(errBox, alertBox('اختر إجابة لمهمة النقل المستقلة قبل الاعتماد.', 'warn'));
            return;
          }
          handleSubmitTransfer(pickedOpt);
        },
      }, 'اعتماد إجابة مهمة النقل المستقلة');

      show('wi-stage-mount',
        resumedBannerMsg ? alertBox(resumedBannerMsg, 'ok') : null,
        renderResumeBar(),
        h('section', {class: 'wi-transfer-panel', id: 'wi-transfer-scene', 'data-scene-phase': 'transfer'},
          h('span', {class: 'wi-step-tag'}, task.badgeAr || 'مهمة نقل مستقلة · دون تلميحات'),
          h('h2', {style: 'margin:0'}, task.titleAr || 'مهمة النقل المستقلة'),
          task.passageAr ? h('div', {class: 'wi-passage-card'}, task.passageAr) : null,
          h('p', {style: 'margin:0;font-weight:700;font-size:1.02rem'}, task.stemAr || ''),
          h('fieldset', {class: 'wi-choices-list', style: 'border:0;padding:0;margin:0'},
            h('legend', {class: 'wisaa-sr-only'}, 'خيارات مهمة النقل المستقلة'),
            ...(task.options || []).map(opt => h('label', {class: 'wi-transfer-opt'},
              h('input', {
                type: 'radio',
                name: 'wi-transfer-choice',
                value: opt.id,
                onchange: () => { pickedOpt = opt.id; },
              }),
              h('span', {}, opt.textAr)))),
          errBox,
          h('div', {class: 'wi-actions-row'}, submitBtn)));
      return;
    }

    // 3. Completion & Evidence Summary Screen
    if (run.phase === 'completed') {
      const tr = run.independentTransfer || {};
      show('wi-stage-mount',
        h('section', {class: 'wi-complete-panel', id: 'wi-complete-scene', 'data-scene-phase': 'completed'},
          h('span', {class: 'wi-step-tag'}, 'اكتملت المبادرة وحُفظت شواهدها'),
          h('h2', {style: 'margin:0'}, tr.passed
            ? 'أحسنت! أتممت المبادرة وأتقنت مهمة النقل المستقلة'
            : 'أتممت مسار المبادرة — راجع تفسير مهمة النقل المستقلة'),
          h('div', {class: `wi-feedback-box${tr.passed ? '' : ' wi-feedback-box--partial'}`},
            h('strong', {}, tr.passed ? 'نتيجة النقل المستقل: إتقان مستقل (١ / ١)' : 'نتيجة النقل المستقل: تحتاج تدعيمًا إضافيًا (٠ / ١)'),
            h('p', {style: 'margin:0'}, tr.explanationAr || '')),
          h('div', {class: 'wi-scene-svg-box'}, renderVisualStage(run.state)),
          renderMeters(run.state),
          h('div', {class: 'wi-actions-row'},
            h('a', {class: 'wisaa-btn wisaa-btn-primary', href: '/wisaa/initiatives'}, 'العودة إلى المبادرات ولوحة الشواهد'),
            h('button', {
              type: 'button',
              class: 'wisaa-btn wisaa-btn-secondary',
              onclick: () => {
                try { localStorage.removeItem(RUN_STORE_PREFIX + initId); } catch {}
                run = null;
                lastFeedback = null;
                resumedBannerMsg = '';
                renderStage();
              },
            }, 'إعادة التجربة بمسار جديد'))));
      return;
    }

    // 4. Active Interactive Branching Node (in-place SVG & meter patching to preserve smooth transitions!)
    const node = initiative.nodes?.[run.currentNodeId || initiative.startNodeId];
    if (!node) return;
    const inspected = new Set(run.inspectedCards || []);

    const buildDecisionChildren = () => [
      h('span', {class: 'wi-step-tag'}, node.stepLabelAr || 'مرحلة تفاعلية'),
      h('h2', {style: 'margin:0'}, node.titleAr),
      h('p', {style: 'margin:0;line-height:1.7'}, node.narrationAr),
      lastFeedback ? h('div', {
        class: `wi-feedback-box${lastFeedback.tone === 'risk' ? ' wi-feedback-box--risk' : lastFeedback.tone === 'partial' ? ' wi-feedback-box--partial' : ''}`,
        id: 'wi-last-feedback',
        role: 'status',
      },
        h('strong', {}, lastFeedback.tone === 'optimal' ? 'تغذية راجعة تفسيرية — قرار دقيق' : 'تغذية راجعة تفسيرية — لاحظ الأثر'),
        h('p', {style: 'margin:0'}, lastFeedback.explanationAr),
        lastFeedback.misconceptionAddressedAr ? h('small', {}, 'المفهوم المعالَج: ' + lastFeedback.misconceptionAddressedAr) : null,
      ) : null,
      Array.isArray(node.evidenceCards) && node.evidenceCards.length
        ? h('div', {class: 'wi-ev-cards', 'aria-label': 'بطاقات الأدلة النصية'},
            h('strong', {style: 'font-size:.9rem'}, 'افحص البطاقات التالية قبل اتخاذ قرارك:'),
            ...node.evidenceCards.map(card => {
              const open = inspected.has(card.id);
              return h('div', {class: `wi-ev-card${open ? ' is-inspected' : ''}`, 'data-ev-card': card.id},
                h('button', {
                  type: 'button',
                  class: 'wi-ev-card-btn',
                  'aria-expanded': String(open),
                  onclick: () => handleInspectCard(card.id),
                },
                  h('span', {}, `${card.tagAr} — ${card.titleAr}`),
                  h('span', {class: 'wi-mini-tag'}, open ? 'تم الفحص ✓' : 'افتح للفحص')),
                open ? h('div', {class: 'wi-ev-card-body'},
                  h('p', {style: 'margin:0'}, card.excerptAr),
                  card.highlightAr ? h('div', {class: 'wi-ev-highlight'}, 'الدليل المفتاحي: ' + card.highlightAr) : null) : null);
            }))
        : null,
      h('div', {class: 'wi-choices-list', id: 'wi-choices-list'},
        ...(node.choices || []).map((ch, idx) => h('button', {
          type: 'button',
          class: 'wi-choice-btn',
          'data-choice-id': ch.id,
          onclick: () => handleChoice(node.id, ch.id),
        },
          h('span', {class: 'wi-choice-num'}, AR(idx + 1)),
          h('span', {}, ch.labelAr)))),
    ];

    const stageMount = $('wi-stage-mount');
    const existingGrid = stageMount?.querySelector('.wi-active-grid[data-scene-phase="node"]');
    const existingVisual = existingGrid ? $('wi-visual-panel') : null;
    const existingDecision = existingGrid ? $('wi-decision-panel') : null;

    if (existingGrid && existingVisual && existingDecision && patchVisualStageInPlace(existingVisual, run.state)) {
      patchMetersInPlace(existingVisual, run.state);
      existingGrid.dataset.nodeId = node.id;
      existingDecision.dataset.nodeId = node.id;
      existingDecision.replaceChildren(...buildDecisionChildren().filter(Boolean));
      const codeEl = $('wi-active-resume-code');
      if (codeEl && run.resumeCode) codeEl.textContent = run.resumeCode;
      return;
    }

    const visualCol = h('div', {class: 'wi-visual-panel', id: 'wi-visual-panel'},
      h('div', {class: 'wi-scene-svg-box'}, renderVisualStage(run.state)),
      renderMeters(run.state));

    const decisionCol = h('div', {class: 'wi-decision-panel', id: 'wi-decision-panel', 'data-node-id': node.id},
      ...buildDecisionChildren());

    show('wi-stage-mount',
      resumedBannerMsg ? alertBox(resumedBannerMsg, 'ok') : null,
      renderResumeBar(),
      h('div', {class: 'wi-active-grid', 'data-scene-phase': 'node', 'data-node-id': node.id},
        initiative.theme === 'water' ? [visualCol, decisionCol] : [decisionCol, visualCol]));
  }

  // Bind top-bar audio & accessibility controls
  $('wi-audio-play-btn')?.addEventListener('click', () => {
    playCurrentNarration();
  });

  $('wi-mute-btn')?.addEventListener('click', () => {
    prefs.muted = !prefs.muted;
    writeLs(PREFS_KEY, prefs);
    if (activeAudio.el) activeAudio.el.muted = prefs.muted;
    if (prefs.muted && activeAudio.kind === 'tts') stopNarration();
    syncAudioBarUi();
    sendCheckpoint({prefs: {muted: prefs.muted}});
  });

  $('wi-captions-btn')?.addEventListener('click', () => {
    prefs.captionsOn = !prefs.captionsOn;
    writeLs(PREFS_KEY, prefs);
    syncAudioBarUi();
    sendCheckpoint({prefs: {captionsOn: prefs.captionsOn}});
  });

  $('wi-speed-btn')?.addEventListener('click', () => {
    prefs.slow = !prefs.slow;
    writeLs(PREFS_KEY, prefs);
    if (activeAudio.el) activeAudio.el.playbackRate = prefs.slow ? 0.85 : 1.0;
    syncAudioBarUi();
  });

  // Bootstrap: load initiative JSON + attempt reliable auto-resume (URL resumeCode OR localStorage checkpoint)
  async function bootPlayer() {
    const q = initialAssignCode ? `?assign=${encodeURIComponent(initialAssignCode)}` : '';
    const r = await api(`/api/wisaa/initiatives/${encodeURIComponent(initId)}${q}`);
    if (!r.ok || !r.data?.initiative) {
      show('wi-stage-mount', failBox(r));
      return;
    }
    initiative = r.data.initiative;

    // 1. Cross-profile resume via ?resume=RES-XXXX-XXXX
    const savedPtr = readLs(RUN_STORE_PREFIX + initId, null);
    const codeToTry = initialResumeCode || (savedPtr && savedPtr.phase !== 'completed' ? savedPtr.resumeCode : '');
    if (codeToTry) {
      const rr = await api(`/api/wisaa/initiatives/${encodeURIComponent(initId)}/resume?code=${encodeURIComponent(codeToTry)}`);
      if (rr.ok && rr.data?.run) {
        run = rr.data.run;
        if (run.prefs) {
          if (typeof run.prefs.captionsOn === 'boolean') prefs.captionsOn = run.prefs.captionsOn;
        }
        const lastDec = Array.isArray(run.decisions) && run.decisions.length ? run.decisions[run.decisions.length - 1] : null;
        if (lastDec) {
          lastFeedback = {
            tone: lastDec.tone,
            explanationAr: lastDec.explanationAr,
            misconceptionAddressedAr: lastDec.misconceptionAddressedAr,
          };
        }
        resumedBannerMsg = initialResumeCode
          ? `تم استئناف تقدمك المحفوظ من الخادم عبر رمز الاستكمال (${run.resumeCode}) من النقطة نفسها.`
          : `تم استئناف جلستك المحفوظة تلقائيًا (${run.resumeCode}).`;
        persistLocalRunPointer();
      }
    }

    renderStage();
  }

  bootPlayer();
})();
