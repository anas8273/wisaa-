// Wisa'a 2026 Smart Admin Dashboard & Multi-Channel Auth UI (0 B in worker.js).
// Strict CSP 'self': pure createElement / createElementNS / textContent — zero innerHTML.
(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const AR = '٠١٢٣٤٥٦٧٨٩';
  const ar = v => String(v ?? '0').replace(/\d/g, d => AR[Number(d)]);
  const fmtDate = ms => { if (!ms) return '—'; try { return new Date(Number(ms)).toLocaleString('ar-SA', {dateStyle: 'medium', timeStyle: 'short'}); } catch { return '—'; } };

  function h(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'checked') n.checked = Boolean(v);
      else if (k === 'value') n.value = String(v);
      else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of kids.flat()) {
      if (c !== null && c !== undefined && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return n;
  }

  function svgEl(tag, attrs, ...kids) {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v !== null && v !== undefined && v !== false) n.setAttribute(k, String(v));
    }
    for (const c of kids.flat()) if (c) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return n;
  }

  const ERR_MAP = {
    admin_not_configured: 'لم يُضبط بريد مالك المنصة في إعدادات البيئة؛ لوحة الإدارة مغلقة افتراضيًا.',
    platform_admin_required: 'هذا الإجراء محصور بمالك المنصة المعتمد فقط.',
    account_suspended: 'تم إيقاف هذا الحساب مؤقتًا من إدارة المنصة.',
    identity_conflict: 'يوجد حساب مسجّل بهذا البريد الإلكتروني بالفعل. سجّل الدخول بطريقتك الأصلية أولًا ثم اربط طريقة الدخول بعد إثبات الملكية (ممنوع الدمج الصامت).',
    identity_belongs_to_other_account: 'هذه الهوية مرتبطة بحساب آخر؛ لا يُدمج أي حساب تلقائيًا دون إثبات ملكية.',
    username_taken: 'اسم المستخدم محجوز بالفعل؛ اختر اسمًا آخر.',
    weak_password: 'كلمة المرور يجب أن تتكون من ٨ أحرف على الأقل.',
    invalid_credentials: 'بيانات الدخول غير صحيحة.',
    account_temporarily_locked: 'تكررت المحاولات الخاطئة؛ انتظر ١٥ دقيقة ثم أعد المحاولة.',
    recovery_token_invalid_or_used: 'رمز الاسترداد غير صالح أو منتهي الصلاحية أو استُخدم مسبقًا (أحادي الاستخدام).',
    ownership_verification_failed: 'فشل إثبات ملكية الحساب؛ يجب تأكيد الربط من صاحب الحساب نفسه.',
    invalid_registration: 'تحقّق من الاسم (حرفان فأكثر) والبريد الإلكتروني أو اسم المستخدم الصالح.',
    invalid_bulk_request: 'اختر عنصرًا واحدًا على الأقل وإجراءً مسموحًا.',
    cannot_block_self: 'لا يمكن حظر حساب مالك المنصة النشط.',
    email_exists: 'البريد الإلكتروني مسجّل مسبقًا.',
    password_auth_disabled: 'الدخول بكلمة المرور متوقف مؤقتًا من إعدادات المنصة.',
  };

  const FLAG_META = {
    ai_generation_enabled: ['توليد الأسئلة بالذكاء الاصطناعي', 'تشغيل أو إيقاف مزوّد التوليد مع بقاء البنك والتأليف اليدوي.'],
    google_forms_enabled: ['تكامل Google Forms', 'تفعيل تصدير وإنشاء مسودات Google Forms من المحرر.'],
    ms_forms_enabled: ['تكامل Microsoft Forms', 'تفعيل إنشاء مسودات Microsoft Forms وتحليل نتائجها.'],
    community_submissions_enabled: ['مشاركات مكتبة المجتمع', 'السماح بإرسال موارد المعلمين لطابور مراجعة المجتمع.'],
    guest_mode_enabled: ['وضع الضيف دون حساب', 'تمكين التجربة الحرة وإنشاء مسودات دون إلزام بالتسجيل.'],
    password_auth_enabled: ['الدخول بالبريد/اسم المستخدم وكلمة المرور', 'تفعيل التسجيل والدخول المحلي بجانب Google OAuth.'],
    apple_sso_enabled: ['الدخول بحساب Apple / SSO', 'تفعيل دخول Apple عند توفر مفاتيح النشر في البيئة.'],
    maintenance_notice_ar: ['تنبيه الصيانة العام', 'عرض تنبيه تشغيلي هادئ للمستخدمين مع استمرار القراءة.'],
  };

  const ACTION_AR = {
    user_created: 'إضافة مستخدم', user_updated: 'تحديث مستخدم', user_blocked: 'حظر حساب', user_unblocked: 'إلغاء حظر حساب',
    users_bulk_block: 'حظر جماعي', users_bulk_unblock: 'فك حظر جماعي', users_bulk_revoke_sessions: 'إنهاء جلسات جماعي',
    school_created: 'إضافة مدرسة', school_updated: 'تحديث مدرسة', school_deleted: 'حذف مدرسة',
    schools_bulk_extend_plan: 'تمديد باقات مدارس جماعي', schools_bulk_deactivate_members: 'تعطيل عضويات مدارس جماعي',
    content_created: 'إنشاء محتوى', content_updated: 'تعديل محتوى', content_deleted: 'حذف محتوى',
    content_bulk_flag: 'إبلاغ جماعي للمحتوى', content_bulk_set_private: 'تحويل جماعي لخاص', content_bulk_delete: 'حذف جماعي للمحتوى',
    feature_flags_updated: 'تحديث مفاتيح الميزات', archive_right_revoked: 'سحب حقوق مورد أرشيف', archive_right_updated: 'تحديث حقوق أرشيف', archive_right_deleted: 'حذف قيد أرشيف',
    auth_register: 'تسجيل حساب محلي', auth_recovery_requested: 'طلب رمز استرداد أحادي', auth_recovery_redeemed: 'استرداد كلمة مرور وإبطال جلسات',
    auth_identity_linked: 'ربط طريقة دخول بإثبات ملكية', delegation_created: 'تفويض مراجعة اختبار', delegation_revoked: 'إلغاء تفويض مراجعة', delegation_decision: 'قرار مراجع مفوّض',
  };

  let csrfToken = '';
  async function loadCsrf() {
    if (csrfToken) return csrfToken;
    try {
      const r = await fetch('/api/classroom/me', {credentials: 'same-origin', cache: 'no-store'});
      if (r.ok) { const d = await r.json(); csrfToken = d.csrf || ''; }
    } catch {}
    return csrfToken;
  }

  async function req(url, {method = 'GET', body} = {}) {
    const headers = {Accept: 'application/json'};
    if (method !== 'GET') {
      headers['Content-Type'] = 'application/json';
      const tok = await loadCsrf();
      if (tok) headers['X-CSRF-Token'] = tok;
    }
    const r = await fetch(url, {method, credentials: 'same-origin', cache: 'no-store', headers, body: body !== undefined ? JSON.stringify(body) : undefined});
    let data = {};
    try { data = await r.json(); } catch {}
    if (!r.ok) {
      const msg = data.messageAr || ERR_MAP[data.error] || data.error || ('تعذّر إكمال الطلب (' + r.status + ')');
      return {ok: false, status: r.status, error: data.error, message: msg, data};
    }
    return {ok: true, status: r.status, data};
  }

  function downloadCsv(filename, headers, rows) {
    const esc = v => { let s = String(v ?? ''); if (/^[\t\r\n]|^\s*[=+\-@]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = '\uFEFF' + [headers, ...rows].map(r => r.map(esc).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
    a.download = filename;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  // ---------- Native <dialog> modal helper (Modern Web Guidance) ----------
  function openModal({title, fields = [], bodyText = '', confirmLabel = 'حفظ', danger = false}) {
    return new Promise(resolve => {
      const headingId = 'wadm-dlg-' + Math.random().toString(36).slice(2, 8);
      const dlg = h('dialog', {class: 'wadm-dialog', 'aria-labelledby': headingId});
      const inputs = {};
      const form = h('form', {method: 'dialog', class: 'wadm-dialog-form'},
        h('h1', {id: headingId, style: 'margin:0;font-size:1.15rem'}, title),
        bodyText ? h('p', {style: 'margin:0;color:var(--wadm-muted);font-size:0.92rem'}, bodyText) : null,
        ...fields.map(f => {
          let ctl;
          if (f.type === 'select') {
            ctl = h('select', {class: 'wadm-select', name: f.name}, ...(f.options || []).map(([v, l]) => h('option', {value: v, selected: v === f.value ? '' : null}, l)));
          } else if (f.type === 'checkbox') {
            ctl = h('input', {type: 'checkbox', class: 'wadm-chk', name: f.name, checked: Boolean(f.value)});
          } else {
            ctl = h('input', {class: 'wadm-input', type: f.type || 'text', name: f.name, value: f.value ?? '', placeholder: f.placeholder || '', required: f.required ? '' : null});
          }
          inputs[f.name] = ctl;
          return h('label', {}, f.label, ctl);
        }),
        h('div', {class: 'wadm-dialog-foot'},
          h('button', {type: 'submit', value: 'cancel', class: 'wadm-btn', autofocus: danger ? '' : null}, 'إلغاء'),
          h('button', {type: 'submit', value: 'ok', class: 'wadm-btn ' + (danger ? 'wadm-btn--danger' : 'wadm-btn--primary'), autofocus: danger ? null : ''}, confirmLabel),
        ),
      );
      dlg.append(form);
      document.body.append(dlg);
      dlg.addEventListener('close', () => {
        const val = dlg.returnValue;
        dlg.returnValue = '';
        const out = val === 'ok' ? Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.type === 'checkbox' ? el.checked : el.value])) : null;
        dlg.remove();
        resolve(out);
      });
      dlg.showModal();
    });
  }

  // ---------- Pure-DOM SVG Charts (0 external libs, CSP-safe) ----------
  function renderTrendSvg(daily) {
    const days = daily?.days || [], s1 = daily?.assessments || [], s2 = daily?.library || [], s3 = daily?.teachers || [];
    const maxV = Math.max(1, ...s1, ...s2, ...s3);
    const W = 440, H = 178, padL = 36, padR = 32, padT = 16, padB = 30;
    const xAt = i => padL + (days.length > 1 ? (i / (days.length - 1)) * (W - padL - padR) : 0);
    const yAt = v => padT + (1 - v / maxV) * (H - padT - padB);
    const linePath = arr => arr.map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ');
    const areaPath = arr => arr.length ? `${linePath(arr)} L${xAt(arr.length - 1).toFixed(1)},${(H - padB).toFixed(1)} L${xAt(0).toFixed(1)},${(H - padB).toFixed(1)} Z` : '';
    const svg = svgEl('svg', {viewBox: `0 0 ${W} ${H}`, direction: 'ltr', class: 'wadm-chart-svg', role: 'img', 'aria-label': 'رسم اتجاه النشاط خلال ١٤ يومًا'},
      ...[0, 0.5, 1].map(f => {
        const y = padT + (1 - f) * (H - padT - padB);
        return svgEl('g', {},
          svgEl('line', {x1: padL, y1: y, x2: W - padR, y2: y, stroke: 'var(--wadm-line)', 'stroke-width': 1}),
          svgEl('text', {x: padL - 8, y: y + 4, 'text-anchor': 'end', fill: 'var(--wadm-muted)', 'font-size': 10.5}, ar(Math.round(maxV * f))),
        );
      }),
      s1.length ? svgEl('path', {d: areaPath(s1), fill: 'var(--wadm-primary)', 'fill-opacity': 0.14}) : null,
      s1.length ? svgEl('path', {d: linePath(s1), fill: 'none', stroke: 'var(--wadm-primary)', 'stroke-width': 2.4, 'stroke-linecap': 'round'}) : null,
      s2.length ? svgEl('path', {d: linePath(s2), fill: 'none', stroke: 'var(--wadm-emerald)', 'stroke-width': 2.2, 'stroke-linecap': 'round'}) : null,
      s3.length ? svgEl('path', {d: linePath(s3), fill: 'none', stroke: 'var(--wadm-amber)', 'stroke-width': 2, 'stroke-dasharray': '4 3'}) : null,
      days.length ? svgEl('text', {x: padL, y: H - 8, 'text-anchor': 'start', fill: 'var(--wadm-muted)', 'font-size': 10.5}, days[0].slice(5)) : null,
      days.length > 1 ? svgEl('text', {x: W - padR, y: H - 8, 'text-anchor': 'end', fill: 'var(--wadm-muted)', 'font-size': 10.5}, days[days.length - 1].slice(5)) : null,
    );
    return h('div', {}, svg, h('div', {class: 'wadm-legend'},
      h('span', {class: 'wadm-legend-item'}, h('span', {class: 'wadm-dot', style: 'background:var(--wadm-primary)'}), 'الاختبارات'),
      h('span', {class: 'wadm-legend-item'}, h('span', {class: 'wadm-dot', style: 'background:var(--wadm-emerald)'}), 'المكتبة'),
      h('span', {class: 'wadm-legend-item'}, h('span', {class: 'wadm-dot', style: 'background:var(--wadm-amber)'}), 'الحسابات'),
    ));
  }

  function renderBarsSvg(items, label) {
    const maxV = Math.max(1, ...items.map(i => Number(i.v || 0)));
    const W = 440, rowH = 32, H = Math.max(88, items.length * rowH + 14);
    const barX = 40, barMaxW = 216, labelX = W - 8;
    return svgEl('svg', {viewBox: `0 0 ${W} ${H}`, direction: 'ltr', class: 'wadm-chart-svg', role: 'img', 'aria-label': label},
      ...items.map((it, idx) => {
        const y = idx * rowH + 8, barW = Math.max(5, Math.round((Number(it.v || 0) / maxV) * barMaxW));
        return svgEl('g', {},
          svgEl('text', {x: labelX, y: y + 15, 'text-anchor': 'end', 'unicode-bidi': 'plaintext', fill: 'var(--wadm-ink)', 'font-size': 12}, it.label),
          svgEl('rect', {x: barX, y: y + 3, width: barMaxW, height: 16, rx: 5, fill: 'var(--wadm-surface-2)'}),
          svgEl('rect', {x: barX, y: y + 3, width: barW, height: 16, rx: 5, fill: it.color}),
          svgEl('text', {x: barX - 8, y: y + 15, 'text-anchor': 'end', fill: 'var(--wadm-muted)', 'font-size': 11, 'font-weight': 700}, ar(it.v || 0)),
        );
      }),
    );
  }

  function renderDonutSvg(items, label) {
    const total = items.reduce((s, i) => s + Math.max(0, Number(i.v || 0)), 0);
    const R = 52, C = 2 * Math.PI * R;
    let offset = 0;
    const svg = svgEl('svg', {viewBox: '0 0 150 150', style: 'max-inline-size:150px;display:block;margin-inline:auto', role: 'img', 'aria-label': label},
      svgEl('circle', {cx: 75, cy: 75, r: R, fill: 'none', stroke: 'var(--wadm-surface-2)', 'stroke-width': 18}),
      ...(total > 0 ? items.filter(i => i.v > 0).map(it => {
        const len = (it.v / total) * C, seg = svgEl('circle', {cx: 75, cy: 75, r: R, fill: 'none', stroke: it.color, 'stroke-width': 18, 'stroke-dasharray': `${len.toFixed(1)} ${(C - len).toFixed(1)}`, 'stroke-dashoffset': (-offset).toFixed(1), transform: 'rotate(-90 75 75)'});
        offset += len;
        return seg;
      }) : []),
      svgEl('text', {x: 75, y: 73, 'text-anchor': 'middle', fill: 'var(--wadm-ink)', 'font-size': 18, 'font-weight': 700}, ar(total)),
      svgEl('text', {x: 75, y: 90, 'text-anchor': 'middle', fill: 'var(--wadm-muted)', 'font-size': 10}, 'الإجمالي'),
    );
    return h('div', {style: 'display:grid;gap:10px;justify-items:center'}, svg,
      h('div', {class: 'wadm-legend'}, ...items.map(it => h('span', {class: 'wadm-legend-item'}, h('span', {class: 'wadm-dot', style: 'background:' + it.color}), `${it.label} (${ar(it.v || 0)})`))),
    );
  }

  // ==================== MODE 1: 2026 SMART ADMIN DASHBOARD ====================
  function initAdminDashboard() {
    const root = document.getElementById('wisaa-admin-root');
    if (!root) return;
    const state = {tab: 'overview', overview: null, users: [], schools: [], content: [], contentType: 'library', flags: [], rights: null, logs: [], selected: new Set(), status: '', statusTone: 'ok', q: '', filter: 'all'};

    const statusBar = h('div', {class: 'wadm-status', role: 'status', 'aria-live': 'polite', hidden: ''});
    function notify(msg, tone = 'ok') {
      state.status = msg; state.statusTone = tone;
      statusBar.textContent = msg;
      statusBar.className = 'wadm-status ' + (tone === 'err' ? 'wadm-status--err' : 'wadm-status--ok');
      statusBar.hidden = !msg;
    }

    const tabsMeta = [
      ['overview', 'التحليلات والنظرة التنفيذية'],
      ['users', 'المستخدمون والحظر'],
      ['schools', 'المدارس والباقات'],
      ['content', 'المحتوى والمراجعة'],
      ['features', 'مفاتيح الميزات'],
      ['rights', 'حقوق الأرشيف والسحب'],
      ['logs', 'سجل التدقيق والأمان'],
    ];

    const panelHost = h('div', {class: 'wadm-app'});
    const tabBar = h('div', {class: 'wadm-tabs', role: 'tablist', 'aria-label': 'أقسام لوحة الإدارة'});

    async function switchTab(id) {
      state.tab = id; state.selected.clear(); state.q = ''; state.filter = 'all';
      renderTabs();
      await loadTabData(id);
      renderPanel();
    }

    function renderTabs() {
      tabBar.replaceChildren(...tabsMeta.map(([id, label]) =>
        h('button', {type: 'button', role: 'tab', class: 'wadm-tab', 'aria-selected': state.tab === id ? 'true' : 'false', onclick: () => switchTab(id)}, label)
      ));
    }

    async function loadTabData(id) {
      if (id === 'overview') {
        const r = await req('/api/wisaa/admin/overview');
        if (!r.ok) return notify(r.message, 'err');
        state.overview = r.data;
      } else if (id === 'users') {
        const r = await req('/api/wisaa/admin/users?status=' + encodeURIComponent(state.filter) + (state.q ? '&q=' + encodeURIComponent(state.q) : ''));
        if (!r.ok) return notify(r.message, 'err');
        state.users = r.data.users || [];
      } else if (id === 'schools') {
        const r = await req('/api/wisaa/admin/schools' + (state.q ? '?q=' + encodeURIComponent(state.q) : ''));
        if (!r.ok) return notify(r.message, 'err');
        state.schools = r.data.schools || [];
      } else if (id === 'content') {
        const r = await req('/api/wisaa/admin/content?type=' + encodeURIComponent(state.contentType) + '&status=' + encodeURIComponent(state.filter) + (state.q ? '&q=' + encodeURIComponent(state.q) : ''));
        if (!r.ok) return notify(r.message, 'err');
        state.content = r.data.items || [];
      } else if (id === 'features') {
        const r = await req('/api/wisaa/admin/features');
        if (!r.ok) return notify(r.message, 'err');
        state.flags = r.data.flags || [];
      } else if (id === 'rights') {
        const r = await req('/api/wisaa/archive/rights');
        if (!r.ok) return notify(r.message, 'err');
        state.rights = r.data;
      } else if (id === 'logs') {
        const r = await req('/api/wisaa/admin/logs' + (state.q ? '?q=' + encodeURIComponent(state.q) : ''));
        if (!r.ok) return notify(r.message, 'err');
        state.logs = r.data.logs || [];
      }
    }

    function buildSelectableTable({caption, cols, rows, rowId, renderCells, bulkActions}) {
      const capId = 'wadm-cap-' + Math.random().toString(36).slice(2, 7);
      const ids = rows.map(rowId);
      const allChecked = ids.length > 0 && ids.every(id => state.selected.has(id));
      const bulkBar = state.selected.size > 0 ? h('div', {class: 'wadm-bulk-bar', role: 'region', 'aria-label': 'الإجراءات الجماعية'},
        h('strong', {}, `تم تحديد ${ar(state.selected.size)} عنصر`),
        h('div', {class: 'wadm-row-acts'},
          ...bulkActions.map(ba => h('button', {type: 'button', class: 'wadm-btn wadm-btn--sm ' + (ba.danger ? 'wadm-btn--danger' : ''), onclick: () => ba.run([...state.selected])}, ba.label)),
          h('button', {type: 'button', class: 'wadm-btn wadm-btn--sm', onclick: () => { state.selected.clear(); renderPanel(); }}, 'إلغاء التحديد'),
        ),
      ) : null;

      const wrap = h('div', {class: 'wadm-table-wrap', tabindex: '0', role: 'region', 'aria-labelledby': capId},
        h('table', {class: 'wadm-table'},
          h('caption', {id: capId}, `${caption} (${ar(rows.length)})`),
          h('thead', {}, h('tr', {},
            h('th', {scope: 'col'}, h('input', {type: 'checkbox', class: 'wadm-chk', 'aria-label': 'تحديد الكل', checked: allChecked, onchange: e => { state.selected.clear(); if (e.target.checked) ids.forEach(i => state.selected.add(i)); renderPanel(); }})),
            ...cols.map(c => h('th', {scope: 'col'}, c)),
          )),
          h('tbody', {}, ...(rows.length ? rows.map(r => {
            const id = rowId(r), on = state.selected.has(id);
            const cells = renderCells(r);
            return h('tr', {'data-selected': on ? '1' : '0'},
              h('td', {'data-label': 'تحديد'}, h('input', {type: 'checkbox', class: 'wadm-chk', 'aria-label': 'تحديد ' + id, checked: on, onchange: e => { if (e.target.checked) state.selected.add(id); else state.selected.delete(id); renderPanel(); }})),
              ...cells.map((cell, ci) => h(ci === 0 ? 'th' : 'td', ci === 0 ? {scope: 'row'} : {'data-label': cols[ci]}, cell)),
            );
          }) : [h('tr', {}, h('td', {colspan: String(cols.length + 1), style: 'text-align:center;color:var(--wadm-muted);padding:24px'}, 'لا توجد سجلات مطابقة.'))])),
        ),
      );
      return h('div', {class: 'wadm-app'}, bulkBar, wrap);
    }

    function renderOverview() {
      const ov = state.overview;
      if (!ov) return h('p', {class: 'wadm-status'}, 'جارٍ تحميل المؤشرات…');
      const c = ov.counts || {};
      const kpis = [
        ['إجمالي المستخدمين', c.teachersCount, `موقوفون: ${ar(c.blockedUsersCount || 0)}`],
        ['المدارس المسجلة', c.schoolsCount, `عضويات نشطة: ${ar(c.activeMembersCount || 0)}`],
        ['الاختبارات المحفوظة', c.assessmentsCount, `تفويضات نشطة: ${ar(c.activeDelegationsCount || 0)}`],
        ['مكتبة المجتمع المنشورة', c.communityLibraryPublished, `معلّقة: ${ar(c.communityLibraryPending || 0)}`],
        ['قوالب Forms المنشورة', c.formsTemplatesPublished, `بانتظار المراجعة: ${ar(c.formsTemplatesPending || 0)}`],
        ['بنود محكّمة بشريًا', c.reviewItemsApproved, `تعديل/رفض: ${ar((c.reviewItemsNeedsRevision || 0) + (c.reviewItemsRejected || 0))}`],
        ['قيود سحب الأرشيف', c.archiveRestrictionsCount, 'سحب فوري فعّال'],
        ['سجلات التدقيق', c.auditCount, 'خالٍ من بيانات الطلاب'],
      ];
      const modBars = [
        {label: 'موارد معلّقة', v: c.communityLibraryPending, color: 'var(--wadm-amber)'},
        {label: 'موارد مبلّغ عنها', v: c.communityLibraryFlagged, color: 'var(--wadm-crimson)'},
        {label: 'منشورة للمجتمع', v: c.communityLibraryPublished, color: 'var(--wadm-emerald)'},
        {label: 'قوالب Forms معلّقة', v: c.formsTemplatesPending, color: 'var(--wadm-sky)'},
        {label: 'معتمدة بالتحكيم', v: c.reviewItemsApproved, color: 'var(--wadm-primary)'},
      ];
      const planDonut = [
        {label: 'باقات مدارس', v: c.schoolPlans || 0, color: 'var(--wadm-primary)'},
        {label: 'تراخيص معلمين', v: c.personalPlans || 0, color: 'var(--wadm-emerald)'},
        {label: 'مجاني', v: Math.max(0, (c.teachersCount || 0) - (c.personalPlans || 0)), color: 'var(--wadm-sky)'},
        {label: 'موقوف', v: c.blockedUsersCount || 0, color: 'var(--wadm-crimson)'},
      ];
      const govBars = [
        {label: 'بلاغات الكتالوج', v: c.catalogReportsOpen, color: 'var(--wadm-amber)'},
        {label: 'تفويضات مراجعة نشطة', v: c.activeDelegationsCount, color: 'var(--wadm-primary)'},
        {label: 'موارد أرشيف مسحوبة', v: c.archiveRestrictionsCount, color: 'var(--wadm-crimson)'},
        {label: 'عمليات تدقيق مسجّلة', v: c.auditCount, color: 'var(--wadm-emerald)'},
      ];
      const pendingLib = ov.moderationQueue?.libraryItems || [];
      return h('div', {class: 'wadm-app'},
        h('div', {class: 'wadm-kpi-grid'}, ...kpis.map(([lbl, val, sub]) => h('article', {class: 'wadm-kpi'}, h('span', {class: 'wadm-kpi-lbl'}, lbl), h('strong', {class: 'wadm-kpi-val'}, ar(val || 0)), h('span', {class: 'wadm-kpi-sub'}, sub)))),
        h('div', {class: 'wadm-charts-grid'},
          h('section', {class: 'wadm-card'}, h('div', {class: 'wadm-card-head'}, h('h2', {}, 'اتجاه النشاط (آخر ١٤ يومًا)')), renderTrendSvg(ov.daily)),
          h('section', {class: 'wadm-card'}, h('div', {class: 'wadm-card-head'}, h('h2', {}, 'قمع المراجعة والمحتوى')), renderBarsSvg(modBars, 'رسم قمع المراجعة والمحتوى')),
          h('section', {class: 'wadm-card'}, h('div', {class: 'wadm-card-head'}, h('h2', {}, 'توزيع الباقات وحالة الحسابات')), renderDonutSvg(planDonut, 'رسم توزيع الباقات')),
          h('section', {class: 'wadm-card'}, h('div', {class: 'wadm-card-head'}, h('h2', {}, 'الحوكمة والأمان والامتثال')), renderBarsSvg(govBars, 'رسم مؤشرات الحوكمة والأمان')),
        ),
        h('section', {class: 'wadm-card'},
          h('div', {class: 'wadm-card-head'}, h('h2', {}, `طابور مراجعة المجتمع (${ar(pendingLib.length)})`)),
          pendingLib.length ? h('div', {class: 'wadm-flags-list'}, ...pendingLib.map(it => h('div', {class: 'wadm-flag-row'},
            h('div', {}, h('strong', {}, it.title), h('div', {style: 'font-size:0.84rem;color:var(--wadm-muted)'}, `${it.subject || 'عام'} · ${it.grade || 'متعدد'} · إصدار ${ar(it.version || 1)}`)),
            h('div', {class: 'wadm-row-acts'},
              h('button', {type: 'button', class: 'wadm-btn wadm-btn--sm wadm-btn--ok', onclick: async () => {
                const res = await req('/api/wisaa/library/' + encodeURIComponent(it.id) + '/publish', {method: 'POST', body: {visibility: 'community', decision: 'approve', reviewedVersion: it.version}});
                if (!res.ok) return notify(res.message, 'err');
                notify('تم اعتماد ونشر المورد للمجتمع بنجاح.'); await switchTab('overview');
              }}, 'اعتماد ونشر'),
              h('button', {type: 'button', class: 'wadm-btn wadm-btn--sm wadm-btn--danger', onclick: async () => {
                const res = await req('/api/wisaa/admin/content/' + encodeURIComponent(it.id), {method: 'PATCH', body: {visibility: 'private', reviewStatus: 'draft'}});
                if (!res.ok) return notify(res.message, 'err');
                notify('تم تحويل المورد إلى خاص.'); await switchTab('overview');
              }}, 'إرجاع لخاص'),
            ),
          ))) : h('p', {style: 'margin:0;color:var(--wadm-muted)'}, 'لا توجد عناصر معلّقة بانتظار المراجعة حاليًا.'),
        ),
        h('section', {class: 'wadm-card'},
          h('div', {class: 'wadm-card-head'}, h('h2', {}, 'بوابات الحوكمة المرتبطة')),
          h('div', {class: 'wadm-quick-hub'},
            h('a', {class: 'wadm-quick-link', href: '/wisaa/review'}, h('strong', {}, 'بوابة التحكيم البشري للأسئلة'), h('small', {}, 'اعتماد بنود البنك وتوقيع القرارات وتصدير JSON.')),
            h('a', {class: 'wadm-quick-link', href: '/wisaa/school'}, h('strong', {}, 'القيادة المدرسية والفصول'), h('small', {}, 'أعضاء المدرسة، الترحيل الفصلي، وتسليم الإدارة.')),
            h('a', {class: 'wadm-quick-link', href: '/admin/activation'}, h('strong', {}, 'رموز تفعيل المعلمين'), h('small', {}, 'إصدار وإلغاء رموز التفعيل.')),
            h('a', {class: 'wadm-quick-link', href: '/plans'}, h('strong', {}, 'إدارة خطط المدارس والأسر'), h('small', {}, 'المقاعد والمدد وتجديد الخطط.')),
          ),
        ),
      );
    }

    function renderUsers() {
      const searchInp = h('input', {class: 'wadm-input', type: 'search', placeholder: 'ابحث بالاسم أو البريد أو المعرّف…', value: state.q});
      const stSel = h('select', {class: 'wadm-select', 'aria-label': 'تصفية حالة الحساب'},
        ...[['all', 'كل الحسابات'], ['active', 'النشطة فقط'], ['blocked', 'الموقوفة فقط']].map(([v, l]) => h('option', {value: v, selected: state.filter === v ? '' : null}, l)));
      const runFilter = async () => { state.q = searchInp.value.trim(); state.filter = stSel.value; await loadTabData('users'); renderPanel(); };
      return h('section', {class: 'wadm-card'},
        h('div', {class: 'wadm-card-head'},
          h('h2', {}, 'إدارة المستخدمين والحسابات'),
          h('div', {class: 'wadm-toolbar'},
            searchInp, stSel,
            h('button', {type: 'button', class: 'wadm-btn', onclick: runFilter}, 'تصفية'),
            h('button', {type: 'button', class: 'wadm-btn wadm-btn--primary', onclick: async () => {
              const vals = await openModal({title: 'إضافة مستخدم جديد', confirmLabel: 'إضافة', fields: [
                {name: 'name', label: 'الاسم الكامل', required: true},
                {name: 'email', label: 'البريد الإلكتروني', type: 'email', required: true},
                {name: 'school', label: 'المدرسة (اختياري)'},
                {name: 'accessDays', label: 'منح أيام صلاحية (اختياري، 0–366)', type: 'number', value: '0'},
              ]});
              if (!vals) return;
              const r = await req('/api/wisaa/admin/users', {method: 'POST', body: {...vals, accessDays: Number(vals.accessDays) || 0}});
              if (!r.ok) return notify(r.message, 'err');
              notify('تم إنشاء الحساب بنجاح.'); await loadTabData('users'); renderPanel();
            }}, '+ إضافة مستخدم'),
            h('button', {type: 'button', class: 'wadm-btn', onclick: () => downloadCsv('wisaa-users.csv', ['id', 'name', 'email', 'school', 'blocked'], state.users.map(u => [u.id, u.name, u.email, u.school, u.blocked ? 'blocked' : 'active']))}, 'تصدير CSV'),
          ),
        ),
        buildSelectableTable({
          caption: 'قائمة المعلمين والحسابات',
          cols: ['الاسم', 'البريد الإلكتروني', 'المدرسة', 'الحالة', 'الإجراءات'],
          rows: state.users,
          rowId: u => u.id,
          renderCells: u => [
            u.name || '—',
            h('bdi', {dir: 'ltr'}, u.email),
            u.school || '—',
            h('span', {class: 'wadm-badge ' + (u.blocked ? 'wadm-badge--danger' : 'wadm-badge--ok')}, u.blocked ? 'موقوف' : 'نشط'),
            h('div', {class: 'wadm-row-acts'},
              h('button', {type: 'button', class: 'wadm-btn wadm-btn--sm', onclick: async () => {
                const vals = await openModal({title: 'تعديل بيانات المستخدم', confirmLabel: 'حفظ التعديل', fields: [
                  {name: 'name', label: 'الاسم', value: u.name, required: true},
                  {name: 'school', label: 'المدرسة', value: u.school},
                  {name: 'accessDays', label: 'تمديد الصلاحية (أيام)', type: 'number', value: '0'},
                ]});
                if (!vals) return;
                const r = await req('/api/wisaa/admin/users/' + encodeURIComponent(u.id), {method: 'PATCH', body: {...vals, accessDays: Number(vals.accessDays) || 0}});
                if (!r.ok) return notify(r.message, 'err');
                notify('تم تحديث بيانات المستخدم.'); await loadTabData('users'); renderPanel();
              }}, 'تعديل'),
              h('button', {type: 'button', class: 'wadm-btn wadm-btn--sm ' + (u.blocked ? 'wadm-btn--ok' : 'wadm-btn--danger'), onclick: async () => {
                const vals = await openModal({title: u.blocked ? 'إلغاء حظر الحساب' : 'حظر الحساب وإنهاء جلساته', danger: !u.blocked, confirmLabel: u.blocked ? 'فك الحظر' : 'تأكيد الحظر', fields: [{name: 'reason', label: 'السبب التوثيقي', value: u.blocked ? 'إعادة التفعيل' : 'مخالفة سياسات الاستخدام'}]});
                if (!vals) return;
                const r = await req('/api/wisaa/admin/users/' + encodeURIComponent(u.id) + '/block', {method: 'POST', body: {blocked: !u.blocked, reason: vals.reason}});
                if (!r.ok) return notify(r.message, 'err');
                notify(u.blocked ? 'تم فك حظر الحساب.' : 'تم حظر الحساب وإنهاء جلساته فورًا.'); await loadTabData('users'); renderPanel();
              }}, u.blocked ? 'فك الحظر' : 'حظر'),
            ),
          ],
          bulkActions: [
            {label: 'حظر المحددين', danger: true, run: async ids => {
              const vals = await openModal({title: `حظر جماعي (${ar(ids.length)} حساب)`, danger: true, confirmLabel: 'تأكيد الحظر', fields: [{name: 'reason', label: 'السبب', value: 'إيقاف جماعي بقرار الإدارة'}]});
              if (!vals) return;
              const r = await req('/api/wisaa/admin/users/bulk', {method: 'POST', body: {ids, action: 'block', reason: vals.reason}});
              if (!r.ok) return notify(r.message, 'err');
              state.selected.clear(); notify(`تم حظر ${ar(r.data.affectedCount)} حساب.`); await loadTabData('users'); renderPanel();
            }},
            {label: 'فك الحظر', run: async ids => {
              const r = await req('/api/wisaa/admin/users/bulk', {method: 'POST', body: {ids, action: 'unblock', reason: 'فك حظر جماعي'}});
              if (!r.ok) return notify(r.message, 'err');
              state.selected.clear(); notify(`تم فك حظر ${ar(r.data.affectedCount)} حساب.`); await loadTabData('users'); renderPanel();
            }},
            {label: 'إنهاء الجلسات', run: async ids => {
              const r = await req('/api/wisaa/admin/users/bulk', {method: 'POST', body: {ids, action: 'revoke_sessions', reason: 'إنهاء جلسات أمني'}});
              if (!r.ok) return notify(r.message, 'err');
              state.selected.clear(); notify(`تم إنهاء جلسات ${ar(r.data.affectedCount)} حساب.`);
            }},
          ],
        }),
      );
    }

    function renderSchools() {
      const searchInp = h('input', {class: 'wadm-input', type: 'search', placeholder: 'ابحث باسم المدرسة…', value: state.q});
      const runFilter = async () => { state.q = searchInp.value.trim(); await loadTabData('schools'); renderPanel(); };
      return h('section', {class: 'wadm-card'},
        h('div', {class: 'wadm-card-head'},
          h('h2', {}, 'إدارة المدارس والباقات'),
          h('div', {class: 'wadm-toolbar'},
            searchInp,
            h('button', {type: 'button', class: 'wadm-btn', onclick: runFilter}, 'بحث'),
            h('button', {type: 'button', class: 'wadm-btn wadm-btn--primary', onclick: async () => {
              const vals = await openModal({title: 'إضافة مدرسة جديدة', confirmLabel: 'إنشاء المدرسة', fields: [
                {name: 'name', label: 'اسم المدرسة', required: true},
                {name: 'seats', label: 'عدد المقاعد', type: 'number', value: '30'},
                {name: 'planDays', label: 'مدة التفعيل (أيام، 0 بدون باقة)', type: 'number', value: '90'},
              ]});
              if (!vals) return;
              const r = await req('/api/wisaa/admin/schools', {method: 'POST', body: {name: vals.name, seats: Number(vals.seats) || 30, planDays: Number(vals.planDays) || 0}});
              if (!r.ok) return notify(r.message, 'err');
              notify('تم إنشاء المدرسة.'); await loadTabData('schools'); renderPanel();
            }}, '+ إضافة مدرسة'),
          ),
        ),
        buildSelectableTable({
          caption: 'المدارس المسجلة في المنصة',
          cols: ['اسم المدرسة', 'الأعضاء النشطون', 'الباقة', 'تاريخ الانتهاء', 'الإجراءات'],
          rows: state.schools,
          rowId: s => s.id,
          renderCells: s => [
            s.name,
            ar(s.activeMembers),
            h('span', {class: 'wadm-badge ' + (s.planActive ? 'wadm-badge--ok' : 'wadm-badge--muted')}, s.planActive ? `نشطة (${ar(s.planSeats)} مقعدًا)` : 'غير مفعلة'),
            fmtDate(s.planExpiresAt),
            h('div', {class: 'wadm-row-acts'},
              h('button', {type: 'button', class: 'wadm-btn wadm-btn--sm', onclick: async () => {
                const vals = await openModal({title: 'تعديل المدرسة / الباقة', confirmLabel: 'حفظ', fields: [
                  {name: 'name', label: 'اسم المدرسة', value: s.name, required: true},
                  {name: 'seats', label: 'المقاعد', type: 'number', value: String(s.planSeats || 30)},
                  {name: 'planDays', label: 'تفعيل/تجديد لأيام (0 بلا تغيير)', type: 'number', value: '0'},
                ]});
                if (!vals) return;
                const r = await req('/api/wisaa/admin/schools/' + encodeURIComponent(s.id), {method: 'PATCH', body: {name: vals.name, seats: Number(vals.seats) || 30, planDays: Number(vals.planDays) || 0}});
                if (!r.ok) return notify(r.message, 'err');
                notify('تم تحديث المدرسة.'); await loadTabData('schools'); renderPanel();
              }}, 'تعديل'),
              h('button', {type: 'button', class: 'wadm-btn wadm-btn--sm wadm-btn--danger', onclick: async () => {
                const vals = await openModal({title: 'حذف سجل المدرسة', bodyText: `سيُحذف سجل «${s.name}» وتُعطَّل عضوياتها النشطة.`, danger: true, confirmLabel: 'تأكيد الحذف', fields: [{name: 'reason', label: 'سبب الحذف', value: 'تنظيف إداري'}]});
                if (!vals) return;
                const r = await req('/api/wisaa/admin/schools/' + encodeURIComponent(s.id), {method: 'DELETE', body: {reason: vals.reason}});
                if (!r.ok) return notify(r.message, 'err');
                notify('تم حذف المدرسة.'); await loadTabData('schools'); renderPanel();
              }}, 'حذف'),
            ),
          ],
          bulkActions: [
            {label: 'تمديد الباقة ٣٠ يومًا', run: async ids => {
              const r = await req('/api/wisaa/admin/schools/bulk', {method: 'POST', body: {ids, action: 'extend_plan', days: 30}});
              if (!r.ok) return notify(r.message, 'err');
              state.selected.clear(); notify(`تم تمديد باقة ${ar(r.data.affectedCount)} مدرسة.`); await loadTabData('schools'); renderPanel();
            }},
            {label: 'تعطيل عضويات المحددة', danger: true, run: async ids => {
              const ok = await openModal({title: 'تعطيل عضويات المدارس المحددة', danger: true, confirmLabel: 'تأكيد التعطيل', bodyText: `سيُعطَّل جميع الأعضاء النشطين في ${ar(ids.length)} مدرسة.`});
              if (!ok) return;
              const r = await req('/api/wisaa/admin/schools/bulk', {method: 'POST', body: {ids, action: 'deactivate_members'}});
              if (!r.ok) return notify(r.message, 'err');
              state.selected.clear(); notify('تم تعطيل العضويات.'); await loadTabData('schools'); renderPanel();
            }},
          ],
        }),
      );
    }

    function renderContent() {
      const tSel = h('select', {class: 'wadm-select', 'aria-label': 'نوع المحتوى'},
        ...[['library', 'موارد المكتبة'], ['forms', 'قوالب Forms'], ['assessments', 'الاختبارات المحفوظة']].map(([v, l]) => h('option', {value: v, selected: state.contentType === v ? '' : null}, l)));
      const qInp = h('input', {class: 'wadm-input', type: 'search', placeholder: 'ابحث بالعنوان أو المعرّف…', value: state.q});
      const reload = async () => { state.contentType = tSel.value; state.q = qInp.value.trim(); state.selected.clear(); await loadTabData('content'); renderPanel(); };
      return h('section', {class: 'wadm-card'},
        h('div', {class: 'wadm-card-head'},
          h('h2', {}, 'إدارة المحتوى والمكتبة والنماذج'),
          h('div', {class: 'wadm-toolbar'},
            tSel, qInp,
            h('button', {type: 'button', class: 'wadm-btn', onclick: reload}, 'تحديث'),
            h('button', {type: 'button', class: 'wadm-btn wadm-btn--primary', onclick: async () => {
              const vals = await openModal({title: 'إضافة مورد جديد للمكتبة', confirmLabel: 'إنشاء المورد', fields: [
                {name: 'title', label: 'العنوان', required: true},
                {name: 'kind', label: 'النوع', type: 'select', value: 'collection', options: [['collection', 'تجميعة'], ['form', 'نموذج اختبار'], ['lesson', 'مورد درس']]},
                {name: 'subject', label: 'المادة'},
                {name: 'grade', label: 'الصف'},
                {name: 'visibility', label: 'النطاق', type: 'select', value: 'private', options: [['private', 'خاص'], ['school', 'مدرسي'], ['community', 'مجتمعي (قيد المراجعة)']]},
              ]});
              if (!vals) return;
              const r = await req('/api/wisaa/admin/content', {method: 'POST', body: vals});
              if (!r.ok) return notify(r.message, 'err');
              notify('تم إنشاء المورد.'); state.contentType = 'library'; await loadTabData('content'); renderPanel();
            }}, '+ إضافة محتوى'),
          ),
        ),
        buildSelectableTable({
          caption: 'سجلات المحتوى',
          cols: ['العنوان', 'المادة / الصف', 'النطاق', 'الحالة', 'الإجراءات'],
          rows: state.content,
          rowId: it => it.id,
          renderCells: it => [
            it.title || '—',
            `${it.subject || '—'} · ${it.grade || '—'}`,
            it.visibility || '—',
            h('span', {class: 'wadm-badge ' + (it.reviewStatus === 'published' || it.reviewStatus === 'assigned' ? 'wadm-badge--ok' : it.reviewStatus === 'flagged' ? 'wadm-badge--danger' : 'wadm-badge--warn')}, it.reviewStatus || 'draft'),
            h('div', {class: 'wadm-row-acts'},
              state.contentType !== 'assessments' ? h('button', {type: 'button', class: 'wadm-btn wadm-btn--sm', onclick: async () => {
                const vals = await openModal({title: 'تعديل عنصر المحتوى', confirmLabel: 'حفظ', fields: [
                  {name: 'title', label: 'العنوان', value: it.title, required: true},
                  {name: 'subject', label: 'المادة', value: it.subject || ''},
                  {name: 'grade', label: 'الصف', value: it.grade || ''},
                  {name: 'visibility', label: 'النطاق', type: 'select', value: it.visibility || 'private', options: [['private', 'خاص'], ['school', 'مدرسي'], ['community', 'مجتمعي']]},
                ]});
                if (!vals) return;
                const r = await req('/api/wisaa/admin/content/' + encodeURIComponent(it.id) + '?type=' + encodeURIComponent(state.contentType), {method: 'PATCH', body: {...vals, type: state.contentType}});
                if (!r.ok) return notify(r.message, 'err');
                notify('تم تحديث المحتوى.'); await loadTabData('content'); renderPanel();
              }}, 'تعديل') : null,
              h('button', {type: 'button', class: 'wadm-btn wadm-btn--sm wadm-btn--danger', onclick: async () => {
                const vals = await openModal({title: 'حذف عنصر المحتوى', bodyText: `هل تريد حذف «${it.title}» نهائيًا؟`, danger: true, confirmLabel: 'حذف', fields: [{name: 'reason', label: 'السبب', value: 'إزالة محتوى إداريًا'}]});
                if (!vals) return;
                const r = await req('/api/wisaa/admin/content/' + encodeURIComponent(it.id) + '?type=' + encodeURIComponent(state.contentType), {method: 'DELETE', body: {type: state.contentType, reason: vals.reason}});
                if (!r.ok) return notify(r.message, 'err');
                notify('تم حذف العنصر.'); await loadTabData('content'); renderPanel();
              }}, 'حذف'),
            ),
          ],
          bulkActions: [
            {label: 'وسم للإبلاغ', run: async ids => {
              const r = await req('/api/wisaa/admin/content/bulk', {method: 'POST', body: {ids, type: state.contentType, action: 'flag'}});
              if (!r.ok) return notify(r.message, 'err');
              state.selected.clear(); notify(`تم وسم ${ar(r.data.affectedCount)} عنصر.`); await loadTabData('content'); renderPanel();
            }},
            {label: 'تحويل لخاص / إغلاق', run: async ids => {
              const r = await req('/api/wisaa/admin/content/bulk', {method: 'POST', body: {ids, type: state.contentType, action: 'set_private'}});
              if (!r.ok) return notify(r.message, 'err');
              state.selected.clear(); notify(`تم تقييد ${ar(r.data.affectedCount)} عنصر.`); await loadTabData('content'); renderPanel();
            }},
            {label: 'حذف المحددة', danger: true, run: async ids => {
              const ok = await openModal({title: `حذف جماعي (${ar(ids.length)} عنصر)`, danger: true, confirmLabel: 'تأكيد الحذف', bodyText: 'سيُحذف المحتوى المحدد وتُوثّق العملية في سجل التدقيق.'});
              if (!ok) return;
              const r = await req('/api/wisaa/admin/content/bulk', {method: 'POST', body: {ids, type: state.contentType, action: 'delete'}});
              if (!r.ok) return notify(r.message, 'err');
              state.selected.clear(); notify(`تم حذف ${ar(r.data.affectedCount)} عنصر.`); await loadTabData('content'); renderPanel();
            }},
          ],
        }),
      );
    }

    function renderFeatures() {
      return h('section', {class: 'wadm-card'},
        h('div', {class: 'wadm-card-head'}, h('h2', {}, 'مفاتيح الميزات والإعدادات التشغيلية الحية')),
        h('div', {class: 'wadm-flags-list'}, ...state.flags.map(fl => {
          const [lbl, desc] = FLAG_META[fl.key] || [fl.key, ''];
          const chk = h('input', {type: 'checkbox', class: 'wadm-chk', checked: fl.enabled});
          const txt = fl.key === 'maintenance_notice_ar' ? h('input', {class: 'wadm-input', value: fl.text || '', placeholder: 'نص تنبيه الصيانة الهادئ…'}) : null;
          return h('div', {class: 'wadm-flag-row'},
            h('div', {}, h('strong', {}, lbl), h('div', {style: 'font-size:0.84rem;color:var(--wadm-muted)'}, desc)),
            h('div', {class: 'wadm-toolbar'},
              txt,
              h('label', {style: 'display:inline-flex;align-items:center;gap:6px;font-weight:600'}, chk, fl.enabled ? 'مفعّل' : 'متوقف'),
              h('button', {type: 'button', class: 'wadm-btn wadm-btn--sm wadm-btn--primary', onclick: async () => {
                const r = await req('/api/wisaa/admin/features', {method: 'PUT', body: {key: fl.key, enabled: chk.checked, text: txt ? txt.value : ''}});
                if (!r.ok) return notify(r.message, 'err');
                notify(`تم حفظ حالة «${lbl}».`); await loadTabData('features'); renderPanel();
              }}, 'حفظ'),
            ),
          );
        })),
      );
    }

    function renderRights() {
      const list = state.rights?.restrictions || [];
      return h('section', {class: 'wadm-card'},
        h('div', {class: 'wadm-card-head'},
          h('h2', {}, 'سجل حقوق الأرشيف والسحب الفوري (A05/A07)'),
          h('button', {type: 'button', class: 'wadm-btn wadm-btn--primary', onclick: async () => {
            const vals = await openModal({title: 'إضافة / سحب قيد حقوق مورد أرشيف', confirmLabel: 'تطبيق فوري', fields: [
              {name: 'resourceId', label: 'معرّف المورد (مثال: a123)', required: true},
              {name: 'revoked', label: 'سحب فوري من الخدمة والبحث وQR', type: 'checkbox', value: true},
              {name: 'reason', label: 'سبب القيد / السحب', value: 'طلب سحب حقوق من مالك المادة'},
            ]});
            if (!vals) return;
            const r = await req('/api/wisaa/archive/rights', {method: 'POST', body: {resourceId: vals.resourceId, revoked: vals.revoked, reason: vals.reason}});
            if (!r.ok) return notify(r.message, 'err');
            state.rights = r.data; notify('تم تحديث قيد الحقوق وتطبيقه فورًا دون تخزين مؤقت.'); renderPanel();
          }}, '+ سحب / تقييد مورد'),
        ),
        h('div', {class: 'wadm-flags-list'}, ...(list.length ? list.map(it => h('div', {class: 'wadm-flag-row'},
          h('div', {}, h('strong', {}, it.id), ' ', h('span', {class: 'wadm-badge ' + (it.revoked ? 'wadm-badge--danger' : 'wadm-badge--warn')}, it.revoked ? 'مسحوب فوريًا' : 'مقيّد'),
            h('div', {style: 'font-size:0.84rem;color:var(--wadm-muted)'}, `${it.reason || '—'} · ${fmtDate(it.at)}`)),
          h('button', {type: 'button', class: 'wadm-btn wadm-btn--sm wadm-btn--danger', onclick: async () => {
            const r = await req('/api/wisaa/archive/rights', {method: 'POST', body: {action: 'delete', entryId: it.entryId || it.id}});
            if (!r.ok) return notify(r.message, 'err');
            state.rights = r.data; notify('تمت إزالة القيد.'); renderPanel();
          }}, 'إزالة القيد'),
        )) : [h('p', {style: 'margin:0;color:var(--wadm-muted)'}, 'لا توجد قيود سحب نشطة على موارد الأرشيف حاليًا.')])),
      );
    }

    function renderLogs() {
      const qInp = h('input', {class: 'wadm-input', type: 'search', placeholder: 'ابحث بمعرّف التتبع أو الإجراء…', value: state.q});
      const reload = async () => { state.q = qInp.value.trim(); await loadTabData('logs'); renderPanel(); };
      return h('section', {class: 'wadm-card'},
        h('div', {class: 'wadm-card-head'},
          h('h2', {}, 'سجل التدقيق والأمان (منقّح وخالٍ من PII)'),
          h('div', {class: 'wadm-toolbar'},
            qInp,
            h('button', {type: 'button', class: 'wadm-btn', onclick: reload}, 'بحث'),
            h('a', {class: 'wadm-btn wadm-btn--primary', href: '/api/wisaa/admin/logs?format=csv'}, 'تنزيل CSV'),
          ),
        ),
        h('div', {class: 'wadm-table-wrap', tabindex: '0', role: 'region', 'aria-label': 'جدول سجل التدقيق'},
          h('table', {class: 'wadm-table'},
            h('thead', {}, h('tr', {}, h('th', {}, 'الوقت'), h('th', {}, 'الإجراء'), h('th', {}, 'الهدف'), h('th', {}, 'معرّف التتبع'))),
            h('tbody', {}, ...(state.logs.length ? state.logs.map(l => h('tr', {},
              h('td', {'data-label': 'الوقت'}, fmtDate(l.createdAt)),
              h('td', {'data-label': 'الإجراء'}, ACTION_AR[l.action] || l.action),
              h('td', {'data-label': 'الهدف'}, `${l.targetType} / ${l.targetId || '—'}`),
              h('td', {'data-label': 'معرّف التتبع'}, h('code', {}, l.traceId)),
            )) : [h('tr', {}, h('td', {colspan: '4', style: 'text-align:center;color:var(--wadm-muted);padding:24px'}, 'لا توجد سجلات تدقيق بعد.'))])),
          ),
        ),
      );
    }

    function renderPanel() {
      const map = {overview: renderOverview, users: renderUsers, schools: renderSchools, content: renderContent, features: renderFeatures, rights: renderRights, logs: renderLogs};
      panelHost.replaceChildren((map[state.tab] || renderOverview)());
    }

    root.replaceChildren(
      h('header', {class: 'wadm-hero'},
        h('div', {},
          h('span', {class: 'wadm-badge wadm-badge--ok'}, 'حماية مالك المنصة مفعّلة · صفر بيانات طلاب'),
          h('h1', {}, 'لوحة الإدارة الذكية — وِساع ٢٠٢٦'),
          h('p', {}, `مرحبًا ${root.dataset.ownerName || 'مالك المنصة'} · تحليلات حية، إدارة المستخدمين والمدارس والمحتوى ومفاتيح الميزات وحقوق الأرشيف وسجل التدقيق.`),
        ),
        h('div', {class: 'wadm-toolbar'},
          h('button', {type: 'button', class: 'wadm-btn wadm-btn--primary', onclick: () => switchTab(state.tab)}, 'تحديث البيانات'),
          h('a', {class: 'wadm-btn', href: '/wisaa/review'}, 'بوابة التحكيم'),
        ),
      ),
      statusBar, tabBar, panelHost,
    );
    switchTab('overview');
  }

  // ==================== MODE 2: UNIFIED MULTI-CHANNEL LOGIN & IDENTITY LINKING ====================
  async function initLoginEnhancer() {
    const panelBody = document.querySelector('.wlogin-panel-body');
    const host = panelBody || document.getElementById('login-google-btn')?.closest('section') || document.querySelector('main');
    if (!host) return;
    const sp = new URLSearchParams(location.search);
    const rawNext = sp.get('next') || '';
    const safeNext = (rawNext.startsWith('/wisaa') && !rawNext.startsWith('//') && !/^\/wisaa\/login/.test(rawNext)) ? rawNext : '/wisaa/home';

    // 1. L06: Intercept Google OAuth start button (delegated capture so dynamic re-renders stay covered)
    document.addEventListener('click', ev => {
      const btn = ev.target?.closest?.('#wisaa-login-google, #login-google-btn');
      if (!btn) return;
      fetch('/api/wisaa/auth/return', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({next: safeNext})}).catch(() => {});
    }, {capture: true});

    // 2. W3-E2E-01: Probe /api/wisaa/catalog/session FIRST (200 {authenticated:false} for guests -> ZERO 401!)
    const fixAdminLinks = async () => {
      try {
        const sr = await fetch('/api/wisaa/catalog/session', {credentials: 'same-origin', cache: 'no-store'});
        if (!sr.ok) return null;
        const sess = await sr.json();
        if (!sess || sess.authenticated !== true) return null;
        const r = await fetch('/api/wisaa/me', {credentials: 'same-origin', cache: 'no-store'});
        if (!r.ok) return null;
        const me = await r.json();
        const links = document.querySelectorAll('#login-signedin-links a[href="/wisaa/teacher-tools"], #wisaa-login-state a[href="/wisaa/teacher-tools"]');
        links.forEach(a => {
          if (me.platformAdmin && a.textContent && a.textContent.includes('إدارة المنصة')) a.href = '/wisaa/admin';
        });
        return me;
      } catch { return null; }
    };

    const panel = h('section', {class: 'wauth-panel', id: 'wauth-multichannel', 'aria-label': 'طرق الدخول الأخرى وربط الهوية'});
    const msgBox = h('div', {class: 'wadm-status', role: 'status', 'aria-live': 'polite', hidden: ''});
    const setMsg = (m, err = false) => { msgBox.textContent = m; msgBox.className = 'wadm-status ' + (err ? 'wadm-status--err' : 'wadm-status--ok'); msgBox.hidden = !m; };

    let activeTab = 'signin';
    const tabHost = h('div', {class: 'wadm-tabs', role: 'tablist'});
    const formHost = h('div', {class: 'wauth-grid'});
    const provHost = h('div', {class: 'wauth-providers'});

    const renderAuthTab = () => {
      tabHost.replaceChildren(...[['signin', 'الدخول بكلمة المرور'], ['register', 'إنشاء حساب جديد'], ['recover', 'استرداد الحساب']].map(([id, lbl]) =>
        h('button', {type: 'button', role: 'tab', class: 'wadm-tab', 'aria-selected': activeTab === id ? 'true' : 'false', onclick: () => { activeTab = id; setMsg(''); renderAuthTab(); }}, lbl)
      ));
      if (activeTab === 'signin') {
        const idn = h('input', {class: 'wadm-input', autocomplete: 'username', placeholder: 'البريد الإلكتروني أو اسم المستخدم'});
        const pw = h('input', {class: 'wadm-input', type: 'password', autocomplete: 'current-password', placeholder: 'كلمة المرور'});
        formHost.replaceChildren(
          h('form', {class: 'wauth-grid', onsubmit: async e => {
            e.preventDefault();
            const r = await req('/api/wisaa/auth/login', {method: 'POST', body: {identifier: idn.value, password: pw.value}});
            if (!r.ok) return setMsg(r.message, true);
            setMsg('تم تسجيل الدخول بنجاح؛ جارٍ تحويلك إلى عملك…');
            location.assign(safeNext);
          }},
            h('label', {}, 'البريد الإلكتروني أو اسم المستخدم', idn),
            h('label', {}, 'كلمة المرور', pw),
            h('button', {type: 'submit', class: 'wadm-btn wadm-btn--primary'}, 'تسجيل الدخول والعودة للعمل'),
          ),
        );
      } else if (activeTab === 'register') {
        const name = h('input', {class: 'wadm-input', autocomplete: 'name', placeholder: 'الاسم الكامل'});
        const email = h('input', {class: 'wadm-input', type: 'email', autocomplete: 'email', placeholder: 'name@example.com (اختياري عند كتابة اسم مستخدم)'});
        const user = h('input', {class: 'wadm-input', autocomplete: 'username', placeholder: 'اسم مستخدم إنجليزي (اختياري)'});
        const pw = h('input', {class: 'wadm-input', type: 'password', autocomplete: 'new-password', placeholder: '٨ أحرف فأكثر'});
        formHost.replaceChildren(
          h('form', {class: 'wauth-grid', onsubmit: async e => {
            e.preventDefault();
            const r = await req('/api/wisaa/auth/register', {method: 'POST', body: {name: name.value, email: email.value, username: user.value, password: pw.value}});
            if (!r.ok) return setMsg(r.message, true);
            setMsg('تم إنشاء الحساب وتسجيل الدخول؛ جارٍ العودة لعملك…');
            location.assign(safeNext);
          }},
            h('label', {}, 'الاسم الظاهر', name),
            h('label', {}, 'البريد الإلكتروني', email),
            h('label', {}, 'اسم المستخدم', user),
            h('label', {}, 'كلمة المرور', pw),
            h('p', {style: 'margin:0;font-size:0.84rem;color:var(--wadm-muted)'}, 'لا تُدمج الحسابات تلقائيًا عند تشابه البريد؛ إذا كان لديك حساب سابق فادخل بطريقتك الأصلية أولًا.'),
            h('button', {type: 'submit', class: 'wadm-btn wadm-btn--primary'}, 'إنشاء حساب جديد'),
          ),
        );
      } else {
        const idn = h('input', {class: 'wadm-input', placeholder: 'البريد الإلكتروني أو اسم المستخدم'});
        const tok = h('input', {class: 'wadm-input', placeholder: 'رمز الاسترداد أحادي الاستخدام'});
        const npw = h('input', {class: 'wadm-input', type: 'password', autocomplete: 'new-password', placeholder: 'كلمة المرور الجديدة (٨ أحرف فأكثر)'});
        formHost.replaceChildren(
          h('div', {class: 'wauth-grid'},
            h('label', {}, '١) طلب رمز استرداد أحادي الاستخدام', idn),
            h('button', {type: 'button', class: 'wadm-btn', onclick: async () => {
              const r = await req('/api/wisaa/auth/recovery/request', {method: 'POST', body: {identifier: idn.value}});
              if (!r.ok) return setMsg(r.message, true);
              setMsg('إذا كان الحساب مسجّلًا فقد أُصدر رمز استرداد صالح ١٥ دقيقة لمرة واحدة فقط.');
            }}, 'إرسال طلب الاسترداد'),
            h('label', {}, '٢) رمز الاسترداد', tok),
            h('label', {}, 'كلمة المرور الجديدة', npw),
            h('button', {type: 'button', class: 'wadm-btn wadm-btn--primary', onclick: async () => {
              const r = await req('/api/wisaa/auth/recovery/redeem', {method: 'POST', body: {token: tok.value, newPassword: npw.value}});
              if (!r.ok) return setMsg(r.message, true);
              setMsg('تم تحديث كلمة المرور وإبطال جميع الجلسات السابقة. يمكنك الدخول الآن.');
              activeTab = 'signin'; renderAuthTab();
            }}, 'تحديث كلمة المرور وإبطال الجلسات السابقة'),
          ),
        );
      }
    };

    const provRes = await req('/api/wisaa/auth/providers');
    if (provRes.ok && provRes.data.providers) {
      const p = provRes.data.providers;
      provHost.replaceChildren(
        h('div', {class: 'wauth-prov-card'}, h('strong', {}, 'Google OAuth'), h('span', {class: 'wadm-badge ' + (p.google?.enabled ? 'wadm-badge--ok' : 'wadm-badge--muted')}, p.google?.enabled ? 'متاح ومفعّل' : 'حسب إعداد البيئة')),
        h('div', {class: 'wauth-prov-card'}, h('strong', {}, 'البريد / اسم المستخدم + كلمة المرور'), h('span', {class: 'wadm-badge ' + (p.password?.enabled ? 'wadm-badge--ok' : 'wadm-badge--muted')}, p.password?.enabled ? 'مفعّل' : 'متوقف')),
        h('div', {class: 'wauth-prov-card'}, h('strong', {}, 'Apple / Microsoft SSO'), h('span', {class: 'wadm-badge wadm-badge--muted'}, p.apple?.enabled || p.microsoft?.enabled ? 'مفعّل' : 'جاهز للربط عند توفر مفاتيح الجهة')),
      );
    }

    const me = await fixAdminLinks();
    panel.append(h('h2', {style: 'margin:0;font-size:1.05rem'}, 'الدخول بالبريد أو اسم المستخدم واسترداد الحساب'), provHost, msgBox);

    if (me) {
      // Signed-in verified-ownership linking card (T02)
      const idRes = await req('/api/wisaa/auth/identities');
      const ids = idRes.ok ? (idRes.data.identities || []) : [];
      const uInp = h('input', {class: 'wadm-input', placeholder: 'اسم مستخدم (اختياري)'});
      const pInp = h('input', {class: 'wadm-input', type: 'password', placeholder: 'كلمة مرور للربط (٨ أحرف فأكثر)'});
      panel.append(
        h('div', {class: 'wadm-card'},
          h('h3', {style: 'margin:0'}, 'طرق الدخول المرتبطة بحسابك (بإثبات ملكية صريح)'),
          h('p', {style: 'margin:0;font-size:0.86rem;color:var(--wadm-muted)'}, 'لا تُدمج الحسابات تلقائيًا عند تشابه البريد. اربط كلمة مرور أو اسم مستخدم لحسابك الحالي بعد التحقق.'),
          h('div', {class: 'wadm-toolbar'}, ...ids.map(x => h('span', {class: 'wadm-badge wadm-badge--ok'}, x.provider))),
          h('label', {}, 'اسم المستخدم', uInp),
          h('label', {}, 'كلمة المرور', pInp),
          h('button', {type: 'button', class: 'wadm-btn wadm-btn--primary', onclick: async () => {
            const st = await req('/api/wisaa/auth/link/start', {method: 'POST', body: {provider: 'password'}});
            if (!st.ok) return setMsg(st.message, true);
            const cf = await req('/api/wisaa/auth/link/confirm', {method: 'POST', body: {challengeToken: st.data.challengeToken, username: uInp.value, password: pInp.value}});
            if (!cf.ok) return setMsg(cf.message, true);
            setMsg('تم ربط الدخول بكلمة المرور لحسابك بعد إثبات الملكية بنجاح.');
          }}, 'تأكيد إثبات الملكية وربط كلمة المرور'),
        ),
      );
    } else {
      panel.append(tabHost, formHost);
      renderAuthTab();
    }
    const studentBox = panelBody?.querySelector('.wlogin-student-box');
    if (studentBox) studentBox.before(panel);
    else if (panelBody) panelBody.append(panel);
    else host.after(panel);
  }

  function boot() {
    const page = document.body?.dataset?.wisaaPage || '';
    if (page === 'admin') initAdminDashboard();
    else if (page === 'login') initLoginEnhancer();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
