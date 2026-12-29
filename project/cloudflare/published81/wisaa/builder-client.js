// Wisa'a Smart Bank Exam Assembler client (/wisaa/builder).
// Strict DOM construction (createElement and textContent only).
// Zero 4xx on guest page loads: only probes always-200 /api/wisaa/blueprint/facets on load,
// and probes always-200 /api/wisaa/catalog/session before authenticated writes (CSRF + X-Wisaa-School).
(function () {
  'use strict';
  if (document.body.dataset.wisaaPage !== 'builder') return;

  const $ = id => document.getElementById(id);
  const AR = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  const LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
  const FORM_LABELS = ['أ', 'ب', 'ج', 'د'];
  const SCOPE_KEY = 'wisaa_scope';

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function fmtNum(n) {
    const num = Number(n);
    if (!Number.isFinite(num)) return '٠';
    const s = Number.isInteger(num) ? String(num) : String(Math.round(num * 100) / 100).replace(/\.0+$/, '');
    return AR(s).replace('.', '٫');
  }

  function round2(n) {
    return Math.round(Number(n) * 100) / 100;
  }

  function toLatinDigits(s) {
    return String(s == null ? '' : s)
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/٫/g, '.');
  }

  function parseDurationMinutes(raw, fallback = 45) {
    const def = Number.isFinite(Number(fallback)) && Number(fallback) > 0 ? Math.round(Number(fallback)) : 45;
    let s = toLatinDigits(raw).trim().toLowerCase();
    if (!s) return def;
    s = s.replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
    let totalMin = 0;
    let matched = false;
    const clk = /^(\d{1,2})\s*:\s*(\d{2})$/.exec(s);
    if (clk) {
      totalMin = Number(clk[1]) * 60 + Number(clk[2]);
      matched = true;
    }
    if (!matched) {
      let hours = 0;
      let mins = 0;
      if (/^(?:نصف|نص)\s*ساعه$/.test(s)) {
        mins += 30;
        matched = true;
      } else if (/^ربع\s*ساعه$/.test(s)) {
        mins += 15;
        matched = true;
      } else if (/^ثلث\s*ساعه$/.test(s)) {
        mins += 20;
        matched = true;
      } else if (/(?:ساعتان|ساعتين)/.test(s)) {
        hours += 2;
        matched = true;
      } else {
        const hNum = /(\d+(?:\.\d+)?)\s*(?:ساعات|ساعه|hr|hrs|hour|hours|h\b)/.exec(s);
        if (hNum) {
          hours += Number(hNum[1]);
          matched = true;
        } else if (/ثلاث\s*ساعات/.test(s)) {
          hours += 3;
          matched = true;
        } else if (/اربع\s*ساعات/.test(s)) {
          hours += 4;
          matched = true;
        } else if (/(?:^|\s)ساعه(?:\s|$|و)/.test(s)) {
          hours += 1;
          matched = true;
        }
      }
      if (hours > 0) {
        if (/و\s*(?:نصف|نص)/.test(s)) mins += 30;
        else if (/الا\s*ربع/.test(s)) mins -= 15;
        else if (/و\s*ربع/.test(s)) mins += 15;
        else if (/و\s*ثلث/.test(s)) mins += 20;
      }
      const mNum = /(\d+(?:\.\d+)?)\s*(?:دقائق|دقيقه|د|min|mins|minute|minutes|m\b)/.exec(s);
      if (mNum) {
        mins += Number(mNum[1]);
        matched = true;
      }
      if (hours > 0 && !mNum) {
        const trailMin = /و\s*(\d+(?:\.\d+)?)\b/.exec(s);
        if (trailMin) mins += Number(trailMin[1]);
      }
      if (matched) {
        totalMin = Math.round(hours * 60 + mins);
      } else {
        const bare = /(\d+(?:\.\d+)?)/.exec(s);
        if (bare) {
          totalMin = Math.round(Number(bare[1]));
          matched = true;
        }
      }
    }
    if (!matched || !Number.isFinite(totalMin) || totalMin <= 0) return def;
    return Math.max(5, Math.min(300, totalMin));
  }

  function distributeItemPoints(items, totalMarks) {
    const list = Array.isArray(items) ? items : [];
    const n = list.length;
    if (!n) return {list: [], byId: {}};
    const hasExplicit = list.some(it => it && it.points != null && it.points !== '' && Number.isFinite(Number(it.points)) && Number(it.points) > 0);
    const out = [];
    if (hasExplicit) {
      for (const it of list) {
        const p = it && it.points != null && Number.isFinite(Number(it.points)) && Number(it.points) > 0 ? round2(it.points) : 1;
        out.push(p);
      }
    } else if (Array.isArray(handoffQuotas) && handoffQuotas.some(q => Number(q?.marks) > 0)) {
      const byUnit = new Map();
      list.forEach((it, idx) => {
        const k = it.unitId || it.unitAr || '';
        if (!byUnit.has(k)) byUnit.set(k, []);
        byUnit.get(k).push({it, idx});
      });
      const assigned = new Array(n).fill(0);
      let anyAssigned = false;
      for (const [, group] of byUnit.entries()) {
        const q = quotaForUnit({id: group[0].it.unitId, title: group[0].it.unitAr});
        const unitMarks = Number(q?.marks);
        if (Number.isFinite(unitMarks) && unitMarks > 0) {
          anyAssigned = true;
          const base = round2(unitMarks / group.length);
          let run = 0;
          group.forEach((g, gi) => {
            const p = gi === group.length - 1 ? Math.max(0.25, round2(unitMarks - run)) : Math.max(0.25, base);
            assigned[g.idx] = p;
            run = round2(run + p);
          });
        }
      }
      if (anyAssigned) {
        for (let i = 0; i < n; i++) out.push(assigned[i] || 1);
      }
    }
    if (!out.length) {
      const raw = Number(totalMarks);
      const tgt = Number.isFinite(raw) && raw > 0 ? round2(raw) : n;
      const base = round2(tgt / n);
      let running = 0;
      for (let i = 0; i < n; i++) {
        if (i === n - 1) {
          const rem = round2(tgt - running);
          out.push(rem > 0 ? rem : Math.max(0.25, base));
        } else {
          const p = base > 0 ? base : 0.25;
          out.push(p);
          running = round2(running + p);
        }
      }
    }
    const byId = {};
    list.forEach((it, idx) => {
      if (it && it.id) byId[it.id] = out[idx];
    });
    return {list: out, byId};
  }

  function safeLocalImg(src) {
    const s = String(src || '');
    return /^\/(?!\/)[A-Za-z0-9/_.\-]{1,200}\.(?:svg|png|jpe?g|webp|gif)$/i.test(s) ? s : '';
  }

  function selectedSchool() {
    try { return localStorage.getItem(SCOPE_KEY) || ''; } catch { return ''; }
  }

  function loginHref() {
    return '/wisaa/login?next=' + encodeURIComponent(location.pathname + location.search);
  }

  function setStatus(box, tone, text, extraNodes) {
    if (!box) return;
    if (!text && !(extraNodes && extraNodes.length)) {
      box.hidden = true;
      box.replaceChildren();
      return;
    }
    box.hidden = false;
    box.className = 'bp-alert' + (tone ? ' bp-alert--' + tone : '');
    const wrap = el('div', 'bp-status-col');
    if (text) wrap.append(el('span', '', text));
    if (Array.isArray(extraNodes)) {
      extraNodes.forEach(n => { if (n) wrap.append(n); });
    }
    box.replaceChildren(wrap);
  }

  function showSignInPrompt(box, reasonText) {
    const row = el('div', 'bp-signin-row');
    const a = el('a', 'wisaa-btn wisaa-btn--primary bp-btn-sm', 'سجّل الدخول كمعلم');
    a.href = loginHref();
    row.append(a);
    setStatus(box, 'warn', reasonText, [row]);
  }

  // Session & CSRF helpers (matching catalog-app.js pattern — zero guest 401s)
  let csrfCache = null;
  async function checkSession() {
    try {
      const r = await fetch('/api/wisaa/catalog/session', {
        credentials: 'same-origin',
        headers: {Accept: 'application/json'},
      });
      if (!r.ok) return null;
      const d = await r.json().catch(() => null);
      return d && d.signedIn ? d : null;
    } catch {
      return null;
    }
  }

  async function fetchCsrf() {
    if (csrfCache) return csrfCache;
    try {
      const r = await fetch('/api/classroom/me', {
        credentials: 'same-origin',
        headers: {Accept: 'application/json'},
      });
      if (!r.ok) return null;
      const d = await r.json().catch(() => ({}));
      if (d && d.csrf) csrfCache = d.csrf;
      return csrfCache;
    } catch {
      return null;
    }
  }

  // DOM refs
  const stageEl = $('bld-stage');
  const gradeEl = $('bld-grade');
  const subjectEl = $('bld-subject');
  const examTypeEl = $('bld-exam-type');
  const trackEl = $('bld-track');
  const countEl = $('bld-count');
  const formsEl = $('bld-forms');
  const marksEl = $('bld-marks');
  const titleEl = $('bld-title');
  const schoolEl = $('bld-school');
  const teacherEl = $('bld-teacher');
  const hdrEl = $('bld-hdr');
  const termEl = $('bld-term');
  const printBtn = $('bld-print-btn');

  function ensureDurationInput() {
    let inp = $('bld-duration');
    if (inp) return inp;
    const field = el('div', 'bp-field');
    const lbl = el('label', 'wisaa-label', 'زمن الاختبار');
    lbl.setAttribute('for', 'bld-duration');
    inp = el('input', 'wisaa-input');
    inp.id = 'bld-duration';
    inp.type = 'text';
    inp.maxLength = 40;
    inp.value = '٤٥ دقيقة';
    inp.placeholder = 'مثال: ٤٥ دقيقة أو ساعة ونصف';
    field.append(lbl, inp);
    const titleField = titleEl && titleEl.closest('.bp-field');
    if (titleField && titleField.parentElement) {
      titleField.insertAdjacentElement('afterend', field);
    }
    return inp;
  }
  const durationEl = ensureDurationInput();

  const unitsListEl = $('bld-units-list');
  const quickWrapEl = $('bld-quick-wrap');
  const quickChipsEl = $('bld-quick-chips');
  const bankNoteEl = $('bld-bank-note');
  const handoffBannerEl = $('bld-handoff-banner');

  const assembleBtn = $('bld-assemble-btn');
  const reshuffleBtn = $('bld-reshuffle-btn');
  const exportBarEl = $('bld-export-bar');
  const sheetDocxBtn = $('bld-sheet-docx-btn');
  const keyDocxBtn = $('bld-key-docx-btn');
  const saveAsmBtn = $('bld-save-asm-btn');
  const omrLinksEl = $('bld-omr-links');
  const actionStatusEl = $('bld-action-status');
  const gapBoxEl = $('bld-gap-box');
  const summaryCardEl = $('bld-summary-card');
  const kpisEl = $('bld-kpis');
  const skillsWrapEl = $('bld-skills-wrap');
  const skillsBarEl = $('bld-skills-bar');
  const questionsHostEl = $('bld-questions-host');

  // State
  let facets = null;
  let selectedUnitIds = new Set();
  let currentSeed = 1;
  let assembled = null; // {title, requestedCount, availableCount, forms, seed, gapAr, selectedIds, items, passages, skillsSummary, unitsSummary}
  let handoffQuotas = [];
  let handoffBloom = null;

  function normArTitle(s) {
    return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function quotaForUnit(u) {
    if (!handoffQuotas.length) return null;
    return handoffQuotas.find(q => (q.unitId && q.unitId === u.id) || (q.title && normArTitle(q.title) === normArTitle(u.title))) || null;
  }

  function selectedOptionLabel(sel) {
    const opt = sel && sel.selectedOptions && sel.selectedOptions[0];
    return opt ? (opt.dataset.baseLabel || opt.textContent.trim()) : '';
  }

  function currentTitle() {
    const custom = String(titleEl.value || '').trim();
    if (custom) return custom;
    if (assembled && assembled.title) return assembled.title;
    return [selectedOptionLabel(examTypeEl), selectedOptionLabel(subjectEl), selectedOptionLabel(gradeEl)]
      .filter(Boolean).join(' — ') || 'اختبار مُجمّع من بنك وِساع';
  }

  function currentSubtitle() {
    return [selectedOptionLabel(gradeEl), selectedOptionLabel(subjectEl), selectedOptionLabel(examTypeEl)]
      .filter(Boolean).join(' · ');
  }

  // ---------- Hydrate facets & enrich dropdowns ----------
  function enrichSelectLabels() {
    if (!facets) return;
    const gradeMap = new Map((facets.grades || []).map(g => [g.id, g]));
    Array.from(gradeEl.options).forEach(opt => {
      const g = gradeMap.get(opt.value);
      if (!g) return;
      opt.dataset.baseLabel = g.ar;
      opt.textContent = g.itemCount > 0 ? (g.ar + ' · ' + AR(g.itemCount)) : g.ar;
    });
    updateSubjectCountsForGrade();
  }

  function updateSubjectCountsForGrade() {
    if (!facets) return;
    const gId = gradeEl.value;
    const countsBySubj = new Map();
    (facets.units || []).forEach(u => {
      if (u.gradeId !== gId) return;
      countsBySubj.set(u.subject, (countsBySubj.get(u.subject) || 0) + (u.itemCount || 0));
    });
    const subjMap = new Map((facets.subjects || []).map(s => [s.id, s]));
    Array.from(subjectEl.options).forEach(opt => {
      const s = subjMap.get(opt.value);
      if (!s) return;
      opt.dataset.baseLabel = s.ar;
      const c = countsBySubj.get(s.id) || 0;
      opt.textContent = c > 0 ? (s.ar + ' · ' + AR(c)) : s.ar;
    });
  }

  function renderQuickScopes() {
    if (!facets || !facets.units || !facets.units.length) return;
    const curStage = stageEl.value;
    const gradeMap = new Map((facets.grades || []).map(g => [g.id, g]));
    const subjMap = new Map((facets.subjects || []).map(s => [s.id, s]));
    const pairs = new Map();
    facets.units.forEach(u => {
      if (!u.gradeId) return;
      const g = gradeMap.get(u.gradeId);
      if (!g || (curStage && g.stage !== curStage)) return;
      const key = u.gradeId + '|' + u.subject;
      if (!pairs.has(key)) pairs.set(key, {gradeId: u.gradeId, subject: u.subject, items: 0});
      pairs.get(key).items += (u.itemCount || 0);
    });
    const topPairs = [...pairs.values()]
      .sort((a, b) => {
        const aAct = a.gradeId === gradeEl.value && a.subject === subjectEl.value ? 1 : 0;
        const bAct = b.gradeId === gradeEl.value && b.subject === subjectEl.value ? 1 : 0;
        return (bAct - aAct) || (b.items - a.items);
      })
      .slice(0, 8);

    const frag = document.createDocumentFragment();
    topPairs.forEach(p => {
      const g = gradeMap.get(p.gradeId);
      const s = subjMap.get(p.subject);
      if (!g || !s) return;
      const active = gradeEl.value === g.id && subjectEl.value === s.id;
      const btn = el('button', 'bp-mini-chip' + (active ? ' is-active' : ''), g.ar + ' · ' + s.short + ' (' + AR(p.items) + ')');
      btn.type = 'button';
      btn.addEventListener('click', () => {
        stageEl.value = g.stage;
        gradeEl.value = g.id;
        updateSubjectCountsForGrade();
        subjectEl.value = s.id;
        renderUnitCheckboxes(true);
        renderQuickScopes();
        assembleNow(false);
      });
      frag.append(btn);
    });
    quickChipsEl.replaceChildren(frag);
    quickWrapEl.hidden = !topPairs.length;
  }

  function renderUnitCheckboxes(selectAll) {
    if (!facets) return;
    const gId = gradeEl.value;
    const sId = subjectEl.value;
    const matched = (facets.units || []).filter(u => u.gradeId === gId && u.subject === sId);

    if (selectAll) {
      const matchedQuotas = handoffQuotas.length ? matched.filter(u => Boolean(quotaForUnit(u))) : [];
      selectedUnitIds = new Set((matchedQuotas.length ? matchedQuotas : matched).map(u => u.id));
    } else {
      const validSet = new Set(matched.map(u => u.id));
      selectedUnitIds = new Set([...selectedUnitIds].filter(id => validSet.has(id)));
    }

    if (!matched.length) {
      const box = el('div', 'bld-no-units');
      box.append(
        el('p', '', 'لا تتوفر أسئلة جاهزة في البنك حاليًا لـ ' + selectedOptionLabel(subjectEl) + ' (' + selectedOptionLabel(gradeEl) + ').'),
        el('p', 'bp-hint', 'اختر أحد النطاقات المتوفرة أدناه لتجربة التجميع الفوري، أو افتح معالج الإنشاء لبناء اختبار خاص بك.')
      );
      const link = el('a', 'wisaa-btn wisaa-btn--secondary bp-btn-sm', 'افتح معالج الإنشاء');
      link.href = '/wisaa/create';
      box.append(link);
      unitsListEl.replaceChildren(box);
      return;
    }

    const frag = document.createDocumentFragment();
    matched.forEach(u => {
      const lbl = el('label', 'bld-unit-item');
      const cb = el('input');
      cb.type = 'checkbox';
      cb.value = u.id;
      cb.checked = selectedUnitIds.has(u.id);
      cb.addEventListener('change', () => {
        if (cb.checked) selectedUnitIds.add(u.id);
        else selectedUnitIds.delete(u.id);
      });
      const txt = el('span', 'bld-unit-name', u.title);
      const qSpec = quotaForUnit(u);
      const badgeText = qSpec
        ? ('حصة الجدول: ' + AR(qSpec.questions) + ' · متاح ' + AR(u.itemCount))
        : (AR(u.itemCount) + ' سؤال');
      const badge = el('span', 'bld-unit-count', badgeText);
      lbl.append(cb, txt, badge);
      frag.append(lbl);
    });
    unitsListEl.replaceChildren(frag);
  }

  // ---------- Refresh OMR SVG links ----------
  function refreshOmrLinks() {
    if (!assembled || !assembled.items.length) {
      omrLinksEl.replaceChildren();
      return;
    }
    const qCount = assembled.items.length;
    const fCount = Math.max(1, Math.min(4, Number(formsEl.value) || 1));
    const title = currentTitle();
    const school = String(schoolEl.value || '').trim();
    const frag = document.createDocumentFragment();

    for (let i = 0; i < fCount; i++) {
      const formCode = FORM_LABELS[i] || 'أ';
      const qs = new URLSearchParams({
        questions: String(qCount),
        form: formCode,
        title,
      });
      if (school) qs.set('school', school);
      const a = el('a', 'bld-omr-chip', fCount > 1 ? ('نموذج ' + formCode + ' (SVG)') : 'فتح ورقة التظليل (SVG)');
      a.href = '/api/wisaa/omr/sheet.svg?' + qs.toString();
      a.target = '_blank';
      a.rel = 'noopener';
      frag.append(a);
    }
    omrLinksEl.replaceChildren(frag);
  }

  // ---------- Render Assembled Questions Preview (ZERO ANSWER KEYS) ----------
  function recomputeSkillsFromItems(items) {
    const map = new Map();
    items.forEach(it => {
      if (it.s) map.set(it.s, (map.get(it.s) || 0) + 1);
    });
    return [...map.entries()]
      .map(([skill, count]) => ({skill, count}))
      .sort((a, b) => b.count - a.count || a.skill.localeCompare(b.skill, 'ar'));
  }

  function renderAssembledView() {
    if (!assembled) return;
    const items = assembled.items || [];

    if (assembled.gapAr) {
      setStatus(gapBoxEl, 'warn', assembled.gapAr);
    } else {
      setStatus(gapBoxEl, '', '');
    }

    if (!items.length) {
      exportBarEl.hidden = true;
      summaryCardEl.hidden = true;
      reshuffleBtn.disabled = true;
      const empty = el('div', 'wisaa-empty bld-empty-state');
      empty.append(
        el('strong', '', 'لم يُجمّع أي سؤال لهذا النطاق'),
        el('p', '', 'جرّب اختيار نطاق متاح في البنك من الشرائح الجانبية أو حدّد وحدة واحدة على الأقل.')
      );
      const createLink = el('a', 'wisaa-btn wisaa-btn--primary bp-btn-sm', 'أنشئ اختبارك من معالج الإنشاء');
      createLink.href = '/wisaa/create';
      empty.append(createLink);
      questionsHostEl.replaceChildren(empty);
      return;
    }

    exportBarEl.hidden = false;
    summaryCardEl.hidden = false;
    reshuffleBtn.disabled = false;

    // KPIs
    const fCount = Math.max(1, Math.min(4, Number(formsEl.value) || 1));
    const totalMarks = Math.max(1, Number(marksEl.value) || items.length);
    const perQ = Math.round((totalMarks / items.length) * 100) / 100;
    const kpiData = [
      ['الأسئلة المُجمّعة', AR(items.length)],
      ['المتاح في النطاق', AR(assembled.availableCount)],
      ['عدد النماذج', AR(fCount)],
      ['الدرجة الكلية', fmtNum(totalMarks)],
      ['درجة السؤال', fmtNum(perQ)],
    ];
    kpisEl.replaceChildren(...kpiData.map(([label, val]) => {
      const pill = el('div', 'bp-kpi');
      pill.append(el('span', 'bp-kpi-label', label), el('strong', 'bp-kpi-val', val));
      return pill;
    }));

    // Skills pills (+ achieved Bloom distribution when Blueprint weights or Bloom classification exist)
    const skills = recomputeSkillsFromItems(items);
    const bloomLabels = [['remember', 'تذكر'], ['understand', 'فهم'], ['apply', 'تطبيق'], ['analyze', 'تحليل']];
    const bloomCounts = {remember: 0, understand: 0, apply: 0, analyze: 0};
    let hasBloom = false;
    for (const it of items) {
      if (it.bloom && Object.prototype.hasOwnProperty.call(bloomCounts, it.bloom)) {
        bloomCounts[it.bloom] += 1;
        hasBloom = true;
      }
    }
    const pillNodes = [];
    if (fCount > 1) {
      const rel = el('span', 'bld-skill-pill');
      rel.append(el('span', '', 'علاقة النماذج'), el('b', '', 'تبديل ترتيب (shuffled_copy) — ليس تكافؤًا مقاسًا'));
      pillNodes.push(rel);
    }
    if (Array.isArray(assembled.unitsSummary)) {
      for (const u of assembled.unitsSummary) {
        if (u.assignedMarks > 0) {
          const up = el('span', 'bld-skill-pill');
          up.append(el('span', '', u.unitAr), el('b', '', fmtNum(u.assignedMarks) + ' درجة'));
          pillNodes.push(up);
        }
      }
    }
    if (hasBloom && handoffBloom) {
      for (const [bk, bl] of bloomLabels) {
        if (bloomCounts[bk] > 0) {
          const bp = el('span', 'bld-skill-pill');
          bp.append(el('span', '', 'بلوم · ' + bl), el('b', '', AR(bloomCounts[bk])));
          pillNodes.push(bp);
        }
      }
    }
    for (const sk of skills) {
      const pill = el('span', 'bld-skill-pill');
      pill.append(el('span', '', sk.skill), el('b', '', AR(sk.count)));
      pillNodes.push(pill);
    }
    if (pillNodes.length) {
      skillsWrapEl.hidden = false;
      skillsBarEl.replaceChildren(...pillNodes);
    } else {
      skillsWrapEl.hidden = true;
      skillsBarEl.replaceChildren();
    }

    refreshOmrLinks();

    // Questions list (strictly NO answer keys!)
    const frag = document.createDocumentFragment();
    let lastPassageId = null;

    items.forEach((item, idx) => {
      if (item.p && item.p !== lastPassageId && assembled.passages && assembled.passages[item.p]) {
        const ps = assembled.passages[item.p];
        const pCard = el('aside', 'bld-passage-card');
        pCard.append(
          el('div', 'bld-passage-tag', 'نص الفهم المقروء'),
          el('h3', 'bld-passage-title', ps.title || 'نص قرائي'),
          el('p', 'bld-passage-text', ps.text || '')
        );
        frag.append(pCard);
      }
      lastPassageId = item.p || null;

      const qCard = el('article', 'bld-q-card');
      const head = el('div', 'bld-q-head');
      const meta = el('div', 'bld-q-meta');
      meta.append(el('span', 'bld-q-num', 'س ' + AR(idx + 1)));
      if (item.unitAr) meta.append(el('span', 'bld-q-tag', item.unitAr));
      if (item.s) meta.append(el('span', 'bld-q-tag bld-q-tag--skill', item.s));

      const rmBtn = el('button', 'wisaa-btn wisaa-btn--ghost bp-btn-sm bld-q-remove', 'استبعاد');
      rmBtn.type = 'button';
      rmBtn.setAttribute('aria-label', 'استبعاد السؤال رقم ' + AR(idx + 1));
      rmBtn.addEventListener('click', () => {
        assembled.items = assembled.items.filter(x => x.id !== item.id);
        assembled.selectedIds = assembled.items.map(x => x.id);
        setStatus(actionStatusEl, '', '');
        renderAssembledView();
      });

      head.append(meta, rmBtn);
      qCard.append(head);
      qCard.append(el('p', 'bld-q-stem', item.q));

      const imgSrc = safeLocalImg(item.img);
      if (imgSrc) {
        const fig = el('figure', 'bld-q-fig');
        const img = el('img');
        img.src = imgSrc;
        img.alt = item.alt || 'شكل توضيحي للسؤال';
        img.loading = 'lazy';
        fig.append(img);
        qCard.append(fig);
      }

      const optsList = el('ol', 'bld-q-options');
      (item.o || []).forEach((optText, oi) => {
        const li = el('li', 'bld-q-opt');
        li.append(
          el('span', 'bld-q-letter', LETTERS[oi] || AR(oi + 1)),
          el('span', 'bld-q-opt-text', optText)
        );
        optsList.append(li);
      });
      qCard.append(optsList);
      frag.append(qCard);
    });

    questionsHostEl.replaceChildren(frag);
  }

  // ---------- Assemble API call ----------
  async function assembleNow(bumpSeed) {
    if (facets) {
      const availUnits = (facets.units || []).filter(u => u.gradeId === gradeEl.value && u.subject === subjectEl.value);
      if (availUnits.length > 0 && selectedUnitIds.size === 0) {
        setStatus(gapBoxEl, 'warn', 'حدّد وحدة واحدة على الأقل (أو اضغط «تحديد الكل») قبل التجميع.');
        return;
      }
    }
    if (bumpSeed) currentSeed += 1;
    assembleBtn.disabled = true;
    reshuffleBtn.disabled = true;
    setStatus(actionStatusEl, '', '');

    const loadingBox = el('div', 'wisaa-empty bld-empty-state');
    loadingBox.append(el('strong', '', 'جارٍ تجميع الأسئلة من البنك…'));
    questionsHostEl.replaceChildren(loadingBox);

    try {
      const payload = {
        stage: stageEl.value,
        gradeId: gradeEl.value,
        subject: subjectEl.value,
        track: trackEl.value,
        examType: examTypeEl.value,
        unitIds: [...selectedUnitIds],
        count: Math.max(1, Math.min(60, Math.round(Number(countEl.value) || 20))),
        forms: Math.max(1, Math.min(4, Math.round(Number(formsEl.value) || 1))),
        seed: currentSeed,
        title: String(titleEl.value || '').trim(),
        ...(handoffQuotas.length ? {unitQuotas: handoffQuotas} : {}),
        ...(handoffBloom ? {bloom: handoffBloom} : {}),
      };
      const r = await fetch('/api/wisaa/builder/assemble', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json', Accept: 'application/json'},
        body: JSON.stringify(payload),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        setStatus(gapBoxEl, 'warn', d.messageAr || 'تعذر تجميع الأسئلة الآن. أعد المحاولة.');
        questionsHostEl.replaceChildren();
        return;
      }
      assembled = d;
      if (!String(titleEl.value || '').trim() && d.title) {
        titleEl.value = d.title;
      }
      renderAssembledView();
    } catch {
      setStatus(gapBoxEl, 'warn', 'تعذر الاتصال بالخادم أثناء تجميع الأسئلة. تحقق من الشبكة.');
    } finally {
      assembleBtn.disabled = false;
      reshuffleBtn.disabled = !(assembled && assembled.items && assembled.items.length > 0);
    }
  }

  // ---------- Export: Sheet Word (.docx) (public, no keys) ----------
  async function downloadDocxEndpoint(endpoint, fallbackFilename, triggerBtn, isTeacherKey) {
    if (!assembled || !assembled.selectedIds || !assembled.selectedIds.length) return;
    triggerBtn.disabled = true;
    setStatus(actionStatusEl, '', isTeacherKey ? 'جارٍ تجهيز مفتاح الإجابة (Word)…' : 'جارٍ تجهيز ورقة الأسئلة (Word)…');
    try {
      const headers = {'Content-Type': 'application/json'};
      const hdrMode = (hdrEl && hdrEl.value) || 'saudi';
      const isSaudi = hdrMode === 'saudi';
      const totalMarks = Math.max(1, Math.min(200, round2(Number(marksEl.value) || assembled.selectedIds.length)));
      const ptsInfo = distributeItemPoints(assembled.items || [], totalMarks);
      const durationText = String(durationEl?.value || '').trim() || '٤٥ دقيقة';
      const durationMinutes = parseDurationMinutes(durationText, 45);
      const body = {
        title: currentTitle(),
        subtitle: currentSubtitle(),
        school: String(schoolEl.value || '').trim(),
        teacher: String(teacherEl.value || '').trim(),
        hdr: hdrMode,
        header: hdrMode,
        term: (termEl && termEl.value) || '',
        year: '',
        duration: durationText,
        durationMinutes,
        ministry: false,
        border: isSaudi,
        sigTable: isSaudi,
        basmala: isSaudi,
        forms: Math.max(1, Math.min(4, Number(formsEl.value) || 1)),
        totalMarks,
        itemPoints: ptsInfo.byId,
        perItemPoints: ptsInfo.list,
        seed: assembled.seed || currentSeed,
        itemIds: assembled.selectedIds,
      };
      const r = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify(body),
      });
      if (r.status === 401 || r.status === 403) {
        const d = await r.json().catch(() => ({}));
        showSignInPrompt(actionStatusEl, d.messageAr || 'تنزيل مفتاح الإجابة متاح للمعلم بعد تسجيل الدخول فقط.');
        return;
      }
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        setStatus(actionStatusEl, 'warn', d.messageAr || 'تعذر تجهيز ملف Word. أعد المحاولة.');
        return;
      }
      const blob = await r.blob();
      const cd = r.headers.get('Content-Disposition') || '';
      const filename = (/filename="([^"]+)"/.exec(cd) || [])[1] || fallbackFilename;
      const url = URL.createObjectURL(blob);
      const a = el('a');
      a.href = url;
      a.download = filename;
      document.body.append(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
      setStatus(actionStatusEl, 'ok', 'تم تنزيل الملف (' + filename + ') بنجاح ✓');
    } catch {
      setStatus(actionStatusEl, 'warn', 'تعذر الاتصال بالخادم أثناء تجهيز ملف Word.');
    } finally {
      triggerBtn.disabled = false;
    }
  }

  // ---------- Save as Student-Link Assessment (Teacher-gated + CSRF + X-Wisaa-School) ----------
  async function saveAsStudentAssessment(retried) {
    if (!assembled || !assembled.selectedIds || !assembled.selectedIds.length) return;
    if (saveAsmBtn.disabled && !retried) return;
    saveAsmBtn.disabled = true;
    setStatus(actionStatusEl, '', 'جارٍ حفظ الاختبار وتوليد رابط الطلاب…');
    try {
      const sess = await checkSession();
      if (!sess) {
        showSignInPrompt(actionStatusEl, 'حفظ الاختبار وإصدار رابط مباشر للطلاب يتطلب تسجيل الدخول بحساب معلم.');
        return;
      }
      const csrf = await fetchCsrf();
      const headers = {'Content-Type': 'application/json', Accept: 'application/json'};
      if (csrf) headers['X-CSRF-Token'] = csrf;
      const sel = selectedSchool();
      if (sel) headers['X-Wisaa-School'] = sel;

      const totalMarks = Math.max(1, Math.min(200, round2(Number(marksEl.value) || assembled.selectedIds.length)));
      const ptsInfo = distributeItemPoints(assembled.items || [], totalMarks);
      const durationMinutes = parseDurationMinutes(durationEl ? durationEl.value : '', 45);

      const payload = {
        title: currentTitle(),
        gradeId: gradeEl.value,
        subject: subjectEl.value,
        forms: Math.max(1, Math.min(4, Number(formsEl.value) || 1)),
        totalMarks,
        durationMinutes,
        itemPoints: ptsInfo.byId,
        perItemPoints: ptsInfo.list,
        seed: assembled.seed || currentSeed,
        itemIds: assembled.selectedIds,
      };

      const r = await fetch('/api/wisaa/builder/save-assessment', {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify(payload),
      });
      const d = await r.json().catch(() => ({}));

      if (r.status === 403 && !retried && sel && d.error === 'school_access_required') {
        try { localStorage.removeItem(SCOPE_KEY); } catch { /* ignore */ }
        return await saveAsStudentAssessment(true);
      }
      if (r.status === 403 && !retried && d.error === 'csrf_rejected') {
        csrfCache = null;
        return await saveAsStudentAssessment(true);
      }
      if (r.status === 401) {
        csrfCache = null;
        showSignInPrompt(actionStatusEl, d.messageAr || 'حفظ الاختبار يتطلب تسجيل الدخول بحساب معلم.');
        return;
      }
      if (!r.ok || !d.assessment) {
        setStatus(actionStatusEl, 'warn', d.messageAr || 'تعذر حفظ الاختبار الآن. أعد المحاولة.');
        return;
      }

      const asm = d.assessment;
      const studentPath = asm.examHref || ('/wisaa/exam?code=' + encodeURIComponent(asm.shareCode));
      const fullUrl = location.origin + studentPath;
      const actions = el('div', 'bp-saved-actions');

      const codeBadge = el('span', 'bld-share-code', 'رمز الطلاب: ' + asm.shareCode);
      const openLink = el('a', 'wisaa-btn wisaa-btn--primary bp-btn-sm', 'افتح صفحة اختبار الطالب');
      openLink.href = studentPath;

      const copyBtn = el('button', 'wisaa-btn wisaa-btn--secondary bp-btn-sm', 'نسخ رابط الطلاب');
      copyBtn.type = 'button';
      copyBtn.addEventListener('click', async () => {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(fullUrl);
            copyBtn.textContent = 'تم النسخ ✓';
          }
        } catch {
          copyBtn.textContent = fullUrl;
        }
      });

      const studioLink = el('a', 'wisaa-btn wisaa-btn--ghost bp-btn-sm', 'متابعة التسليمات في الاستوديو');
      studioLink.href = '/wisaa/studio';

      actions.append(codeBadge, openLink, copyBtn, studioLink);
      setStatus(
        actionStatusEl,
        'ok',
        'تم حفظ الاختبار «' + asm.title + '» بنجاح (' + AR(asm.formCount) + ' نماذج · ' + AR(asm.questionCount) + ' سؤالًا) وأصبح جاهزًا لدخول الطلاب:',
        [actions]
      );
    } catch {
      setStatus(actionStatusEl, 'warn', 'تعذر الاتصال بالخادم أثناء حفظ الاختبار.');
    } finally {
      if (!retried) saveAsmBtn.disabled = false;
    }
  }

  // ---------- Event Bindings ----------
  function clearHandoffState() {
    handoffQuotas = [];
    handoffBloom = null;
    setStatus(handoffBannerEl, '', '');
  }

  stageEl.addEventListener('change', () => {
    clearHandoffState();
    const st = stageEl.value;
    const curOpt = gradeEl.selectedOptions[0];
    if (!curOpt || curOpt.dataset.stage !== st) {
      const firstInStage = gradeEl.querySelector('option[data-stage="' + st + '"]');
      if (firstInStage) gradeEl.value = firstInStage.value;
    }
    updateSubjectCountsForGrade();
    renderUnitCheckboxes(true);
    renderQuickScopes();
  });

  gradeEl.addEventListener('change', () => {
    clearHandoffState();
    const opt = gradeEl.selectedOptions[0];
    if (opt && opt.dataset.stage) stageEl.value = opt.dataset.stage;
    updateSubjectCountsForGrade();
    renderUnitCheckboxes(true);
    renderQuickScopes();
  });

  subjectEl.addEventListener('change', () => {
    clearHandoffState();
    renderUnitCheckboxes(true);
    renderQuickScopes();
  });

  $('bld-units-all').addEventListener('click', () => {
    if (!facets) return;
    const matched = (facets.units || []).filter(u => u.gradeId === gradeEl.value && u.subject === subjectEl.value);
    selectedUnitIds = new Set(matched.map(u => u.id));
    renderUnitCheckboxes(false);
  });

  $('bld-units-none').addEventListener('click', () => {
    selectedUnitIds = new Set();
    renderUnitCheckboxes(false);
  });

  [formsEl, titleEl, schoolEl, marksEl].forEach(inp => {
    inp.addEventListener('input', () => {
      if (assembled && assembled.items && assembled.items.length) {
        renderAssembledView();
      }
    });
    inp.addEventListener('change', () => {
      if (assembled && assembled.items && assembled.items.length) {
        renderAssembledView();
      }
    });
  });

  assembleBtn.addEventListener('click', () => assembleNow(false));
  reshuffleBtn.addEventListener('click', () => assembleNow(true));

  sheetDocxBtn.addEventListener('click', () =>
    downloadDocxEndpoint('/api/wisaa/builder/sheet.docx', 'wisaa-assembled-sheet.docx', sheetDocxBtn, false));

  if (printBtn) {
    const FORM_LETTERS = ['أ', 'ب', 'ج', 'د'];
    const POSITIONAL_OPT_RE = /جميع\s+ما\s+سبق|كل\s+ما\s+سبق|لا\s+شيء\s+مما\s+سبق|ما\s+ذُ?كر|أ\s*و\s*ب|ب\s*و\s*ج|all\s+of\s+the\s+above|none\s+of\s+the\s+above/i;
    function mulberry32(seed) {
      let a = seed >>> 0;
      return () => {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    function shuffleList(arr, rand) {
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    }
    function buildPrintFormItems(items, formIdx, baseSeed) {
      if (formIdx === 0) return items;
      const rand = mulberry32((Number(baseSeed) || 1) + formIdx * 7919);
      // Group consecutive items sharing a passage so passage clusters stay intact across forms.
      const blocks = [];
      for (const it of items) {
        if (it.p && blocks.length && blocks[blocks.length - 1].p === it.p) blocks[blocks.length - 1].items.push(it);
        else blocks.push({p: it.p || '', items: [it]});
      }
      const orderedBlocks = shuffleList(blocks, rand);
      const out = [];
      for (const b of orderedBlocks) {
        for (const it of b.items) {
          const opts = Array.isArray(it.o) ? it.o : [];
          const canShuffleOpts = opts.length >= 2 && !opts.some(t => POSITIONAL_OPT_RE.test(String(t || '')));
          out.push({...it, o: canShuffleOpts ? shuffleList(opts, rand) : opts.slice()});
        }
      }
      return out;
    }
    printBtn.addEventListener('click', () => {
      if (!assembled || !assembled.items || !assembled.items.length) return;
      const hdrMode = (hdrEl && hdrEl.value) || 'saudi';
      const isSaudi = hdrMode === 'saudi';
      const fCount = Math.max(1, Math.min(4, Number(formsEl.value) || 1));
      const totalMarks = Math.max(1, Math.min(200, round2(Number(marksEl.value) || assembled.items.length)));
      const ptsInfo = distributeItemPoints(assembled.items, totalMarks);
      const durationText = String(durationEl?.value || '').trim() || '٤٥ دقيقة';
      const sheets = [];
      for (let fi = 0; fi < fCount; fi++) {
        const formItems = buildPrintFormItems(assembled.items, fi, assembled.seed || currentSeed);
        sheets.push({
          title: currentTitle(),
          gradeLabel: selectedOptionLabel(gradeEl),
          subjectLabel: selectedOptionLabel(subjectEl),
          termLabel: (termEl && termEl.value) || 'الفصل الدراسي الأول',
          formLabel: 'النموذج (' + (FORM_LETTERS[fi] || AR(fi + 1)) + ')',
          items: formItems.map(it => ({
            id: it.id,
            type: 'mcq',
            stem: it.q,
            options: (it.o || []).map((t, oi) => ({id: 'opt_' + (oi + 1), text: t})),
            ...(ptsInfo.byId[it.id] != null ? {points: ptsInfo.byId[it.id]} : {}),
            ...(it.p && assembled.passages && assembled.passages[it.p] ? {passage: (assembled.passages[it.p].title ? assembled.passages[it.p].title + '\n' : '') + (assembled.passages[it.p].text || '')} : {}),
            ...(it.img ? {media: {type: 'image', src: it.img, alt: it.alt || ''}} : {}),
          })),
        });
      }
      const payload = {
        sheets,
        opts: {
          hdr: hdrMode,
          header: hdrMode,
          tpl: 'exam',
          template: 'exam',
          school: String(schoolEl.value || '').trim(),
          schoolName: String(schoolEl.value || '').trim(),
          teacher: String(teacherEl.value || '').trim(),
          term: (termEl && termEl.value) || '',
          year: '',
          duration: durationText,
          ministry: false,
          border: isSaudi,
          sigTable: isSaudi,
          basmala: isSaudi,
          student: true,
          studentInfo: true,
          grades: true,
          gradeTable: true,
          total: totalMarks,
          forms: fCount,
          showFormBadge: fCount > 1,
          digits: 'ar',
          color: isSaudi ? 'bw' : 'teal',
        },
        withKey: false,
        keyOnly: false,
        at: Date.now(),
      };
      const w = window.open('about:blank', '_blank');
      // The print tab consumes exactly one student job, never an inherited key.
      const key = 'wisaa_create_print_v1';
      try { localStorage.removeItem(key); } catch {}
      try { sessionStorage.removeItem(key); } catch {}
      let storage;
      try {
        if (w && (w.closed || w.location.href !== 'about:blank')) throw new Error();
        const jobId = crypto.randomUUID();
        const json = JSON.stringify({...payload, jobId, version: jobId, role: 'student'});
        storage = w ? w.sessionStorage : sessionStorage;
        storage.removeItem(key);
        storage.setItem(key, json);
        if (storage.getItem(key) !== json) throw new Error();
        const url = '/wisaa/create/print#handoff=' + jobId;
        if (w) w.location.href = url;
        else location.href = url;
      } catch {
        try { if (storage) storage.removeItem(key); } catch {}
        if (w) w.close();
        setStatus(actionStatusEl, 'warn', 'تعذّر نقل ورقة الأسئلة الحالية. أبقِ الصفحة مفتوحة وتحقق من مساحة المتصفح ثم أعد المحاولة.');
      }
    });
  }

  keyDocxBtn.addEventListener('click', () =>
    downloadDocxEndpoint('/api/wisaa/builder/key.docx', 'wisaa-assembled-answer-key.docx', keyDocxBtn, true));

  saveAsmBtn.addEventListener('click', () => saveAsStudentAssessment(false));

  // ---------- Initial Hydration (always-200 public facets only) ----------
  async function init() {
    const sp = new URLSearchParams(location.search);
    const fromBlueprint = sp.has('grade') || sp.has('subject') || sp.has('total') || sp.has('title') || sp.has('quotas') || sp.has('bloom');
    // Parse Bloom weights from query string
    const bloomRaw = sp.get('bloom');
    if (bloomRaw) {
      const parts = bloomRaw.split(',').map(Number);
      if (parts.length === 4 && parts.every(n => Number.isFinite(n) && n >= 0)) {
        handoffBloom = {remember: parts[0], understand: parts[1], apply: parts[2], analyze: parts[3]};
      }
    }
    // Parse unit quotas from query string or sessionStorage backup
    const quotasRaw = sp.get('quotas');
    if (quotasRaw) {
      try {
        const parsed = JSON.parse(quotasRaw);
        if (Array.isArray(parsed)) handoffQuotas = parsed.slice(0, 30);
      } catch { /* ignore */ }
    }
    const durRaw = sp.get('duration');
    if (durRaw && durationEl) durationEl.value = durRaw.slice(0, 40);
    const formsRaw = Number(sp.get('forms'));
    if (formsEl && Number.isInteger(formsRaw) && formsRaw >= 1 && formsRaw <= 4) formsEl.value = String(formsRaw);
    if (fromBlueprint) {
      try {
        const st = JSON.parse(sessionStorage.getItem('wisaa_blueprint_handoff_v1') || 'null');
        if (st && Date.now() - Number(st.at) < 30 * 60 * 1000 && st.grade === gradeEl.value && st.subject === subjectEl.value) {
          if (!handoffQuotas.length && Array.isArray(st.quotas)) handoffQuotas = st.quotas.slice(0, 30);
          if (!handoffBloom && st.bloom) handoffBloom = st.bloom;
          if (!formsRaw && st.forms && formsEl && Number(st.forms) >= 1 && Number(st.forms) <= 4) formsEl.value = String(Math.round(Number(st.forms)));
          if (st.school && schoolEl && !schoolEl.value) schoolEl.value = st.school;
          if (st.teacher && teacherEl && !teacherEl.value) teacherEl.value = st.teacher;
          if (st.duration && durationEl && !durRaw) durationEl.value = String(st.duration).slice(0, 40);
        }
      } catch { /* ignore */ }
    }

    if (fromBlueprint) {
      const backLink = el('a', 'bp-link-btn', 'العودة لتعديل جدول المواصفات');
      backLink.href = '/wisaa/blueprint?' + new URLSearchParams({
        grade: gradeEl.value,
        subject: subjectEl.value,
        examType: examTypeEl.value,
      }).toString();
      const summaryBits = [AR(Number(countEl.value) || 20) + ' سؤالًا'];
      if (handoffQuotas.length) summaryBits.push(AR(handoffQuotas.length) + ' وحدات بأوزانها');
      if (handoffBloom) {
        summaryBits.push('بلوم: تذكر ' + AR(handoffBloom.remember) + '٪ · فهم ' + AR(handoffBloom.understand) + '٪ · تطبيق ' + AR(handoffBloom.apply) + '٪ · تحليل ' + AR(handoffBloom.analyze) + '٪');
      }
      setStatus(
        handoffBannerEl,
        'ok',
        'تم استلام إعدادات الاختبار من جدول المواصفات تلقائيًا (' + summaryBits.join(' · ') + '). يمكنك التعديل أو التجميع مباشرة.',
        [backLink]
      );
    }

    try {
      const r = await fetch('/api/wisaa/blueprint/facets', {
        credentials: 'same-origin',
        headers: {Accept: 'application/json'},
      });
      if (!r.ok) throw new Error('facets_load_error');
      facets = await r.json();
      if (facets.bankNoteAr && bankNoteEl) bankNoteEl.textContent = facets.bankNoteAr;
      enrichSelectLabels();
      renderUnitCheckboxes(true);
      renderQuickScopes();

      // If arriving from blueprint handoff and this scope has ready items, auto-assemble immediately.
      const matched = (facets.units || []).filter(u => u.gradeId === gradeEl.value && u.subject === subjectEl.value);
      if (fromBlueprint && matched.length) {
        await assembleNow(false);
      }
    } catch {
      unitsListEl.replaceChildren(el('p', 'bp-hint', 'تعذر تحميل بيانات البنك الآن. أعد تحديث الصفحة.'));
    }
  }

  init();
})();
