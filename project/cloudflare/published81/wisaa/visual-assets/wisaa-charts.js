// Wisa'a (وِساع) Executive Inline SVG Analytics & Class-Snapshot Visualizers.
// Served from /assets/wisaa-visuals/wisaa-charts.js (0 B in worker.js).
// Strict CSP 'self': pure createElement / createElementNS / textContent — zero innerHTML.
(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

  function arNum(val) {
    if (val === null || val === undefined || val === '') return '—';
    return String(val).replace(/\d/g, d => AR_DIGITS[Number(d)]);
  }

  function clampPct(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(100, v));
  }

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of children.flat()) {
      if (c !== null && c !== undefined && c !== false) {
        node.append(c instanceof Node ? c : document.createTextNode(String(c)));
      }
    }
    return node;
  }

  function svgEl(tag, attrs, ...children) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      node.setAttribute(k, String(v));
    }
    for (const c of children.flat()) {
      if (c !== null && c !== undefined && c !== false) {
        node.append(c instanceof Node ? c : document.createTextNode(String(c)));
      }
    }
    return node;
  }

  function toast(msg, tone = 'info') {
    if (window.WisaaUI && typeof window.WisaaUI.toast === 'function') {
      window.WisaaUI.toast(msg, tone);
    }
  }

  async function copyLines(text, okMsg) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        toast(okMsg, 'ok');
        return true;
      }
    } catch {}
    try {
      const ta = el('textarea', {
        class: 'wisaa-sr-only',
        'aria-hidden': 'true',
        tabindex: '-1',
      });
      ta.value = text;
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) {
        toast(okMsg, 'ok');
        return true;
      }
    } catch {}
    toast('تعذّر النسخ التلقائي؛ انسخ القائمة يدويًا.', 'warn');
    return false;
  }

  function reduceMotion() {
    try {
      if (document.documentElement.getAttribute('data-reading-calm') === 'true') return true;
      return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  }

  const PALETTE_LIGHT = {
    mastery: '#059669',
    practice: '#d97706',
    ochre: '#d97706',
    crimson: '#B91C1C',
    slate: '#64748B',
    ink: '#0a1628',
    mute: '#47525C',
  };
  const PALETTE_DARK = {
    mastery: '#34D399',
    practice: '#F59E0B',
    ochre: '#F59E0B',
    crimson: '#F87171',
    slate: '#9BA3AE',
    ink: '#f8fafc',
    mute: '#9BA3AE',
  };

  function chartPalette() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? PALETTE_DARK : PALETTE_LIGHT;
  }

  function syncMountedChartThemes() {
    const pal = chartPalette();
    document.querySelectorAll('[data-wchart-stroke]').forEach(n => {
      const k = n.getAttribute('data-wchart-stroke');
      if (k && pal[k]) n.setAttribute('stroke', pal[k]);
    });
    document.querySelectorAll('[data-wchart-fill]').forEach(n => {
      const k = n.getAttribute('data-wchart-fill');
      if (k && pal[k]) n.setAttribute('fill', pal[k]);
    });
    document.querySelectorAll('[data-wchart-bg]').forEach(n => {
      const k = n.getAttribute('data-wchart-bg');
      if (k && pal[k]) n.style.backgroundColor = pal[k];
    });
  }
  document.addEventListener('wisaa:theme', syncMountedChartThemes);

  function toNodeTarget(container) {
    return typeof container === 'string' ? document.getElementById(container) : container;
  }

  /**
   * 4-segment animated SVG donut ring (mastery / practice / support / absent)
   * Note: mastery % in center strictly uses graded denominator (absent is isolated).
   */
  function renderMasteryDonut(container, data = {}) {
    const host = toNodeTarget(container);
    if (!host) return null;

    const pal = chartPalette();
    const mastery = Math.max(0, Number(data.mastery) || 0);
    const practice = Math.max(0, Number(data.practice) || 0);
    const support = Math.max(0, Number(data.support) || 0);
    const absent = Math.max(0, Number(data.absent) || 0);
    const otherExcluded = Math.max(0, Number(data.otherExcluded) || 0);
    const unclassified = Math.max(0, Number(data.unclassified) || 0);
    const classifiedTotal = mastery + practice + support;
    const gradedTotal = data.gradedTotal !== undefined ? Math.max(0, Number(data.gradedTotal) || 0) : classifiedTotal;
    const allTotal = classifiedTotal + absent + otherExcluded + unclassified;
    const canCompute = data.canComputeMastery !== false && gradedTotal > 0 && classifiedTotal === gradedTotal;
    const masteryPct = canCompute ? Math.round((mastery / gradedTotal) * 10000) / 100 : null;
    const supportCutoff = Number(data.supportCutoffPct) || 60, excellenceCutoff = Number(data.excellenceCutoffPct) || 85;

    const r = 64;
    const cx = 90;
    const cy = 90;
    const circ = 2 * Math.PI * r;

    const segments = [
      { key: 'mastery', role: 'mastery', label: 'إتقان وتفوق (' + arNum(excellenceCutoff) + '٪ فأعلى)', count: mastery, color: pal.mastery },
      { key: 'practice', role: 'practice', label: 'ممارسة وتثبيت (' + arNum(supportCutoff) + '٪ إلى أقل من ' + arNum(excellenceCutoff) + '٪)', count: practice, color: pal.practice },
      { key: 'support', role: 'crimson', label: 'دعم علاجي (أقل من ' + arNum(supportCutoff) + '٪)', count: support, color: pal.crimson },
      { key: 'absent', role: 'slate', label: 'غائب / لم يُرصد', count: absent, color: pal.slate },
      ...(otherExcluded ? [{key: 'excluded', role: 'ochre', label: 'حالات أخرى مستبعدة أو مكررة', count: otherExcluded, color: pal.ochre}] : []),
      ...(unclassified ? [{key: 'unclassified', role: 'slate', label: 'درجات بلا عظمى مؤكدة', count: unclassified, color: pal.slate}] : []),
    ];

    const svg = svgEl('svg', {
      viewBox: '0 0 180 180',
      width: '180',
      height: '180',
      role: 'img',
      'aria-label': canCompute ? 'نسبة الإتقان ' + arNum(masteryPct) + '٪: ' + arNum(mastery) + ' من ' + arNum(gradedTotal) + ' درجات مرصودة' : 'نسبة الإتقان غير متاحة',
      'data-mastery-percent': masteryPct === null ? 'unknown' : String(masteryPct),
      'data-graded-count': String(gradedTotal),
      class: 'wchart-donut-svg',
    });

    svg.append(svgEl('circle', {
      cx, cy, r,
      fill: 'none',
      stroke: 'var(--wf-line, rgba(148,163,184,0.22))',
      'stroke-width': '18',
    }));

    const ringGroup = svgEl('g', { transform: 'rotate(-90 90 90)' });
    let accOffset = 0;
    const circlesToAnimate = [];
    if (allTotal > 0) {
      for (const seg of segments) {
        if (seg.count <= 0) continue;
        const frac = seg.count / allTotal;
        const len = Math.max(2, frac * circ);
        const gap = segments.filter(s => s.count > 0).length > 1 ? 2.5 : 0;
        const dashLen = Math.max(1, len - gap);
        const c = svgEl('circle', {
          cx, cy, r,
          fill: 'none',
          stroke: seg.color,
          'data-wchart-stroke': seg.role,
          'stroke-width': '18',
          'stroke-linecap': 'butt',
          'stroke-dasharray': (reduceMotion() ? dashLen.toFixed(2) : '0') + ' ' + circ.toFixed(2),
          'stroke-dashoffset': (-accOffset).toFixed(2),
        });
        const tip = svgEl('title', {}, seg.label + ': ' + arNum(seg.count));
        c.append(tip);
        ringGroup.append(c);
        circlesToAnimate.push({ node: c, dashLen });
        accOffset += len;
      }
    }
    svg.append(ringGroup);

    svg.append(
      svgEl('text', {
        x: cx, y: cy - 4,
        'text-anchor': 'middle',
        fill: 'var(--wf-ink, ' + pal.ink + ')',
        'font-size': '26',
        'font-weight': '700',
      }, canCompute ? arNum(masteryPct) + '٪' : '—'),
      svgEl('text', {
        x: cx, y: cy + 18,
        'text-anchor': 'middle',
        fill: 'var(--wf-mute, ' + pal.mute + ')',
        'font-size': '11.5',
        'font-weight': '700',
      }, canCompute ? 'نسبة الإتقان' : gradedTotal > 0 ? 'العظمى غير مؤكدة' : 'بلا درجات بعد')
    );

    if (!reduceMotion() && circlesToAnimate.length) {
      requestAnimationFrame(() => {
        for (const item of circlesToAnimate) {
          item.node.style.transition = 'stroke-dasharray 520ms cubic-bezier(0.22, 1, 0.36, 1)';
          item.node.setAttribute('stroke-dasharray', item.dashLen.toFixed(2) + ' ' + circ.toFixed(2));
        }
      });
    }

    const legend = el('ul', { class: 'wchart-legend' },
      segments.map(seg => {
        const pct = allTotal > 0 ? Math.round((seg.count / allTotal) * 100) : 0;
        const dot = el('span', { class: 'wchart-dot', 'data-wchart-bg': seg.role, 'aria-hidden': 'true' });
        dot.style.backgroundColor = seg.color;
        return el('li', { class: 'wchart-legend-row' },
          dot,
          el('span', { class: 'wchart-legend-lbl' }, seg.label),
          el('strong', { class: 'wchart-legend-val' }, arNum(seg.count) + ' (' + arNum(pct) + '٪)')
        );
      })
    );

    const card = el('section', { class: 'wchart-card wchart-donut', 'aria-label': data.title || 'توزيع مستويات الإتقان' },
      el('div', { class: 'wchart-head' },
        el('h3', {}, data.title || 'توزيع مستويات الإتقان'),
        el('span', { class: 'wisaa-badge wisaa-badge--teal' }, data.badgeText || ('الدرجات المرصودة: ' + arNum(gradedTotal)))
      ),
      el('div', { class: 'wchart-donut-body' }, svg, legend),
      el('p', {class: 'wchart-denominator'}, 'الحلقة: جميع الصفوف (' + arNum(allTotal) + '). نسبة الإتقان: من الدرجات المرصودة فقط (' + arNum(gradedTotal) + ').')
    );

    host.replaceChildren(card);
    return card;
  }

  /**
   * 5-band SVG score distribution histogram (<50%, 50-59%, 60-74%, 75-84%, 85-100%).
   */
  function renderScoreHistogram(container, scores = [], opts = {}) {
    const host = toNodeTarget(container);
    if (!host) return null;

    const pal = chartPalette();
    const nums = (Array.isArray(scores) ? scores : [])
      .map(s => (typeof s === 'number' ? s : (s && typeof s === 'object' && s.percent !== null && s.percent !== undefined && s.percent !== '' && typeof s.percent !== 'boolean' ? Number(s.percent) : NaN)))
      .filter(v => Number.isFinite(v) && v >= 0 && v <= 100);

    const bands = [
      { key: 'b0', role: 'crimson', label: '٠–٤٩٪', full: 'أقل من ٥٠٪', count: 0, color: pal.crimson },
      { key: 'b1', role: 'ochre', label: '٥٠–٥٩٪', full: '٥٠٪ إلى ٥٩٪', count: 0, color: pal.ochre },
      { key: 'b2', role: 'slate', label: '٦٠–٧٤٪', full: '٦٠٪ إلى ٧٤٪', count: 0, color: pal.slate },
      { key: 'b3', role: 'practice', label: '٧٥–٨٤٪', full: '٧٥٪ إلى ٨٤٪', count: 0, color: pal.practice },
      { key: 'b4', role: 'mastery', label: '٨٥–١٠٠٪', full: '٨٥٪ إلى ١٠٠٪', count: 0, color: pal.mastery },
    ];
    const supportCutoff = Number(opts.supportCutoffPct) || 60, excellenceCutoff = Number(opts.excellenceCutoffPct) || 85;
    bands.forEach(b => { b.levels = new Set(); });
    for (const v of nums) {
      const band = bands[v < 50 ? 0 : v < 60 ? 1 : v < 75 ? 2 : v < 85 ? 3 : 4];
      band.count++;
      band.levels.add(v >= excellenceCutoff ? 'mastery' : v >= supportCutoff ? 'practice' : 'crimson');
    }
    // Use the same mastery semantics as the donut and cohort list. With
    // custom cutoffs, a percentage band can contain more than one level.
    bands.forEach(b => { b.role = b.levels.size === 1 ? [...b.levels][0] : 'slate'; b.color = pal[b.role]; });

    const maxCount = Math.max(1, ...bands.map(b => b.count));
    const W = 400;
    const H = 190;
    const padTop = 26;
    const padBottom = 34;
    const padX = 18;
    const plotH = H - padTop - padBottom;
    const colW = (W - padX * 2) / bands.length;
    const barW = Math.min(44, colW * 0.56);

    const svg = svgEl('svg', {
      viewBox: '0 0 ' + W + ' ' + H,
      role: 'img',
      'aria-label': 'توزيع الدرجات عبر خمس شرائح نسبية',
      class: 'wchart-hist-svg',
    });

    for (let g = 0; g <= 3; g++) {
      const y = padTop + (plotH * g) / 3;
      svg.append(svgEl('line', {
        x1: padX, y1: y.toFixed(1), x2: W - padX, y2: y.toFixed(1),
        stroke: 'var(--wf-line, rgba(148,163,184,0.22))',
        'stroke-dasharray': g === 3 ? '0' : '3 3',
      }));
    }

    bands.forEach((b, i) => {
      const cx = padX + colW * i + colW / 2;
      const barH = b.count > 0 ? Math.max(6, (b.count / maxCount) * plotH) : 2;
      const x = cx - barW / 2;
      const y = padTop + plotH - barH;
      const rect = svgEl('rect', {
        x: x.toFixed(1),
        y: y.toFixed(1),
        width: barW.toFixed(1),
        height: barH.toFixed(1),
        rx: '7',
        fill: b.count > 0 ? b.color : 'var(--wf-line, rgba(148,163,184,0.28))',
        'data-wchart-fill': b.count > 0 ? b.role : null,
      });
      rect.append(svgEl('title', {}, b.full + ': ' + arNum(b.count) + ' طالب' + (b.levels.size > 1 ? ' — مستويات إتقان مختلطة' : '')));
      svg.append(rect);
      svg.append(svgEl('text', {
        x: cx.toFixed(1),
        y: (y - 6).toFixed(1),
        'text-anchor': 'middle',
        fill: 'var(--wf-ink, ' + pal.ink + ')',
        'font-size': '12',
        'font-weight': '700',
      }, arNum(b.count)));
      svg.append(svgEl('text', {
        x: cx.toFixed(1),
        y: (H - 12).toFixed(1),
        'text-anchor': 'middle',
        fill: 'var(--wf-mute, ' + pal.mute + ')',
        'font-size': '11',
        'font-weight': '700',
      }, b.label));
    });

    const card = el('section', { class: 'wchart-card wchart-hist', 'aria-label': opts.title || 'توزيع الدرجات حسب الشرائح' },
      el('div', { class: 'wchart-head' },
        el('h3', {}, opts.title || 'توزيع الدرجات حسب الشرائح'),
        el('span', { class: 'wisaa-badge', 'data-histogram-count': String(nums.length) }, !nums.length && opts.gradedCount > 0 ? 'النسب غير متاحة' : 'عدد الدرجات: ' + arNum(nums.length))
      ),
      nums.length
        ? svg
        : el('p', { class: 'wisaa-muted' }, opts.emptyMessage || 'لا توجد نسب درجات صالحة لعرض توزيعها.')
    );
    if (bands.some(b => b.levels.size > 1)) card.append(el('p', {class:'wisaa-muted'}, 'العمود الرمادي يجمع مستويات إتقان مختلفة داخل الشريحة؛ لا يشمل الغائبين.'));

    host.replaceChildren(card);
    return card;
  }

  /**
   * Pre -> Post Delta improvement SVG visual card.
   */
  function renderDeltaGauge(container, data = {}) {
    const host = toNodeTarget(container);
    if (!host) return null;

    const beforeAvg = Number(data.beforeAvg ?? data.preMeanPercent);
    const afterAvg = Number(data.afterAvg ?? data.postMeanPercent);
    if (!Number.isFinite(beforeAvg) || !Number.isFinite(afterAvg)) return null;

    const delta = Math.round((afterAvg - beforeAvg) * 100) / 100;
    const isUp = delta >= 0;
    const bPct = clampPct(beforeAvg);
    const aPct = clampPct(afterAvg);
    const unitAr = data.unitAr || 'نقطة مئوية';

    const W = 360;
    const H = 88;
    const trackX = 64;
    const trackW = 240;

    const svg = svgEl('svg', {
      viewBox: '0 0 ' + W + ' ' + H,
      role: 'img',
      'aria-label': 'مقارنة القياس القبلي ' + arNum(beforeAvg) + '٪ والبعدي ' + arNum(afterAvg) + '٪',
      class: 'wchart-delta-svg',
    });

    const pal = chartPalette();
    const drawRow = (y, label, pct, fill, role) => {
      const w = Math.max(4, (pct / 100) * trackW);
      svg.append(
        svgEl('text', {
          x: trackX - 8, y: y + 14,
          'text-anchor': 'end',
          fill: 'var(--wf-mute, ' + pal.mute + ')',
          'font-size': '12',
          'font-weight': '700',
        }, label),
        svgEl('rect', {
          x: trackX, y, width: trackW, height: '18', rx: '9',
          fill: 'var(--wf-line, rgba(148,163,184,0.2))',
        }),
        svgEl('rect', {
          x: trackX, y, width: w.toFixed(1), height: '18', rx: '9', fill,
          'data-wchart-fill': role,
        }),
        svgEl('text', {
          x: trackX + trackW + 10, y: y + 14,
          'text-anchor': 'start',
          fill: 'var(--wf-ink, ' + pal.ink + ')',
          'font-size': '12.5',
          'font-weight': '700',
        }, arNum(Math.round(pct * 10) / 10) + '٪')
      );
    };

    drawRow(14, 'القبلي', bPct, pal.slate, 'slate');
    drawRow(50, 'البعدي', aPct, isUp ? pal.mastery : pal.crimson, isUp ? 'mastery' : 'crimson');

    const deltaText = (delta > 0 ? '+' : '') + arNum(delta) + ' ' + unitAr;
    const metaParts = [];
    if (Number.isFinite(Number(data.matchedCount))) metaParts.push('المشتركون: ' + arNum(data.matchedCount));
    if (Number.isFinite(Number(data.missingPostCount)) && Number(data.missingPostCount) > 0) {
      metaParts.push('غائب بعدي: ' + arNum(data.missingPostCount));
    }

    const card = el('section', { class: 'wchart-card wchart-delta' },
      el('div', { class: 'wchart-head' },
        el('h3', {}, data.title || 'مؤشر الأثر البعدي (Δ)'),
        el('span', { class: 'wisaa-badge ' + (isUp ? 'wisaa-badge--emerald' : 'wisaa-badge--amber') }, 'Δ ' + deltaText)
      ),
      svg,
      metaParts.length ? el('p', { class: 'wisaa-muted wchart-delta-meta' }, metaParts.join(' · ')) : null
    );

    host.replaceChildren(card);
    return card;
  }

  /**
   * Interactive Class-Snapshot chips + 1-click Copy Support List & Populate Certificates.
   */
  function renderClassSnapshot(container, groups = {}, opts = {}) {
    const host = toNodeTarget(container);
    if (!host) return null;

    const norm = list => (Array.isArray(list) ? list : [])
      .map(x => (typeof x === 'string' ? { name: x } : (x && x.name ? x : null)))
      .filter(Boolean);

    const excellence = norm(groups.excellence || groups.mastery);
    const practice = norm(groups.practice || groups.average);
    const support = norm(groups.support);
    const absent = norm(groups.absent);
    const excluded = norm(groups.excluded), unclassified = norm(groups.unclassified);
    const hasPercent = value => value !== null && value !== undefined && value !== '' && typeof value !== 'boolean' && Number.isFinite(Number(value));
    const supportCutoff = hasPercent(opts.supportCutoffPct) ? Number(opts.supportCutoffPct) : 60;
    const excellenceCutoff = hasPercent(opts.excellenceCutoffPct) ? Number(opts.excellenceCutoffPct) : 85;

    const makeGroup = (title, tone, list) => {
      if (!list.length) return null;
      return el('div', { class: 'wsnap-group wsnap-group--' + tone },
        el('div', { class: 'wsnap-group-head' },
          el('strong', {}, title),
          el('span', { class: 'wisaa-badge wisaa-badge--' + (tone === 'ok' ? 'emerald' : tone === 'low' ? 'amber' : 'teal') }, arNum(list.length))
        ),
        el('div', { class: 'wsnap-chips' },
          list.slice(0, 60).map(item => el('span', { class: 'wsnap-chip wsnap-chip--' + tone },
            item.name,
            item.statusLabel ? el('small', {}, ' — ' + item.statusLabel) : null,
            hasPercent(item.percent) ? el('small', {}, ' ' + arNum(Math.round(Number(item.percent))) + '٪') : null
          ))
        )
      );
    };

    const copySupportBtn = el('button', {
      type: 'button',
      class: 'wisaa-btn wisaa-btn-secondary',
      disabled: !support.length,
      onclick: async () => {
        if (typeof opts.onCopySupport === 'function' && opts.onCopySupport(support) === false) return;
        const lines = support.map((s, i) => (i + 1) + '. ' + s.name + (hasPercent(s.percent) ? ' (' + Math.round(Number(s.percent)) + '%)' : ''));
        const text = 'قائمة مجموعة الدعم العلاجي (' + support.length + '):\n' + lines.join('\n');
        await copyLines(text, 'نُسخت قائمة الدعم العلاجي (' + arNum(support.length) + ') إلى الحافظة.');
      },
    }, 'نسخ قائمة الدعم العلاجي (' + arNum(support.length) + ')');

    const certBtn = typeof opts.onSendCertificates === 'function'
      ? el('button', {
          type: 'button',
          class: 'wisaa-btn wisaa-btn-primary',
          disabled: !excellence.length,
          onclick: () => opts.onSendCertificates(excellence.map(x => x.name)),
        }, 'تعبئة المتفوقين في الشهادات (' + arNum(excellence.length) + ')')
      : null;

    const card = el('section', { class: 'wchart-card wchart-snapshot', 'aria-label': 'لقطة مجموعات الفصل' },
      el('div', { class: 'wchart-head' },
        el('h3', {}, opts.title || 'لقطة مجموعات الفصل السريعة'),
        el('span', { class: 'wisaa-muted' }, 'تصنيف فوري جاهز للتدخل والشهادات')
      ),
      el('div', { class: 'wsnap-groups' },
        makeGroup('متفوقون (إتقان ' + arNum(excellenceCutoff) + '٪ فأعلى)', 'ok', excellence),
        makeGroup('ممارسة وتثبيت (' + arNum(supportCutoff) + '٪ إلى أقل من ' + arNum(excellenceCutoff) + '٪)', 'mid', practice),
        makeGroup('دعم علاجي (أقل من ' + arNum(supportCutoff) + '٪)', 'low', support),
        makeGroup('غائب / لم يُرصد (معزول عن المتوسط)', 'abs', absent),
        makeGroup('حالات أخرى مستبعدة أو تحتاج مراجعة', 'abs', excluded),
        makeGroup('درجات لم تُصنّف — العظمى غير مؤكدة', 'abs', unclassified)
      ),
      el('div', { class: 'wsnap-actions' }, copySupportBtn, certBtn)
    );

    host.replaceChildren(card);
    return card;
  }

  /**
   * Convenience composite renderer: Mastery Donut + Score Histogram + optional Delta + Class Snapshot.
   */
  function renderAnalyticsSuite(container, payload = {}, opts = {}) {
    const host = toNodeTarget(container);
    if (!host) return null;

    const donutBox = el('div');
    const histBox = el('div');
    const snapBox = el('div');
    const deltaBox = payload.delta ? el('div') : null;

    renderMasteryDonut(donutBox, payload);
    renderScoreHistogram(histBox, payload.scores || [], {emptyMessage: payload.histogramEmptyMessage, gradedCount: payload.gradedTotal, supportCutoffPct: payload.supportCutoffPct, excellenceCutoffPct: payload.excellenceCutoffPct});
    if (deltaBox && payload.delta) renderDeltaGauge(deltaBox, payload.delta);

    const hasGroups = payload.groups && (
      (payload.groups.excellence || []).length ||
      (payload.groups.practice || []).length ||
      (payload.groups.support || []).length ||
      (payload.groups.absent || []).length || (payload.groups.excluded || []).length || (payload.groups.unclassified || []).length
    );
    if (hasGroups) {
      renderClassSnapshot(snapBox, payload.groups, {...opts, supportCutoffPct: payload.supportCutoffPct, excellenceCutoffPct: payload.excellenceCutoffPct});
    }

    const grid = el('div', { class: 'wchart-grid' },
      donutBox.firstChild,
      histBox.firstChild,
      deltaBox ? deltaBox.firstChild : null,
      hasGroups ? snapBox.firstChild : null
    );
    host.replaceChildren(grid);
    return grid;
  }

  window.WisaaCharts = Object.freeze({
    renderMasteryDonut,
    renderScoreHistogram,
    renderDeltaGauge,
    renderClassSnapshot,
    renderAnalyticsSuite,
    arNum,
  });
})();
