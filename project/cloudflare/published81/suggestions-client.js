(() => {
  'use strict';
  const api = '/api/suggestions';
  const statusLabels = {
    reviewing: 'قيد المراجعة',
    planned: 'مخطط للتنفيذ',
    in_progress: 'قيد التطوير',
    shipped: 'تم التنفيذ',
    archived: 'مؤرشف',
  };
  const categoryLabels = {
    student: 'رحلة الطالب',
    teacher: 'لوحة المعلم',
    school: 'المدرسة والأسرة',
    uiux: 'التصميم والتفاعل',
    content: 'المحتوى والأسئلة',
    print: 'الطباعة والتقارير',
  };
  const roleLabels = {
    student: 'طالب',
    teacher: 'معلم',
    principal: 'إدارة مدرسية',
    parent: 'ولي أمر',
    visitor: 'زائر',
  };
  const errorMessages = {
    invalid_suggestion: 'تحقق من طول العنوان (٦ أحرف على الأقل) والوصف (١٥ حرفًا على الأقل).',
    personal_data_blocked: 'يرجى إزالة البريد الإلكتروني أو أرقام الجوال أو الروابط من النص حفاظًا على الخصوصية.',
    too_many_attempts: 'وصلت إلى الحد المؤقت للإرسال أو التصويت. حاول مجددًا بعد قليل.',
    visitor_cookie_required: 'حدّث الصفحة ثم أعد المحاولة لتفعيل جلسة التصويت والاقتراح.',
    admin_required: 'هذا الإجراء متاح لحساب إدارة المنصة فقط.',
    origin_rejected: 'تعذّر التحقق من مصدر الطلب. أعد تحميل الصفحة ثم حاول مجددًا.',
    suggestions_not_ready: 'لوحة الاقتراحات قيد التجهيز حاليًا. حاول مجددًا بعد قليل.',
    request_already_used: 'سبق إرسال هذا الطلب. حدّث الصفحة لرؤية اقتراحك.',
    invalid_filter: 'عامل تصفية غير صالح. أعد تحميل الصفحة.',
    suggestion_not_found: 'لم يعد هذا الاقتراح متاحًا. حدّث القائمة.',
  };

  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const arNum = n => Number(n || 0).toLocaleString('ar-SA');
  const formatDate = ms => {
    try { return new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium' }).format(new Date(ms)); }
    catch { return ''; }
  };

  const state = {
    status: 'all',
    category: 'all',
    sort: 'votes',
    q: '',
    viewer: { admin: false, csrf: null },
    items: [],
    pendingKey: null,
    pendingId: null,
    seq: 0,
  };

  const listNode = $('sg-list');
  const boardStatus = $('sg-board-status');
  const form = $('sg-form');
  const formStatus = $('sg-form-status');
  const detailInput = $('sg-input-detail');
  const charCount = $('sg-char-count');

  function setFormStatus(msg, kind = '') {
    formStatus.textContent = msg;
    formStatus.className = 'sg-form-status' + (kind ? ' is-' + kind : '');
  }

  function updateCounts(counts) {
    $('stat-total').textContent = counts.total ? arNum(counts.total) : '٠ اقتراح';
    $('stat-planned').textContent = counts.planned ? arNum(counts.planned) : '٠ مخطط';
    $('stat-progress').textContent = counts.in_progress ? arNum(counts.in_progress) : '٠ قيد التطوير';
    $('stat-shipped').textContent = counts.shipped ? arNum(counts.shipped) : '٠ منفّذ';
  }

  function renderItems(items) {
    listNode.replaceChildren();
    if (!items.length) {
      const empty = el('div', 'sg-empty');
      empty.append(el('p', '', 'لا توجد اقتراحات مطابقة لعوامل التصفية الحالية. يمكنك إرسال أول اقتراح في هذا المجال!'));
      listNode.append(empty);
      return;
    }

    for (const item of items) {
      const card = el('article', 'sg-item');
      card.dataset.suggestionId = item.id;

      const voteBtn = el('button', 'sg-vote-btn');
      voteBtn.type = 'button';
      voteBtn.setAttribute('aria-pressed', String(Boolean(item.voted)));
      voteBtn.setAttribute('aria-label', 'تأييد الاقتراح: ' + item.title);
      const voteArrow = el('span', '', item.voted ? '★ مؤيَّد' : '▲ تأييد');
      const voteCount = el('strong', '', arNum(item.votes));
      voteBtn.append(voteCount, voteArrow);
      voteBtn.onclick = () => toggleVote(item, voteBtn, voteCount, voteArrow);

      const body = el('div', 'sg-item-body');
      const meta = el('div', 'sg-item-meta');
      meta.append(
        el('span', 'sg-tag sg-status-' + item.status, statusLabels[item.status] || item.status),
        el('span', 'sg-tag sg-cat-tag', categoryLabels[item.category] || item.category),
      );
      body.append(meta, el('h3', '', item.title), el('p', '', item.detail));

      const foot = el('div', 'sg-item-foot');
      foot.append(
        el('span', '', (roleLabels[item.role] || 'مساهم') + ' · ' + (item.authorLabel || 'مساهم من نافس')),
        el('span', '', formatDate(item.createdAt)),
      );
      body.append(foot);

      if (item.adminReply) {
        const reply = el('div', 'sg-reply');
        reply.append(el('strong', '', 'رد فريق تطوير نافس'), el('p', '', item.adminReply));
        body.append(reply);
      }

      if (state.viewer.admin && state.viewer.csrf) {
        const adminBox = el('div', 'sg-admin-box');
        const row = el('div', 'sg-admin-row');
        const sel = document.createElement('select');
        sel.setAttribute('aria-label', 'تحديث حالة الاقتراح');
        for (const [val, label] of Object.entries(statusLabels)) {
          const opt = document.createElement('option');
          opt.value = val;
          opt.textContent = label;
          opt.selected = val === item.status;
          sel.append(opt);
        }
        const replyInput = document.createElement('input');
        replyInput.type = 'text';
        replyInput.maxLength = 500;
        replyInput.placeholder = 'رد فريق نافس (اختياري)…';
        replyInput.value = item.adminReply || '';
        const saveBtn = el('button', '', 'حفظ التحديث');
        saveBtn.type = 'button';
        saveBtn.onclick = async () => {
          saveBtn.disabled = true;
          try {
            const res = await fetch(`${api}/${item.id}`, {
              method: 'PATCH',
              credentials: 'same-origin',
              headers: {
                'Content-Type': 'application/json',
                'X-CSRF-Token': state.viewer.csrf,
              },
              body: JSON.stringify({ status: sel.value, adminReply: replyInput.value }),
            });
            const data = await res.json();
            if (!res.ok) throw Error(errorMessages[data.error] || 'تعذّر تحديث الاقتراح.');
            boardStatus.textContent = 'تم تحديث حالة الاقتراح وحفظ الرد.';
            await load();
          } catch (err) {
            boardStatus.textContent = err.message;
          } finally {
            saveBtn.disabled = false;
          }
        };
        row.append(sel, replyInput, saveBtn);
        adminBox.append(row);
        body.append(adminBox);
      }

      card.append(voteBtn, body);
      listNode.append(card);
    }
  }

  async function toggleVote(item, button, countNode, labelNode) {
    button.disabled = true;
    try {
      const res = await fetch(`${api}/${item.id}/vote`, {
        method: 'POST',
        credentials: 'same-origin',
      });
      const data = await res.json();
      if (!res.ok) throw Error(errorMessages[data.error] || 'تعذّر تسجيل التأييد.');
      item.voted = Boolean(data.voted);
      item.votes = Number(data.votes) || 0;
      button.setAttribute('aria-pressed', String(item.voted));
      countNode.textContent = arNum(item.votes);
      labelNode.textContent = item.voted ? '★ مؤيَّد' : '▲ تأييد';
      boardStatus.textContent = item.voted ? 'تم تسجيل تأييدك للاقتراح.' : 'تم إلغاء التأييد.';
    } catch (err) {
      boardStatus.textContent = err.message;
    } finally {
      button.disabled = false;
    }
  }

  async function load() {
    const reqSeq = ++state.seq;
    const params = new URLSearchParams({
      status: state.status,
      category: state.category,
      sort: state.sort,
      ...(state.q ? { q: state.q } : {}),
    });
    boardStatus.textContent = 'جارٍ تحديث الاقتراحات…';
    try {
      const res = await fetch(`${api}?${params}`, { credentials: 'same-origin', cache: 'no-store' });
      const data = await res.json();
      if (reqSeq !== state.seq) return;
      if (!res.ok) throw Error(errorMessages[data.error] || 'تعذّر تحميل الاقتراحات.');
      state.viewer = data.viewer || { admin: false, csrf: null };
      const statusPills = $('sg-status-pills');
      if (statusPills) {
        const existingArchived = statusPills.querySelector('button[data-status="archived"]');
        if (state.viewer.admin && !existingArchived) {
          const btn = el('button', '', 'مؤرشف');
          btn.type = 'button';
          btn.dataset.status = 'archived';
          btn.setAttribute('aria-pressed', String(state.status === 'archived'));
          statusPills.append(btn);
        } else if (!state.viewer.admin && existingArchived) {
          existingArchived.remove();
        }
      }
      state.items = data.suggestions || [];
      updateCounts(data.counts || {});
      renderItems(state.items);
      boardStatus.textContent = state.items.length
        ? `يعرض ${arNum(state.items.length)} اقتراحًا.`
        : 'لا توجد نتائج مطابقة.';
    } catch (err) {
      if (reqSeq !== state.seq) return;
      boardStatus.textContent = err.message || 'تعذّر الاتصال بالخادم.';
    }
  }

  function bindPillGroup(containerId, attr, onSelect) {
    const group = $(containerId);
    if (!group) return;
    group.addEventListener('click', event => {
      const btn = event.target.closest('button[data-' + attr + ']');
      if (!btn) return;
      for (const b of group.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === btn));
      onSelect(btn.dataset[attr]);
      load();
    });
  }

  bindPillGroup('sg-status-pills', 'status', value => { state.status = value; });
  bindPillGroup('sg-category-pills', 'category', value => { state.category = value; });

  $('sg-sort').addEventListener('change', event => {
    state.sort = event.target.value;
    load();
  });

  let searchTimer = null;
  $('sg-search').addEventListener('input', event => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.q = event.target.value.trim();
      load();
    }, 220);
  });

  detailInput.addEventListener('input', () => {
    charCount.textContent = `${arNum(detailInput.value.length)} / ${arNum(800)}`;
  });
  if (charCount) charCount.textContent = `${arNum(detailInput?.value?.length || 0)} / ${arNum(800)}`;

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const title = $('sg-input-title').value.trim();
    const detail = detailInput.value.trim();
    const category = $('sg-input-category').value;
    const role = $('sg-input-role').value;
    const authorLabel = $('sg-input-author').value.trim();

    if (title.length < 6) {
      setFormStatus('اكتب عنوانًا واضحًا من 6 أحرف على الأقل.', 'error');
      $('sg-input-title').focus();
      return;
    }
    if (detail.length < 15) {
      setFormStatus('اشرح فكرتك بـ 15 حرفًا على الأقل لتسهيل تنفيذها.', 'error');
      detailInput.focus();
      return;
    }

    const payloadKey = JSON.stringify({ title, detail, category, role, authorLabel });
    if (state.pendingKey !== payloadKey) {
      state.pendingKey = payloadKey;
      state.pendingId = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    }
    const submitBtn = $('sg-submit');
    submitBtn.disabled = true;
    setFormStatus('جارٍ إرسال الاقتراح…');
    try {
      const res = await fetch(api, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title, detail, category, role, authorLabel, requestId: state.pendingId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw Error(errorMessages[data.error] || 'تعذّر حفظ الاقتراح.');
      form.reset();
      charCount.textContent = '0 / 800';
      state.pendingKey = null;
      state.pendingId = null;
      setFormStatus('شكرًا لمشاركتك! أُضيف اقتراحك إلى اللوحة وسُجّل أول تأييد له.', 'ok');
      state.status = 'all';
      state.category = 'all';
      state.sort = 'newest';
      $('sg-sort').value = 'newest';
      for (const b of document.querySelectorAll('#sg-status-pills button')) b.setAttribute('aria-pressed', String(b.dataset.status === 'all'));
      for (const b of document.querySelectorAll('#sg-category-pills button')) b.setAttribute('aria-pressed', String(b.dataset.category === 'all'));
      await load();
    } catch (err) {
      setFormStatus(err.message, 'error');
    } finally {
      submitBtn.disabled = false;
    }
  });

  load();
})();
