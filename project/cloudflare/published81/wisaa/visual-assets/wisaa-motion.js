// Wisa'a Agency Interactive Engine & Universal Workspace Controllers.
// Served via Workers ASSETS (/assets/wisaa-visuals/wisaa-motion.js) — 0 B in worker.js.
// 100% CSP 'self' · DOM-only createElement/textContent · ZERO bare native dialogs · Reduced-motion safe.
(function () {
  'use strict';

  const toAr = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  const AR_LETTERS = ['أ', 'ب', 'ج', 'د'];

  function mk(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function makeFrac(num, den) {
    const f = mk('span', 'w-frac');
    f.append(mk('span', 'w-num', num), mk('span', 'w-den', den));
    return f;
  }

  // ==========================================================================
  // 1. Landing Play-First 4-Mode Playground & Editorial Demos (/wisaa)
  // ==========================================================================
  function initLandingPlayground() {
    let onNafesExplored = null;
    const root = document.querySelector('[data-wisaa-playground]');
    if (root) {
      const tabBar = root.querySelector('.ws-play-tabs');
      const indicator = root.querySelector('.ws-play-indicator');
      const tabs = Array.from(root.querySelectorAll('[data-play-tab]'));
      const panels = Array.from(root.querySelectorAll('[data-play-panel]'));

      function syncIndicator(activeBtn, instant) {
        if (!indicator || !tabBar || !activeBtn) return;
        const barRect = tabBar.getBoundingClientRect();
        const btnRect = activeBtn.getBoundingClientRect();
        if (!barRect.width || !btnRect.width) return;
        if (instant) indicator.style.transition = 'none';
        indicator.style.inlineSize = Math.round(btnRect.width) + 'px';
        indicator.style.transform = 'translateX(' + Math.round(btnRect.left - barRect.left - (tabBar.clientLeft || 0)) + 'px)';
        if (instant) {
          requestAnimationFrame(() => { indicator.style.transition = ''; });
        }
      }

      function activateTab(id, moveFocus) {
        let activeBtn = null;
        tabs.forEach(t => {
          const on = t.dataset.playTab === id;
          t.classList.toggle('is-active', on);
          t.setAttribute('aria-selected', on ? 'true' : 'false');
          t.tabIndex = on ? 0 : -1;
          if (on) activeBtn = t;
        });
        panels.forEach(p => {
          const on = p.dataset.playPanel === id;
          p.hidden = !on;
          p.classList.toggle('is-active', on);
        });
        if (activeBtn) {
          syncIndicator(activeBtn);
          if (moveFocus) activeBtn.focus();
        }
      }

      tabs.forEach((btn, idx) => {
        btn.addEventListener('click', () => activateTab(btn.dataset.playTab, false));
        btn.addEventListener('keydown', ev => {
          let next = -1;
          if (ev.key === 'ArrowLeft') next = (idx + 1) % tabs.length;
          else if (ev.key === 'ArrowRight') next = (idx - 1 + tabs.length) % tabs.length;
          else if (ev.key === 'Home') next = 0;
          else if (ev.key === 'End') next = tabs.length - 1;
          if (next >= 0) {
            ev.preventDefault();
            activateTab(tabs[next].dataset.playTab, true);
          }
        });
      });

      const initialTab = tabs.find(t => t.classList.contains('is-active')) || tabs[0];
      if (initialTab) {
        syncIndicator(initialTab, true);
        requestAnimationFrame(() => syncIndicator(tabs.find(t => t.classList.contains('is-active')) || initialTab, true));
        if (document.fonts && typeof document.fonts.ready?.then === 'function') {
          document.fonts.ready.then(() => {
            const cur = tabs.find(t => t.classList.contains('is-active'));
            if (cur) syncIndicator(cur, true);
          });
        }
      }
      window.addEventListener('resize', () => {
        const cur = tabs.find(t => t.classList.contains('is-active'));
        if (cur) syncIndicator(cur, true);
      }, {passive: true});
      if ('ResizeObserver' in window && tabBar) {
        const ro = new ResizeObserver(() => {
          const cur = tabs.find(t => t.classList.contains('is-active'));
          if (cur) syncIndicator(cur, true);
        });
        ro.observe(tabBar);
      }

      // --- Tab 1: Live Saudi A4 Paper Sheet (School Input + 4-Form Shuffle + Playable Math Qs) ---
      const DEFAULT_SCHOOL = 'ابتدائية الأفق النموذجية';
      const schoolInput = document.getElementById('ws-school-input');
      const schoolMirrors = Array.from(document.querySelectorAll('[data-school-live]'));

      schoolInput?.addEventListener('input', () => {
        const val = schoolInput.value.trim() || DEFAULT_SCHOOL;
        schoolMirrors.forEach(node => { node.textContent = val; });
      });

      const PAPER_QS = [
        {
          id: 0,
          correctOrig: 0,
          okMsg: 'إتقان فوري ✓ — بتوحيد المقامات: ٢/٤ + ٣/٤ = ٥/٤ في أبسط صورة.',
          errMsg: 'جرّب توحيد المقام إلى ٤ أولًا: ١/٢ = ٢/٤، ثم ٢/٤ + ٣/٤ = ٥/٤.',
          buildStem(el) {
            el.append(document.createTextNode('أوجد ناتج '));
            const bdi = mk('bdi', 'w-math w-fexpr');
            bdi.dir = 'ltr';
            bdi.append(makeFrac('١', '٢'), mk('span', 'w-op', ' + '), makeFrac('٣', '٤'));
            el.append(bdi, document.createTextNode(' في أبسط صورة:'));
          },
          opts: [['٥', '٤'], ['٤', '٦'], ['٣', '٨'], '١'],
        },
        {
          id: 1,
          correctOrig: 1,
          okMsg: 'إتقان فوري ✓ — بطرح ٣ من الطرفين: ٢س = ٨، وبالقسمة على ٢ نجد س = ٤.',
          errMsg: 'اطرح ٣ من الطرفين (٢س = ٨) ثم اقسم على ٢ لتصبح قيمة س = ٤.',
          buildStem(el) {
            el.append(document.createTextNode('ما قيمة س التي تحقق المعادلة '));
            const m = mk('span', 'w-math', '٢س + ٣ = ١١');
            m.dir = 'rtl';
            el.append(m, document.createTextNode(' ؟'));
          },
          opts: ['٣', '٤', '٥', '٧'],
        },
      ];

      const PAPER_FORMS = [
        {name: 'النموذج أ', qOrder: [0, 1], optOrders: [[0, 1, 2, 3], [0, 1, 2, 3]]},
        {name: 'النموذج ب', qOrder: [1, 0], optOrders: [[2, 1, 0, 3], [1, 0, 3, 2]]},
        {name: 'النموذج ج', qOrder: [0, 1], optOrders: [[3, 2, 0, 1], [1, 3, 0, 2]]},
        {name: 'النموذج د', qOrder: [1, 0], optOrders: [[0, 3, 2, 1], [2, 3, 1, 0]]},
      ];

      const formBtns = Array.from(root.querySelectorAll('[data-paper-form]'));
      const formBadge = root.querySelector('[data-paper-form-badge]');
      const keyLine = root.querySelector('[data-paper-key-line]');
      const paperQsHost = root.querySelector('[data-paper-qs]');
      let shuffleTimer = 0;

      function renderPaperForm(fi) {
        const form = PAPER_FORMS[fi] || PAPER_FORMS[0];
        formBtns.forEach(b => {
          const on = Number(b.dataset.paperForm) === fi;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if (formBadge) formBadge.textContent = form.name;

        const keyParts = [];
        const frag = document.createDocumentFragment();
        form.qOrder.forEach((qIdx, pos) => {
          const q = PAPER_QS[qIdx];
          const perm = form.optOrders[pos] || [0, 1, 2, 3];
          const keyPos = perm.indexOf(q.correctOrig);
          keyParts.push('س' + toAr(pos + 1) + ' ' + (AR_LETTERS[keyPos] || 'أ'));

          const qBox = mk('div', 'ws-paper-q');
          qBox.dataset.paperQ = String(q.id);
          const head = mk('div', 'ws-paper-q-head');
          head.append(mk('span', 'ws-paper-q-num', 'س' + toAr(pos + 1)));
          const stem = mk('p', 'ws-paper-q-stem');
          q.buildStem(stem);
          head.append(stem);

          const optsWrap = mk('div', 'ws-paper-opts');
          perm.forEach((origIdx, oi) => {
            const btn = mk('button', 'ws-paper-opt');
            btn.type = 'button';
            btn.dataset.qIdx = String(q.id);
            btn.dataset.optOrig = String(origIdx);
            btn.append(mk('span', 'ws-opt-k', AR_LETTERS[oi]));
            const optVal = q.opts[origIdx];
            if (Array.isArray(optVal)) {
              const bdi = mk('bdi', 'w-math');
              bdi.dir = 'ltr';
              bdi.append(makeFrac(optVal[0], optVal[1]));
              btn.append(bdi);
            } else {
              btn.append(mk('span', '', optVal));
            }
            optsWrap.append(btn);
          });

          const fb = mk('div', 'ws-paper-fb');
          fb.dataset.qFb = String(q.id);
          fb.setAttribute('aria-live', 'polite');

          qBox.append(head, optsWrap, fb);
          frag.append(qBox);
        });

        if (keyLine) {
          keyLine.textContent = 'مفتاح المعلم (' + form.name + '): ' + keyParts.join(' · ') + ' — يتغيّر تلقائيًا مع كل نموذج';
        }
        if (paperQsHost) {
          paperQsHost.classList.add('is-shuffling');
          clearTimeout(shuffleTimer);
          shuffleTimer = window.setTimeout(() => {
            paperQsHost.replaceChildren(frag);
            paperQsHost.classList.remove('is-shuffling');
          }, 110);
        }
      }

      formBtns.forEach(btn => {
        btn.addEventListener('click', () => renderPaperForm(Number(btn.dataset.paperForm) || 0));
      });

      // Delegated click handler so both SSR-rendered initial buttons and shuffled buttons are live
      paperQsHost?.addEventListener('click', ev => {
        const optBtn = ev.target instanceof Element ? ev.target.closest('.ws-paper-opt') : null;
        if (!optBtn || !paperQsHost.contains(optBtn)) return;
        const qId = Number(optBtn.dataset.qIdx);
        const origIdx = Number(optBtn.dataset.optOrig);
        const q = PAPER_QS[qId];
        if (!q) return;
        const qBox = optBtn.closest('.ws-paper-q');
        if (!qBox) return;

        const isCorrect = origIdx === q.correctOrig;
        qBox.querySelectorAll('.ws-paper-opt').forEach(b => {
          b.classList.remove('is-correct', 'is-wrong', 'is-reveal');
          const bOrig = Number(b.dataset.optOrig);
          if (b === optBtn) {
            b.classList.add(isCorrect ? 'is-correct' : 'is-wrong');
          } else if (!isCorrect && bOrig === q.correctOrig) {
            b.classList.add('is-reveal');
          }
        });
        const fb = qBox.querySelector('.ws-paper-fb');
        if (fb) {
          fb.className = 'ws-paper-fb ' + (isCorrect ? 'is-ok' : 'is-err');
          fb.textContent = isCorrect ? q.okMsg : q.errMsg;
        }
      });

      // --- Tab 2: Interactive Clickable OMR Bubbles + Live Obsidian Smartboard ---
      const OMR_KEY = [0, 2, 1, 3, 0, 1, 2, 0];
      const omrState = {
        marks: [...OMR_KEY],
        ambigRow: 5,
        resolvedQ6: false,
      };
      const omrSheet = root.querySelector('[data-omr-sheet]');
      const omrScoreEl = root.querySelector('[data-omr-score]');
      const omrStatusEl = root.querySelector('[data-omr-status]');
      const omrResetBtn = root.querySelector('[data-omr-reset]');

      function paintOmr() {
        if (!omrSheet) return;
        let correctCount = 0;
        omrState.marks.forEach((mark, rowIdx) => {
          const isAmbig = rowIdx === omrState.ambigRow;
          const isMatch = isAmbig ? false : (rowIdx === 5 && omrState.resolvedQ6 ? true : mark === OMR_KEY[rowIdx]);
          if (isMatch) correctCount += 1;

          const rowEl = omrSheet.querySelector('[data-omr-row-el="' + rowIdx + '"]');
          if (!rowEl) return;
          rowEl.classList.toggle('is-ambig-row', isAmbig);
          rowEl.querySelectorAll('.ws-omr-bub').forEach(b => {
            const col = Number(b.dataset.omrCol);
            const active = col === mark;
            b.classList.toggle('is-ambig', active && isAmbig);
            b.classList.toggle('is-filled', active && !isAmbig);
            b.setAttribute('aria-pressed', active ? 'true' : 'false');
          });
          const st = rowEl.querySelector('[data-omr-state="' + rowIdx + '"]');
          if (st) {
            if (isAmbig) {
              st.className = 'ws-omr-state is-ambig';
              st.textContent = 'تظليل ضعيف — انقر للحسم';
            } else if (rowIdx === 5 && omrState.resolvedQ6) {
              st.className = 'ws-omr-state is-resolved';
              st.textContent = 'تم الحسم (' + AR_LETTERS[mark] + ') ✓';
            } else if (isMatch) {
              st.className = 'ws-omr-state is-ok';
              st.textContent = '✓';
            } else {
              st.className = 'ws-omr-state is-ambig';
              st.textContent = 'خلاف المفتاح';
            }
          }
        });
        const pct = Math.round((correctCount / OMR_KEY.length) * 100);
        if (omrScoreEl) omrScoreEl.textContent = toAr(correctCount) + '/' + toAr(OMR_KEY.length) + ' (' + toAr(pct) + '٪)';
        if (omrStatusEl) {
          if (omrState.ambigRow === 5) {
            omrStatusEl.textContent = 'س٦: تظليل ضعيف — انقر على أي دائرة للحسم';
            omrStatusEl.classList.remove('is-clear');
          } else {
            omrStatusEl.textContent = 'تم حسم س٦ بقرار المعلم ✓ — جاهز للاعتماد الفوري';
            omrStatusEl.classList.add('is-clear');
          }
        }
      }

      omrSheet?.addEventListener('click', ev => {
        const bub = ev.target instanceof Element ? ev.target.closest('.ws-omr-bub') : null;
        if (!bub || !omrSheet.contains(bub)) return;
        const r = Number(bub.dataset.omrRow);
        const c = Number(bub.dataset.omrCol);
        if (Number.isNaN(r) || Number.isNaN(c)) return;
        omrState.marks[r] = c;
        if (r === 5) {
          omrState.ambigRow = -1;
          omrState.resolvedQ6 = true;
        }
        paintOmr();
      });

      omrResetBtn?.addEventListener('click', () => {
        omrState.marks = [...OMR_KEY];
        omrState.ambigRow = 5;
        omrState.resolvedQ6 = false;
        paintOmr();
      });

      // Miniature Obsidian Live Smartboard Voter
      const sbCounts = [15, 5, 3, 1];
      const sbTotalEl = root.querySelector('[data-sb-total]');
      const sbRowsHost = root.querySelector('[data-sb-rows]');

      function paintSmartboard(votedIdx) {
        const sum = sbCounts.reduce((a, b) => a + b, 0) || 1;
        if (sbTotalEl) sbTotalEl.textContent = toAr(sum) + ' تصويتًا';
        sbCounts.forEach((cnt, idx) => {
          const pct = Math.round((cnt / sum) * 100);
          const bar = root.querySelector('[data-sb-bar="' + idx + '"]');
          const pctEl = root.querySelector('[data-sb-pct="' + idx + '"]');
          const cntEl = root.querySelector('[data-sb-cnt="' + idx + '"]');
          const rowBtn = root.querySelector('[data-sb-opt="' + idx + '"]');
          if (bar) bar.style.inlineSize = pct + '%';
          if (pctEl) pctEl.textContent = toAr(pct) + '٪';
          if (cntEl) cntEl.textContent = toAr(cnt);
          if (rowBtn) rowBtn.classList.toggle('is-voted', idx === votedIdx);
        });
      }

      sbRowsHost?.addEventListener('click', ev => {
        const btn = ev.target instanceof Element ? ev.target.closest('[data-sb-opt]') : null;
        if (!btn) return;
        const idx = Number(btn.dataset.sbOpt);
        if (idx >= 0 && idx < sbCounts.length) {
          sbCounts[idx] += 1;
          paintSmartboard(idx);
        }
      });

      // --- Tab 3: Live 4-Theme Certificate Studio ---
      const DEFAULT_STUDENT = 'سارة العتيبي';
      const CERT_LABELS = {
        royal: 'تصميم: ياقوتي ملكي',
        heritage: 'تصميم: تراثي سعودي',
        academic: 'تصميم: كحلي أكاديمي',
        mono: 'تصميم: أحادي للطباعة',
      };
      const certInput = document.getElementById('ws-cert-name-input');
      const certRecipient = root.querySelector('[data-cert-recipient]');
      const certFrame = root.querySelector('[data-cert-frame]');
      const certThemeLbl = root.querySelector('[data-cert-theme-label]');
      const certThemeBtns = Array.from(root.querySelectorAll('[data-cert-theme]'));

      certInput?.addEventListener('input', () => {
        if (certRecipient) certRecipient.textContent = certInput.value.trim() || DEFAULT_STUDENT;
      });

      certThemeBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const variant = btn.dataset.certTheme || 'royal';
          certThemeBtns.forEach(b => {
            const on = b.dataset.certTheme === variant;
            b.classList.toggle('is-on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          if (certFrame) certFrame.dataset.themeVariant = variant;
          if (certThemeLbl) certThemeLbl.textContent = CERT_LABELS[variant] || CERT_LABELS.royal;
        });
      });

      // --- Tab 4: Interactive Blueprint Matrix (+/- Lesson Steppers + Animated Bloom Bars) ---
      const bpState = {
        lessons: [7, 8, 5],
        totalQs: 20,
      };
      // Each unit has slightly distinct cognitive emphasis so Bloom bars shift smoothly as lessons change
      const UNIT_BLOOM_PROFILES = [
        [0.28, 0.32, 0.28, 0.12],
        [0.24, 0.30, 0.30, 0.16],
        [0.20, 0.26, 0.34, 0.20],
      ];
      const bpSummary = root.querySelector('[data-bp-summary]');
      const bpTotalBtns = Array.from(root.querySelectorAll('[data-bp-total]'));
      const bpRowsWrap = root.querySelector('[data-bp-rows]');

      function allocateExact(weights, total) {
        const raw = weights.map(w => w * total);
        const floors = raw.map(v => Math.floor(v));
        let rem = total - floors.reduce((a, b) => a + b, 0);
        const order = raw
          .map((v, i) => ({i, frac: v - floors[i]}))
          .sort((a, b) => b.frac - a.frac);
        for (let k = 0; k < rem && k < order.length; k++) {
          floors[order[k].i] += 1;
        }
        return floors;
      }

      function paintBlueprint() {
        const sumLessons = bpState.lessons.reduce((a, b) => a + b, 0) || 1;
        const ratios = bpState.lessons.map(l => l / sumLessons);
        const pcts = allocateExact(ratios, 100);
        const qs = allocateExact(ratios, bpState.totalQs);

        bpState.lessons.forEach((l, idx) => {
          const lOut = root.querySelector('[data-bp-lessons="' + idx + '"]');
          const wOut = root.querySelector('[data-bp-weight="' + idx + '"]');
          const qOut = root.querySelector('[data-bp-qs="' + idx + '"]');
          if (lOut) lOut.textContent = toAr(l);
          if (wOut) wOut.textContent = toAr(pcts[idx]) + '٪';
          if (qOut) qOut.textContent = toAr(qs[idx]);
        });

        const bloomWeights = [0, 0, 0, 0];
        ratios.forEach((r, uIdx) => {
          const prof = UNIT_BLOOM_PROFILES[uIdx];
          for (let b = 0; b < 4; b++) bloomWeights[b] += r * prof[b];
        });
        const bloomPcts = allocateExact(bloomWeights, 100);
        const bloomQs = allocateExact(bloomWeights, bpState.totalQs);

        for (let b = 0; b < 4; b++) {
          const bar = root.querySelector('[data-bp-bloom-bar="' + b + '"]');
          const lbl = root.querySelector('[data-bp-bloom-pct="' + b + '"]');
          if (bar) bar.style.inlineSize = bloomPcts[b] + '%';
          if (lbl) lbl.textContent = toAr(bloomPcts[b]) + '٪ · ' + toAr(bloomQs[b]);
        }

        if (bpSummary) {
          bpSummary.textContent = toAr(sumLessons) + ' حصة · ' + toAr(bpState.totalQs) + ' سؤالًا · تُعاد موازنة الأوزان تلقائيًا مع كل تعديل';
        }
      }

      bpRowsWrap?.addEventListener('click', ev => {
        const btn = ev.target instanceof Element ? ev.target.closest('.ws-bp-step') : null;
        if (!btn) return;
        const uIdx = Number(btn.dataset.bpUnit);
        const dir = Number(btn.dataset.bpDir);
        if (Number.isNaN(uIdx) || Number.isNaN(dir)) return;
        bpState.lessons[uIdx] = Math.max(1, Math.min(20, (bpState.lessons[uIdx] || 5) + dir));
        paintBlueprint();
      });

      bpTotalBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const t = Number(btn.dataset.bpTotal) || 20;
          bpState.totalQs = t;
          bpTotalBtns.forEach(b => {
            const on = Number(b.dataset.bpTotal) === t;
            b.classList.toggle('is-on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          paintBlueprint();
        });
      });

      // This is a visibly labelled, fixed demo cohort. Moving a criterion does
      // not change anyone's score or manufacture longitudinal learning growth.
      function summarizeAnalyticsDemo(values, threshold) {
        const rows = Array.isArray(values) ? values : [];
        const scores = rows.filter(v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100);
        const absent = rows.filter(v => v === null).length;
        const th = Math.max(70, Math.min(95, Number(threshold) || 85));
        const present = scores.length;
        const mastered = scores.filter(v => v >= th).length;
        const practice = scores.filter(v => v < th && v >= 60).length;
        const support = scores.filter(v => v < 60).length;
        return {threshold: th, present, absent, invalid: rows.length - present - absent,
          mastered, practice, support,
          average: present ? Math.round(scores.reduce((sum, v) => sum + v, 0) / present) : null,
          masteryPct: present ? Math.round(mastered / present * 100) : null};
      }
      function analyticsDistributionPath(values) {
        const scores = (Array.isArray(values) ? values : []).filter(v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100).sort((a, b) => a - b);
        return scores.map((value, i) => (i ? 'L' : 'M') + (scores.length === 1 ? 210 : 16 + 388 * i / (scores.length - 1)).toFixed(2) + ' ' + (124 - value * 1.04).toFixed(2)).join(' ');
      }
      const anSlider = document.getElementById('ws-an-threshold');
      const anPanel = root.querySelector('[data-an-scores]');
      let anScores = [];
      try { const rows = JSON.parse(anPanel?.getAttribute('data-an-scores') || '[]'); if (Array.isArray(rows)) anScores = rows; } catch {}
      const anThreshLbl = root.querySelector('[data-an-thresh-lbl]');
      const anPctEl = root.querySelector('[data-an-pct]');
      const anAverageEl = root.querySelector('[data-an-average]');
      const anDenominatorEl = root.querySelector('[data-an-denominator]');
      const anAbsentEl = root.querySelector('[data-an-absent]');
      const anLine = root.querySelector('[data-an-thresh-line]');
      const anPath = root.querySelector('[data-an-path]');
      const anArea = root.querySelector('[data-an-area]');
      const anDot = root.querySelector('[data-an-dot]');
      const anG1 = root.querySelector('[data-an-g1]');
      const anG2 = root.querySelector('[data-an-g2]');
      const anG3 = root.querySelector('[data-an-g3]');
      const anB1 = root.querySelector('[data-an-b1]');
      const anB2 = root.querySelector('[data-an-b2]');
      const anB3 = root.querySelector('[data-an-b3]');

      function paintAnalyticsSim(threshold) {
        const result = summarizeAnalyticsDemo(anScores, threshold);
        const lineY = 124 - result.threshold * 1.04;
        const dPath = analyticsDistributionPath(anScores);
        if (anThreshLbl) anThreshLbl.textContent = toAr(result.threshold) + '٪';
        if (anPctEl) anPctEl.textContent = result.masteryPct === null ? '—' : toAr(result.masteryPct) + '٪';
        if (anAverageEl) anAverageEl.textContent = result.average === null ? '—' : toAr(result.average) + '٪';
        if (anDenominatorEl) anDenominatorEl.textContent = toAr(result.mastered) + ' من ' + toAr(result.present);
        if (anAbsentEl) anAbsentEl.textContent = toAr(result.absent);
        if (anLine) { anLine.setAttribute('y1', String(lineY)); anLine.setAttribute('y2', String(lineY)); }
        if (anPath) anPath.setAttribute('d', dPath);
        if (anArea) anArea.setAttribute('d', dPath ? dPath + ' L 404 124 L 16 124 Z' : '');
        if (anDot) { anDot.setAttribute('visibility', dPath ? 'visible' : 'hidden'); if (dPath) anDot.setAttribute('cy', dPath.split(' ').at(-1)); }
        if (anG1) anG1.textContent = toAr(result.mastered) + ' طالبًا';
        if (anG2) anG2.textContent = toAr(result.practice) + ' طالبًا';
        if (anG3) anG3.textContent = toAr(result.support) + ' طالبًا';
        [anB1, anB2, anB3].forEach((el, i) => { if (el) el.style.inlineSize = (result.present ? Math.round([result.mastered, result.practice, result.support][i] / result.present * 100) : 0) + '%'; });
      }

      if (anSlider) {
        anSlider.addEventListener('input', () => {
          paintAnalyticsSim(anSlider.value);
          markExplored('analytics');
        });
        paintAnalyticsSim(anSlider.value);
      }

      // --- 5-Card Interactive 3D Fan Arch + Magnetic Spotlight + Exploration Meter ---
      const fanStage = document.querySelector('[data-hero-fan]');
      const fanCards = fanStage ? Array.from(fanStage.querySelectorAll('[data-fan-card]')) : [];
      const emCountEl = document.querySelector('[data-em-count]');
      const emMsgEl = document.querySelector('[data-em-msg]');
      const emDots = Array.from(document.querySelectorAll('[data-em-dot]'));
      const explored = new Set(['paper']);
      try {
        const saved = JSON.parse(sessionStorage.getItem('wisaa_explored_v5') || '[]');
        if (Array.isArray(saved)) saved.forEach(k => { if (typeof k === 'string') explored.add(k); });
      } catch {}

      function paintExploreMeter() {
        const n = Math.min(5, explored.size);
        if (emCountEl) emCountEl.textContent = toAr(n) + ' من ٥';
        emDots.forEach(d => {
          d.classList.toggle('is-done', explored.has(d.dataset.emDot));
        });
        if (emMsgEl) {
          const rem = 5 - n;
          if (n >= 5) emMsgEl.textContent = 'اكتملت جولتك الخماسية ✓ — جرّب بناء اختبارك الأول الآن!';
          else if (n >= 2) {
            emMsgEl.textContent = rem === 1
              ? 'ممتاز! بقيت بطاقة واحدة لإتمام استكشاف وِساع'
              : rem === 2
                ? 'ممتاز! بقيت بطاقتان لإتمام استكشاف وِساع'
                : 'ممتاز! بقيت ' + toAr(rem) + ' بطاقات لإتمام استكشاف وِساع';
          } else emMsgEl.textContent = 'انقر أي بطاقة فوق لتجربتها حيّة فورًا';
        }
      }

      function markExplored(key) {
        if (!key) return;
        explored.add(key);
        try { sessionStorage.setItem('wisaa_explored_v5', JSON.stringify(Array.from(explored))); } catch {}
        paintExploreMeter();
      }

      tabs.forEach(btn => {
        btn.addEventListener('click', () => {
          const tabKey = btn.dataset.playTab;
          if (tabKey === 'paper' || tabKey === 'omr' || tabKey === 'analytics' || tabKey === 'certs') {
            markExplored(tabKey);
            fanCards.forEach(c => c.classList.toggle('is-selected', c.dataset.fanCard === tabKey));
          }
        });
      });

      const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      fanCards.forEach(card => {
        if (!reduceMotion) {
          card.addEventListener('pointermove', ev => {
            const rect = card.getBoundingClientRect();
            const px = ((ev.clientX - rect.left) / (rect.width || 1)) * 100;
            const py = ((ev.clientY - rect.top) / (rect.height || 1)) * 100;
            card.style.setProperty('--spot-x', Math.round(px) + '%');
            card.style.setProperty('--spot-y', Math.round(py) + '%');
          });
        }
        card.addEventListener('click', () => {
          const target = card.dataset.fanCard;
          fanCards.forEach(c => c.classList.toggle('is-selected', c === card));
          markExplored(target);
          if (target === 'nafes') {
            const nafesBand = document.getElementById('explore');
            if (nafesBand) nafesBand.scrollIntoView({behavior: reduceMotion ? 'auto' : 'smooth', block: 'start'});
            return;
          }
          if (target) {
            activateTab(target, false);
            root.scrollIntoView({behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest'});
          }
        });
      });

      onNafesExplored = () => markExplored('nafes');
      document.querySelector('[data-nafes-try]')?.addEventListener('click', () => markExplored('nafes'));
      paintExploreMeter();
    }

    // --- Band 2: Full-Bleed Obsidian Showcase Step Switcher ---
    const obsRoot = document.querySelector('[data-obs-showcase]');
    if (obsRoot) {
      const obsSteps = Array.from(obsRoot.querySelectorAll('[data-obs-step]'));
      const obsScenes = Array.from(obsRoot.querySelectorAll('[data-obs-scene]'));
      function activateObs(idx, focusStep) {
        obsSteps.forEach((st, i) => {
          const on = i === idx;
          st.classList.toggle('is-active', on);
          st.setAttribute('aria-selected', on ? 'true' : 'false');
          if (on && focusStep) st.focus();
        });
        obsScenes.forEach((sc, i) => {
          const on = i === idx;
          sc.hidden = !on;
          sc.classList.toggle('is-active', on);
        });
      }
      obsSteps.forEach((st, idx) => {
        st.addEventListener('click', () => activateObs(idx, false));
        st.addEventListener('keydown', ev => {
          if (ev.key === 'ArrowDown' || ev.key === 'ArrowLeft') {
            ev.preventDefault();
            activateObs((idx + 1) % obsSteps.length, true);
          } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowRight') {
            ev.preventDefault();
            activateObs((idx - 1 + obsSteps.length) % obsSteps.length, true);
          }
        });
      });
    }

    // --- Band 4: Landing WordLab Clickable Phonics Sound Tile ---
    const wlBtns = Array.from(document.querySelectorAll('[data-wl-speak]'));
    wlBtns.forEach(btn => {
      let stopTimer = 0;
      btn.addEventListener('click', () => {
        const word = btn.dataset.wlSpeak || 'horizon';
        btn.classList.add('is-speaking');
        clearTimeout(stopTimer);
        const clear = () => {
          clearTimeout(stopTimer);
          btn.classList.remove('is-speaking');
        };
        stopTimer = window.setTimeout(clear, 1150);
        try {
          if ('speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function') {
            window.speechSynthesis.cancel();
            const utt = new window.SpeechSynthesisUtterance(word);
            utt.lang = 'en-US';
            utt.rate = 0.88;
            utt.onend = clear;
            utt.onerror = clear;
            window.speechSynthesis.speak(utt);
          }
        } catch {
          // graceful equalizer fallback
        }
      });
    });

    // --- Band 4: Landing Playable 1-Question Nafes Micro-Challenge ---
    const nafesBox = document.querySelector('[data-nafes-try]');
    if (nafesBox) {
      const opts = Array.from(nafesBox.querySelectorAll('[data-nafes-opt]'));
      const fb = nafesBox.querySelector('[data-nafes-fb]');
      const CORRECT_IDX = 1; // 30 liters
      opts.forEach(btn => {
        btn.addEventListener('click', () => {
          onNafesExplored?.();
          const picked = Number(btn.dataset.nafesOpt);
          const ok = picked === CORRECT_IDX;
          opts.forEach(o => {
            const oi = Number(o.dataset.nafesOpt);
            o.classList.remove('is-correct', 'is-wrong');
            if (o === btn) o.classList.add(ok ? 'is-correct' : 'is-wrong');
            else if (!ok && oi === CORRECT_IDX) o.classList.add('is-correct');
          });
          if (fb) {
            fb.className = 'ws-nafes-fb ' + (ok ? 'is-ok' : 'is-err');
            fb.textContent = ok
              ? '+١٠ نقطة إتقان ✓ — ربع ٦٠ هو ١٥ لترًا، ومع إضافة ١٥ يصبح المجموع ٣٠ لترًا، والمتبقي ٣٠ لترًا.'
              : 'إجابة قريبة! ربع ٦٠ = ١٥ لترًا، ومع إضافة ١٥ لترًا يصبح فيه ٣٠ لترًا، فيلزم ٣٠ لترًا ليمتلئ.';
          }
        });
      });
    }

    // --- Band 4: Initiatives Mini Water-Tank Interactive Preview ---
    const initDemo = document.querySelector('[data-init-demo]');
    if (initDemo) {
      const picks = Array.from(initDemo.querySelectorAll('[data-init-pick]'));
      const water = initDemo.querySelector('[data-tank-water]');
      const caption = initDemo.querySelector('[data-tank-caption]');
      picks.forEach(btn => {
        btn.addEventListener('click', () => {
          const mode = btn.dataset.initPick === 'wait' ? 'wait' : 'save';
          picks.forEach(b => {
            const on = b.dataset.initPick === mode;
            b.classList.toggle('is-on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          if (water) {
            if (mode === 'save') {
              water.setAttribute('y', '34');
              water.setAttribute('height', '71');
              water.setAttribute('fill', '#1D4ED8');
            } else {
              water.setAttribute('y', '69');
              water.setAttribute('height', '36');
              water.setAttribute('fill', '#D97706');
            }
          }
          if (caption) {
            caption.classList.toggle('is-low', mode === 'wait');
            caption.textContent = mode === 'save'
              ? 'وفّرت ٤٢ لترًا يوميًا · الخزّان عند ٧٩٪'
              : 'تسرب مستمر — فقدت ٢٨ لترًا · الخزّان عند ٤٠٪';
          }
        });
      });
    }
  }

  // ==========================================================================
  // 2. Universal Always-Mounted Auto-Activating Tabs (Wave 2 Workspaces)
  // ==========================================================================
  function initAutoTabs() {
    const containers = Array.from(document.querySelectorAll('[data-ws-tabs]'));

    function activateIn(container, tabId, focusBtn, userAction = false) {
      if (!container || !tabId) return false;
      const btns = Array.from(container.querySelectorAll('.ws-tab-btn[data-tab-target]')).filter(
        b => b.closest('[data-ws-tabs]') === container
      );
      const panels = Array.from(container.querySelectorAll('.ws-tab-panel[data-tab-id]')).filter(
        p => p.closest('[data-ws-tabs]') === container
      );
      const targetPanel = panels.find(p => p.dataset.tabId === tabId);
      if (!targetPanel) return false;

      let activeBtn = null;
      btns.forEach(b => {
        const on = b.dataset.tabTarget === tabId;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
        if (on) activeBtn = b;
      });
      panels.forEach(p => {
        const on = p.dataset.tabId === tabId;
        p.classList.toggle('is-active', on);
        if (on) {
          p.removeAttribute('hidden');
          p.setAttribute('aria-hidden', 'false');
        } else {
          p.setAttribute('aria-hidden', 'true');
        }
      });

      const ind = container.querySelector('.ws-tabs-indicator');
      const bar = activeBtn?.parentElement;
      if (ind && bar && activeBtn) {
        const br = bar.getBoundingClientRect();
        const tr = activeBtn.getBoundingClientRect();
        if (br.width && tr.width) {
          ind.style.inlineSize = Math.round(tr.width) + 'px';
          ind.style.transform = 'translateX(' + Math.round(tr.left - br.left) + 'px)';
        }
      }

      if (focusBtn && activeBtn) activeBtn.focus();
      if (userAction && activeBtn && bar && bar.scrollWidth > bar.clientWidth + 4 && typeof activeBtn.scrollIntoView === 'function') {
        activeBtn.scrollIntoView({inline: 'nearest', block: 'nearest'});
      }
      container.dispatchEvent(new CustomEvent('wisaa:tab-change', {
        bubbles: true,
        detail: {tabId, container},
      }));
      return true;
    }

    function activatePanelOfNode(node) {
      if (!(node instanceof Element)) return false;
      const panel = node.closest('.ws-tab-panel[data-tab-id]');
      if (!panel || panel.classList.contains('is-active')) return false;
      const container = panel.closest('[data-ws-tabs]');
      if (!container) return false;
      return activateIn(container, panel.dataset.tabId, false, false);
    }

    containers.forEach(container => {
      const btns = Array.from(container.querySelectorAll('.ws-tab-btn[data-tab-target]')).filter(
        b => b.closest('[data-ws-tabs]') === container
      );
      const panels = Array.from(container.querySelectorAll('.ws-tab-panel[data-tab-id]')).filter(
        p => p.closest('[data-ws-tabs]') === container
      );
      if (!btns.length || !panels.length) return;

      btns.forEach((btn, idx) => {
        btn.addEventListener('click', () => activateIn(container, btn.dataset.tabTarget, false, true));
        btn.addEventListener('keydown', ev => {
          let next = -1;
          if (ev.key === 'ArrowLeft') next = (idx + 1) % btns.length;
          else if (ev.key === 'ArrowRight') next = (idx - 1 + btns.length) % btns.length;
          else if (ev.key === 'Home') next = 0;
          else if (ev.key === 'End') next = btns.length - 1;
          if (next >= 0) {
            ev.preventDefault();
            activateIn(container, btns[next].dataset.tabTarget, true, true);
          }
        });
      });

      // Capture-phase safeguard directly on every panel for E2E & cross-tab controls
      panels.forEach(panel => {
        const wake = () => {
          if (!panel.classList.contains('is-active')) {
            activateIn(container, panel.dataset.tabId, false);
          }
        };
        panel.addEventListener('focusin', wake, true);
        panel.addEventListener('input', wake, true);
        panel.addEventListener('change', wake, true);
        panel.addEventListener('click', wake, true);
      });

      // Respect ?tab= or #tab- deep link if matching
      const qTab = new URLSearchParams(location.search).get('tab') || '';
      const hTab = (location.hash || '').replace(/^#(?:tab-)?/, '');
      const initial = panels.find(p => p.dataset.tabId === qTab || p.dataset.tabId === hTab)?.dataset.tabId
        || panels.find(p => p.classList.contains('is-active'))?.dataset.tabId
        || btns[0].dataset.tabTarget;
      if (initial) activateIn(container, initial, false);
    });

    // Global capture-phase safety net for dynamically added panels or programmatic events
    if (containers.length) {
      ['focusin', 'input', 'change', 'click'].forEach(evName => {
        document.addEventListener(evName, ev => {
          if (ev.target instanceof Element) activatePanelOfNode(ev.target);
        }, true);
      });
    }

    // Public global helper for cross-tab buttons & automated E2E tests
    window.WisaaActivateTab = function (tabIdOrEl) {
      if (!tabIdOrEl) return false;
      if (tabIdOrEl instanceof Element) {
        return activatePanelOfNode(tabIdOrEl);
      }
      const key = String(tabIdOrEl).trim();
      const escKey = (typeof CSS !== 'undefined' && typeof CSS.escape === 'function')
        ? CSS.escape(key)
        : key.replace(/["\\]/g, '\\$&');
      const exactPanel = document.querySelector('.ws-tab-panel[data-tab-id="' + escKey + '"]');
      if (exactPanel) {
        const container = exactPanel.closest('[data-ws-tabs]');
        return activateIn(container, key, false);
      }
      const byId = document.getElementById(key.replace(/^#/, ''));
      if (byId) return activatePanelOfNode(byId);
      try {
        const bySel = document.querySelector(key);
        if (bySel) return activatePanelOfNode(bySel);
      } catch {
        // invalid selector
      }
      return false;
    };
  }

  // ==========================================================================
  // 3. Student Space Instant 1-Question «تحدّي الدقيقة الواحدة» (/wisaa/student)
  // ==========================================================================
  function initStudentDailyChallenge() {
    const mount = document.getElementById('wstu-daily-mount');
    if (!mount || mount.dataset.dailyInit === '1') return;
    mount.dataset.dailyInit = '1';

    const QUESTIONS = [
      {
        track: 'نافس · رياضيات',
        stem: 'خزّان سعته ٦٠ لترًا امتلأ ربعه ثم أُضيف ١٥ لترًا. كم لترًا يلزم ليمتلئ بالكامل؟',
        opts: ['١٥ لترًا', '٣٠ لترًا', '٤٥ لترًا', '٢٠ لترًا'],
        correct: 1,
        explain: 'ربع ٦٠ يساوي ١٥ لترًا، ومع إضافة ١٥ يصبح فيه ٣٠ لترًا؛ والمتبقي ليمتلئ ٣٠ لترًا.',
      },
      {
        track: 'نافس · القراءة',
        stem: 'أي الكلمات الآتية تُعدّ مرادفًا أدق لكلمة «الإتقان» في السياق التعليمي؟',
        opts: ['السرعة العشوائية', 'إجادة المهارة بدقة', 'تأجيل المراجعة', 'الاكتفاء بالحفظ'],
        correct: 1,
        explain: 'الإتقان يعني إحكام العمل وإجادة المهارة بدقة وفهم تطبيقي.',
      },
      {
        track: 'نافس · العلوم',
        stem: 'ما العملية التي يتحول فيها بخار الماء إلى قطرات ماء سائل عند ملامسة سطح بارد؟',
        opts: ['التبخر', 'التكثف', 'الانصهار', 'التسامي'],
        correct: 1,
        explain: 'التكثف هو تحوّل المادة من الحالة الغازية إلى السائلة بفقدان الحرارة.',
      },
      {
        track: 'قياس · كمي',
        stem: 'إذا كان متوسط ٣ أعداد يساوي ١٢، فما مجموع هذه الأعداد الثلاثة؟',
        opts: ['٢٤', '٣٠', '٣٦', '٤٨'],
        correct: 2,
        explain: 'المجموع = المتوسط × العدد = ١٢ × ٣ = ٣٦.',
      },
      {
        track: 'مختبر الكلمات · إنجليزي',
        stem: 'ما المعنى العربي الصحيح للكلمة الإنجليزية (Achieve)؟',
        opts: ['ينسى', 'يُنجز ويُحقق', 'ينتظر', 'يتردد'],
        correct: 1,
        explain: 'الفعل Achieve يعني يُحقق أو يُنجز هدفًا بنجاح.',
      },
    ];

    const STORE_KEY = 'wisaa_daily_challenge_v1';
    const todayKey = new Date().toISOString().slice(0, 10);
    let qIdx = new Date().getDate() % QUESTIONS.length;
    let solvedCount = 0;
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      if (saved && saved.date === todayKey && Number.isFinite(saved.solved)) {
        solvedCount = saved.solved;
      }
    } catch {
      // ignore storage errors
    }

    function renderCard() {
      const q = QUESTIONS[qIdx];
      const card = mk('section', 'wstu-daily-card');
      card.setAttribute('aria-label', 'تحدّي الدقيقة الواحدة');

      const head = mk('div', 'wstu-daily-head');
      const meta = mk('div', 'wstu-daily-meta');
      meta.append(
        mk('span', 'wstu-daily-badge', 'تحدّي الدقيقة الواحدة'),
        mk('span', 'wstu-daily-track', q.track)
      );
      const streakPill = mk('span', 'wstu-daily-xp', solvedCount > 0 ? 'أنجزت ' + toAr(solvedCount) + ' اليوم ✓' : '+١٠ XP فوري');
      head.append(meta, streakPill);

      const stem = mk('p', 'wstu-daily-stem', q.stem);
      const optsGrid = mk('div', 'wstu-daily-opts');
      const fb = mk('div', 'wstu-daily-fb');
      fb.setAttribute('aria-live', 'polite');

      let answered = false;
      q.opts.forEach((optText, oi) => {
        const btn = mk('button', 'wstu-daily-opt');
        btn.type = 'button';
        btn.append(mk('span', 'wstu-daily-k', AR_LETTERS[oi]), mk('span', '', optText));
        btn.addEventListener('click', () => {
          const ok = oi === q.correct;
          optsGrid.querySelectorAll('.wstu-daily-opt').forEach((b, bi) => {
            b.classList.remove('is-correct', 'is-wrong');
            if (b === btn) b.classList.add(ok ? 'is-correct' : 'is-wrong');
            else if (!ok && bi === q.correct) b.classList.add('is-correct');
          });
          fb.className = 'wstu-daily-fb ' + (ok ? 'is-ok' : 'is-err');
          fb.textContent = (ok ? 'أحسنت! +١٠ XP — ' : 'توضيح سريع: ') + q.explain;
          if (ok && !answered) {
            answered = true;
            solvedCount += 1;
            streakPill.textContent = 'أنجزت ' + toAr(solvedCount) + ' اليوم ✓';
            try {
              localStorage.setItem(STORE_KEY, JSON.stringify({date: todayKey, solved: solvedCount}));
            } catch {}
          }
        });
        optsGrid.append(btn);
      });

      const foot = mk('div', 'wstu-daily-foot');
      const nextBtn = mk('button', 'wstu-daily-next', 'سؤال تحدّي آخر ↻');
      nextBtn.type = 'button';
      nextBtn.addEventListener('click', () => {
        qIdx = (qIdx + 1) % QUESTIONS.length;
        renderCard();
      });
      const moreLink = mk('a', 'wstu-daily-more', 'افتح التدريب الكامل ←');
      moreLink.href = '/wisaa/learn';
      foot.append(nextBtn, moreLink);

      card.append(head, stem, optsGrid, fb, foot);
      mount.replaceChildren(card);
    }

    renderCard();
  }

  // ==========================================================================
  // 4. Mobile Floating A4 Bottom-Sheet Toggle (/wisaa/create)
  // ==========================================================================
  function initMobileA4Sheet() {
    const trigger = document.getElementById('cw-mobile-preview-btn');
    const desk = document.getElementById('cw-live-desk');
    if (!trigger || !desk || trigger.dataset.sheetInit === '1') return;
    trigger.dataset.sheetInit = '1';

    let backdrop = document.getElementById('cw-sheet-backdrop');
    if (!backdrop) {
      backdrop = mk('div', 'cw-sheet-backdrop');
      backdrop.id = 'cw-sheet-backdrop';
      backdrop.hidden = true;
      document.body.append(backdrop);
    }

    let closeBtn = desk.querySelector('#cw-mobile-sheet-close');
    if (!closeBtn) {
      const bar = desk.querySelector('.cw-desk-bar');
      if (bar) {
        closeBtn = mk('button', 'cw-sheet-close', 'إغلاق ×');
        closeBtn.type = 'button';
        closeBtn.id = 'cw-mobile-sheet-close';
        closeBtn.setAttribute('aria-label', 'إغلاق معاينة الورقة');
        bar.append(closeBtn);
      }
    }

    const originalRole = desk.getAttribute('role');
    const originalModal = desk.getAttribute('aria-modal');
    const originalLabelled = desk.getAttribute('aria-labelledby');
    const title = desk.querySelector('.cw-desk-label');
    if (title && !title.id) title.id = 'cw-mobile-preview-title';
    const isolated = new Map();
    let opener = trigger;
    function focusables() {
      return [...desk.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el => !el.hidden && el.getClientRects().length && !el.closest('[inert]'));
    }
    function isolateBackground() {
      let branch = desk;
      while (branch.parentElement) {
        for (const sibling of branch.parentElement.children) {
          if (sibling === branch || sibling === backdrop || ['SCRIPT', 'STYLE', 'LINK'].includes(sibling.tagName)) continue;
          if (!isolated.has(sibling)) isolated.set(sibling, sibling.inert);
          sibling.inert = true;
        }
        if (branch.parentElement === document.body) break;
        branch = branch.parentElement;
      }
    }
    function setOpen(open) {
      if (open) { opener = document.activeElement; isolateBackground(); }
      else { isolated.forEach((wasInert, node) => { node.inert = wasInert; }); isolated.clear(); }
      desk.classList.toggle('is-sheet-open', open);
      desk.classList.toggle('cw-sheet-modal', open);
      backdrop.hidden = !open;
      backdrop.classList.toggle('is-open', open);
      trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
      document.documentElement.classList.toggle('cw-sheet-lock', open);
      if (open) {
        desk.setAttribute('role', 'dialog'); desk.setAttribute('aria-modal', 'true');
        if (title) desk.setAttribute('aria-labelledby', title.id);
        (closeBtn || focusables()[0] || desk).focus({preventScroll: true});
      } else {
        if (originalRole === null) desk.removeAttribute('role'); else desk.setAttribute('role', originalRole);
        if (originalModal === null) desk.removeAttribute('aria-modal'); else desk.setAttribute('aria-modal', originalModal);
        if (originalLabelled === null) desk.removeAttribute('aria-labelledby'); else desk.setAttribute('aria-labelledby', originalLabelled);
        const back = opener && opener.isConnected && opener.getClientRects().length ? opener : trigger;
        if (back && back.getClientRects().length) back.focus({preventScroll: true});
      }
    }

    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', 'cw-live-desk');
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.addEventListener('click', () => setOpen(!desk.classList.contains('is-sheet-open')));
    backdrop.addEventListener('click', () => setOpen(false));
    closeBtn?.addEventListener('click', () => setOpen(false));
    document.addEventListener('keydown', ev => {
      if (!desk.classList.contains('is-sheet-open')) return;
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); setOpen(false); }
      if (ev.key === 'Tab') {
        const controls = focusables();
        if (!controls.length) { ev.preventDefault(); return; }
        const first = controls[0], last = controls[controls.length - 1];
        if (ev.shiftKey && (document.activeElement === first || !desk.contains(document.activeElement))) { ev.preventDefault(); last.focus(); }
        else if (!ev.shiftKey && (document.activeElement === last || !desk.contains(document.activeElement))) { ev.preventDefault(); first.focus(); }
      }
    });
    document.addEventListener('focusin', ev => {
      if (desk.classList.contains('is-sheet-open') && !desk.contains(ev.target)) (closeBtn || focusables()[0])?.focus({preventScroll: true});
    });
    window.addEventListener('wisaa:create-state', ev => { if (ev.detail?.phase === 3 && desk.classList.contains('is-sheet-open')) setOpen(false); });

  }

  // ==========================================================================
  // 5. Live Split-Pane Saudi A4 Sheet Desk for /wisaa/create (Phases 1 & 2)
  // ==========================================================================
  function initCreateLiveDesk() {
    const desk = document.getElementById('cw-live-desk');
    if (!desk) return;
    const dpKind = document.getElementById('cw-dp-kind');
    const dpTerm = document.getElementById('cw-dp-term');
    const dpSubj = document.getElementById('cw-dp-subj');
    const dpGrade = document.getElementById('cw-dp-grade');
    const dpTotal = document.getElementById('cw-dp-total');
    const dpUnits = document.getElementById('cw-dp-units');
    const dpQs = document.getElementById('cw-dp-qs');
    const deskMeta = document.getElementById('cw-desk-meta');
    const dpSchool = document.getElementById('cw-dp-school');
    const dpEdu = document.getElementById('cw-dp-edu');
    const dpYear = document.getElementById('cw-dp-year');
    const dpPeriod = document.getElementById('cw-dp-period');

    function paint(d) {
      if (!d) return;
      const hasItems = Array.isArray(d.firstItems) && d.firstItems.length > 0;
      const hasTypes = Array.isArray(d.types) && d.types.length > 0;
      const itemCount = Math.max(0, Number(d.itemsCount) || 0);
      const requestedCount = Math.max(0, Number(d.total) || 0);
      desk.dataset.previewState = hasItems ? 'content' : hasTypes ? 'structure' : 'empty';
      if (dpKind) dpKind.textContent = d.kindTitle || 'نوع الاختبار: لم يُحدد';
      if (dpTerm) dpTerm.textContent = d.termLabel || 'الفصل الدراسي: لم يُحدد';
      if (dpSubj) dpSubj.textContent = 'المادة: ' + (d.subjectLabel || (d.kind === 'text' ? 'محتوى المعلم' : 'لم تُحدد'));
      if (dpGrade) dpGrade.textContent = 'الصف: ' + (d.gradeLabel || 'لم يُحدد');
      if (dpSchool) dpSchool.textContent = d.schoolName || 'اسم المدرسة · اختياري';
      if (dpEdu) dpEdu.textContent = d.eduDir || 'بيانات الجهة عند إضافتها';
      if (dpYear) dpYear.textContent = 'العام الدراسي: ' + (d.academicYear || 'لم يُحدد');
      if (dpPeriod) {
        const periodText = [d.period, d.examRound].filter(Boolean).join(' · ');
        dpPeriod.textContent = periodText;
        dpPeriod.hidden = !periodText;
      }
      if (dpTotal) dpTotal.textContent = itemCount
        ? 'الأسئلة: ' + toAr(itemCount)
        : requestedCount ? 'الأسئلة المطلوبة: ' + toAr(requestedCount) : 'الأسئلة: لم تُحدد';
      const stuSpans = desk.querySelectorAll('.cw-desk-student span');
      if (stuSpans && stuSpans.length >= 3) {
        const ptsNum = Number(d.totalPoints);
        stuSpans[2].textContent = Number.isFinite(ptsNum) && ptsNum > 0 && (d.totalExplicit || itemCount)
          ? 'الدرجة: ..... / ' + toAr(ptsNum)
          : 'الدرجة: لم تُحدد';
      }
      if (deskMeta) {
        deskMeta.textContent = hasItems
          ? 'عينة من أسئلتك · راجع المحتوى قبل التصدير'
          : hasTypes ? 'توزيع أولي · لم تُضف الأسئلة بعد' : 'بنية أولية · لم تُضف أسئلة بعد';
      }

      if (dpUnits) {
        if (Array.isArray(d.units) && d.units.length) {
          dpUnits.textContent = 'الوحدات المختارة: ' + d.units.join(' · ');
        } else if (d.extraTopic) {
          dpUnits.textContent = 'الموضوع: ' + d.extraTopic;
        } else if (d.kind === 'text') {
          dpUnits.textContent = 'محتوى يقدّمه المعلم؛ تظهر عينة هنا بعد إضافة الأسئلة.';
        } else {
          dpUnits.textContent = 'تظهر هنا بيانات الاختبار التي تحددها. أضف النطاق أو الوحدات من لوحة الإعداد.';
        }
      }

      if (dpQs) {
        const isLatinDominant = text => {
          const s = String(text || '');
          const lat = (s.match(/[A-Za-z]/g) || []).length;
          const ar = (s.match(/[\u0600-\u06FF]/g) || []).length;
          return lat >= 4 && lat > ar;
        };
        const appendRich = (target, text) => {
          const s = String(text || '');
          if (isLatinDominant(s)) {
            const bdi = document.createElement('bdi');
            bdi.className = 'cw-ltr-run';
            bdi.setAttribute('dir', 'ltr');
            bdi.setAttribute('lang', 'en');
            if (window.WisaaMath && typeof window.WisaaMath.appendMathNodes === 'function') {
              window.WisaaMath.appendMathNodes(bdi, s, false);
            } else {
              bdi.append(document.createTextNode(s));
            }
            target.append(bdi);
            return;
          }
          if (window.WisaaMath && typeof window.WisaaMath.appendMathNodes === 'function') {
            window.WisaaMath.appendMathNodes(target, s, false);
          } else {
            target.append(document.createTextNode(s));
          }
        };
        const nodes = [];
        if (hasItems) {
          d.firstItems.forEach((it, idx) => {
            const stemText = String(it.stem || '');
            const enQ = isLatinDominant(stemText);
            const q = mk('div', 'cw-desk-q' + (enQ ? ' cw-desk-q--ltr' : ''));
            if (enQ) { q.setAttribute('dir', 'ltr'); q.setAttribute('lang', 'en'); }
            const stEl = mk('strong', '');
            stEl.append(document.createTextNode(enQ ? ('Q' + (idx + 1) + ': ') : ('س' + toAr(idx + 1) + ': ')));
            appendRich(stEl, stemText);
            q.append(stEl);
            if (it.options && it.options.length) {
              const row = mk('div', 'cw-desk-q-opts');
              const enOpts = enQ || it.options.some(o => isLatinDominant(o));
              if (enOpts) { row.setAttribute('dir', 'ltr'); row.setAttribute('lang', 'en'); }
              const EN_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
              it.options.slice(0, 6).forEach((o, oi) => {
                const pill = mk('span', 'cw-desk-opt');
                pill.append(mk('b', '', (enOpts ? (EN_LETTERS[oi] || String(oi + 1)) : (AR_LETTERS[oi] || toAr(oi + 1))) + ')'));
                appendRich(pill, String(o || ''));
                row.append(pill);
              });
              q.append(row);
            }
            nodes.push(q);
          });
        } else if (hasTypes) {
          d.types.slice(0, 4).forEach((t, idx) => {
            const q = mk('div', 'cw-desk-q');
            q.append(mk('strong', '', 'القسم ' + toAr(idx + 1) + ': ' + t.title + ' (' + toAr(t.count) + ')'));
            q.append(mk('span', 'cw-desk-q-opts', 'توزيع مقترح؛ يظهر محتوى هذا القسم بعد إضافة الأسئلة.'));
            nodes.push(q);
          });
        } else {
          const empty = mk('div', 'cw-desk-empty');
          const motif = mk('div', 'cw-desk-empty-lines');
          motif.setAttribute('aria-hidden', 'true');
          motif.append(mk('span', ''), mk('span', ''), mk('span', ''));
          empty.append(motif, mk('strong', '', 'لم تُضف أسئلة بعد'),
            mk('p', '', 'حدّد سياق اختبارك وأضف الأسئلة. ستظهر هنا عينة من محتواك، مع الترويسة التي اخترتها.'));
          nodes.push(empty);
        }
        dpQs.setAttribute('aria-label', hasItems ? 'عينة من أسئلة الاختبار' : 'بنية الورقة قبل إضافة الأسئلة');
        dpQs.replaceChildren(...nodes);
      }
    }

    let deskRaf = 0;
    let deskPending = window.__WISAA_CREATE_STATE__ || null;
    let deskDirty = false;
    const mobileMq = typeof matchMedia === 'function' ? matchMedia('(max-width: 999px)') : null;
    let isMobileDesk = mobileMq ? mobileMq.matches : window.innerWidth < 1000;
    try { mobileMq?.addEventListener('change', e => { isMobileDesk = e.matches; }); } catch {}
    const isDeskHiddenMobile = () => isMobileDesk && !desk.classList.contains('is-sheet-open');
    const flushDesk = () => {
      deskRaf = 0;
      if (!deskPending) return;
      if (isDeskHiddenMobile()) { deskDirty = true; return; }
      deskDirty = false;
      paint(deskPending);
    };
    window.addEventListener('wisaa:create-state', ev => {
      deskPending = ev.detail;
      if (isDeskHiddenMobile()) { deskDirty = true; return; }
      if (!deskRaf) deskRaf = requestAnimationFrame(flushDesk);
    });
    document.getElementById('cw-mobile-preview-btn')?.addEventListener('click', () => {
      if (deskDirty && deskPending) requestAnimationFrame(() => { deskDirty = false; paint(deskPending); });
    });
    if (!isDeskHiddenMobile()) {
      paint(deskPending || {});
    } else {
      deskDirty = true;
    }
  }

  // ==========================================================================
  // 6. Zero-Reflow Theme Toggle & Standalone Theme Support (/wisaa + all routes)
  // ==========================================================================
  function initFastThemeToggle() {
    const doc = document.documentElement;
    const THEME_LABEL = {auto: 'تلقائي حسب الجهاز', light: 'فاتح', dark: 'داكن'};
    const darkMq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
    const themeOpts = Array.from(document.querySelectorAll('[data-theme-opt]'));
    const toggleBtn = document.getElementById('wisaa-theme-toggle');
    const themeMode = () => {
      try {
        const v = localStorage.getItem('wisaa_theme');
        return v === 'light' || v === 'dark' ? v : 'auto';
      } catch {
        return 'auto';
      }
    };
    const resolvedTheme = (mode = themeMode()) =>
      mode === 'auto' ? (darkMq && darkMq.matches ? 'dark' : 'light') : mode;
    const nextThemeMode = () => {
      const mode = themeMode();
      if (mode === 'auto') return resolvedTheme('auto') === 'dark' ? 'light' : 'dark';
      const startedDark = Boolean(darkMq && darkMq.matches);
      if (mode === 'dark') return startedDark ? 'auto' : 'light';
      return startedDark ? 'dark' : 'auto';
    };
    const syncBtn = mode => {
      for (const c of themeOpts) c.setAttribute('aria-pressed', String(c.dataset.themeOpt === mode));
      const btn = toggleBtn || document.getElementById('wisaa-theme-toggle');
      if (!btn) return;
      const next = nextThemeMode();
      const label = 'المظهر: ' + THEME_LABEL[mode] + ' — اضغط للتبديل إلى: ' + THEME_LABEL[next];
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
      btn.dataset.themeMode = mode;
      const ns = 'http://www.w3.org/2000/svg';
      const s = document.createElementNS(ns, 'svg');
      s.setAttribute('viewBox', '0 0 24 24');
      s.setAttribute('width', '19');
      s.setAttribute('height', '19');
      s.setAttribute('fill', 'none');
      s.setAttribute('stroke', 'currentColor');
      s.setAttribute('stroke-width', '2');
      s.setAttribute('stroke-linecap', 'round');
      s.setAttribute('stroke-linejoin', 'round');
      s.setAttribute('aria-hidden', 'true');
      const addPath = d => {
        const p = document.createElementNS(ns, 'path');
        p.setAttribute('d', d);
        s.append(p);
        return p;
      };
      if (mode === 'light') {
        const c = document.createElementNS(ns, 'circle');
        c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', '4');
        s.append(c);
        for (const d of ['M12 2v2', 'M12 20v2', 'M4.93 4.93l1.41 1.41', 'M17.66 17.66l1.41 1.41', 'M2 12h2', 'M20 12h2', 'M6.34 17.66l-1.41 1.41', 'M19.07 4.93l-1.41 1.41']) addPath(d);
      } else if (mode === 'dark') {
        addPath('M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z');
      } else {
        const c = document.createElementNS(ns, 'circle');
        c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', '9');
        s.append(c);
        addPath('M12 3a9 9 0 0 1 0 18z').setAttribute('fill', 'currentColor');
      }
      btn.replaceChildren(s);
    };
    const syncMeta = (m, resolved) => {
      const metaScheme = document.querySelector('meta[name="color-scheme"]');
      if (metaScheme) metaScheme.setAttribute('content', m === 'auto' ? 'light dark' : m);
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) metaTheme.setAttribute('content', resolved === 'dark' ? '#060B18' : '#1D4ED8');
    };
    const applyFast = (mode, deferMeta = false) => {
      const m = mode === 'light' || mode === 'dark' ? mode : 'auto';
      const resolved = resolvedTheme(m);
      doc.setAttribute('data-theme', resolved);
      doc.setAttribute('data-theme-mode', m);
      syncBtn(m);
      if (!deferMeta) syncMeta(m, resolved);
      return resolved;
    };
    let paintRaf = 0;
    let paintTimer = 0;
    let metaTimer = 0;
    const setFastMode = (mode, yieldPaint = false) => {
      const m = mode === 'light' || mode === 'dark' ? mode : 'auto';
      try {
        if (m === 'auto') localStorage.removeItem('wisaa_theme');
        else localStorage.setItem('wisaa_theme', m);
      } catch {}
      const resolved = resolvedTheme(m);
      const detail = {mode: m, theme: resolved};
      if (paintRaf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(paintRaf); paintRaf = 0; }
      clearTimeout(paintTimer);
      clearTimeout(metaTimer);
      const commitPaint = () => {
        doc.classList.add('wisaa-theme-switching');
        doc.setAttribute('data-theme', resolved);
        metaTimer = setTimeout(() => {
          doc.classList.remove('wisaa-theme-switching');
          syncMeta(m, resolved);
          document.dispatchEvent(new CustomEvent('wisaa:theme', {detail}));
        }, 160);
      };
      if (yieldPaint && typeof requestAnimationFrame === 'function') {
        doc.setAttribute('data-theme-mode', m);
        syncBtn(m);
        paintRaf = requestAnimationFrame(() => {
          paintRaf = 0;
          paintTimer = setTimeout(commitPaint, 0);
        });
      } else {
        doc.setAttribute('data-theme-mode', m);
        syncBtn(m);
        commitPaint();
      }
    };
    window.WisaaTheme = {
      mode: themeMode,
      resolved: () => resolvedTheme(),
      set: m => setFastMode(m, false),
      cycle: () => setFastMode(nextThemeMode(), false),
      labels: THEME_LABEL,
    };
    syncBtn(themeMode());
    try {
      darkMq?.addEventListener('change', () => {
        if (themeMode() === 'auto') applyFast('auto');
      });
    } catch {}
    try {
      window.addEventListener('storage', e => {
        if (!e.key || e.key === 'wisaa_theme') applyFast(themeMode());
      });
    } catch {}
    document.addEventListener('click', ev => {
      const target = ev.target instanceof Element ? ev.target : null;
      if (!target) return;
      const toggle = target.closest('#wisaa-theme-toggle');
      if (toggle) {
        ev.stopPropagation();
        setFastMode(nextThemeMode(), true);
        return;
      }
      const opt = target.closest('[data-theme-opt]');
      if (opt) {
        ev.stopPropagation();
        setFastMode(opt.dataset.themeOpt, true);
      }
    }, true);
  }

  // ==========================================================================
  // 7. Polished Empty States Icon Framing (.wisaa-empty)
  // ==========================================================================
  function polishEmptyStates() {
    const NS = 'http://www.w3.org/2000/svg';
    document.querySelectorAll('.wisaa-empty').forEach(box => {
      if (box.querySelector('.wisaa-empty-ico, .wisaa-ico, svg')) return;
      const badge = mk('span', 'wisaa-empty-ico');
      badge.setAttribute('aria-hidden', 'true');
      const s = document.createElementNS(NS, 'svg');
      s.setAttribute('viewBox', '0 0 24 24');
      s.setAttribute('width', '24');
      s.setAttribute('height', '24');
      s.setAttribute('fill', 'none');
      s.setAttribute('stroke', 'currentColor');
      s.setAttribute('stroke-width', '1.8');
      s.setAttribute('stroke-linecap', 'round');
      s.setAttribute('stroke-linejoin', 'round');
      const r1 = document.createElementNS(NS, 'rect');
      r1.setAttribute('x', '4');
      r1.setAttribute('y', '4');
      r1.setAttribute('width', '16');
      r1.setAttribute('height', '16');
      r1.setAttribute('rx', '3');
      const p1 = document.createElementNS(NS, 'path');
      p1.setAttribute('d', 'M8 10h8');
      const p2 = document.createElementNS(NS, 'path');
      p2.setAttribute('d', 'M8 14h5');
      s.append(r1, p1, p2);
      badge.append(s);
      box.prepend(badge);
    });
  }

  function boot() {
    initFastThemeToggle();
    initLandingPlayground();
    initAutoTabs();
    initStudentDailyChallenge();
    initMobileA4Sheet();
    initCreateLiveDesk();
    polishEmptyStates();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, {once: true});
  } else {
    boot();
  }
})();
