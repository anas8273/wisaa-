'use strict';
(() => {
  const roleFilter = document.querySelector('.role-filter');
  const searchForm = document.querySelector('.faq-search');
  const searchInput = document.querySelector('#faq-search-input');
  const clearButton = document.querySelector('#clear-search');
  const resetButton = document.querySelector('#reset-faq');
  const count = document.querySelector('#faq-count');
  const empty = document.querySelector('#no-results');
  const list = document.querySelector('.faq-list');
  const grid = document.querySelector('.guide-grid');
  const roleStatus = document.querySelector('#role-status');
  if (!roleFilter || !searchForm || !searchInput || !count || !list || !grid) return;

  const roleNames = { all: 'جميع الأدوار', student: 'الطالب', teacher: 'المعلم', school: 'المنسق وقائد المدرسة' };
  const buttons = [...roleFilter.querySelectorAll('[data-role]')];
  const guides = [...grid.querySelectorAll('[data-guide-role]')];
  const normalize = value => String(value).toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/ـ/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ').trim();
  const questions = [...list.querySelectorAll('.faq-item')].map(element => ({
    element,
    roles: (element.dataset.roles || 'all').split(' '),
    text: normalize(element.textContent + ' ' + (element.dataset.search || ''))
  }));
  const number = value => Number(value).toLocaleString('ar-SA');
  let role = 'all';

  function updateQuestions() {
    const words = normalize(searchInput.value).split(' ').filter(Boolean);
    let visible = 0;
    for (const question of questions) {
      const roleMatch = role === 'all' || question.roles.includes('all') || question.roles.includes(role);
      const queryMatch = words.every(word => question.text.includes(word));
      question.element.hidden = !(roleMatch && queryMatch);
      if (!question.element.hidden) visible++;
    }
    count.textContent = number(visible) + ' من ' + number(questions.length) + ' سؤالًا' + (role === 'all' ? '' : ' · ' + roleNames[role]);
    empty.hidden = visible > 0;
    list.hidden = visible === 0;
    clearButton.hidden = searchInput.value.length === 0;
  }

  function setRole(nextRole, announce = true) {
    role = Object.prototype.hasOwnProperty.call(roleNames, nextRole) ? nextRole : 'all';
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.role === role));
    for (const guide of guides) guide.hidden = role !== 'all' && guide.dataset.guideRole !== role;
    grid.dataset.filtered = String(role !== 'all');
    if (announce) roleStatus.textContent = role === 'all' ? 'يُعرض دليل جميع الأدوار.' : 'يُعرض دليل ' + roleNames[role] + ' والأسئلة المناسبة له.';
    updateQuestions();
  }

  for (const button of buttons) button.addEventListener('click', () => setRole(button.dataset.role));
  searchInput.addEventListener('input', updateQuestions);
  searchForm.addEventListener('submit', event => {
    event.preventDefault();
    updateQuestions();
  });
  clearButton.addEventListener('click', () => {
    searchInput.value = '';
    updateQuestions();
    searchInput.focus();
  });
  resetButton.addEventListener('click', () => {
    searchInput.value = '';
    setRole('all');
    searchInput.focus();
  });

  function revealLinkedContent() {
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
    const guide = guides.find(item => id === item.dataset.guideRole || id === item.dataset.guideRole + '-title');
    if (guide) {
      searchInput.value = '';
      setRole(guide.dataset.guideRole);
      guide.querySelector('h3')?.focus({ preventScroll: true });
      guide.scrollIntoView({ block: 'start' });
      return;
    }
    const target = questions.find(question => question.element.id === id);
    if (!target) return;
    searchInput.value = '';
    setRole('all', false);
    target.element.open = true;
    target.element.querySelector('summary')?.focus({ preventScroll: true });
    target.element.scrollIntoView({ block: 'start' });
  }

  roleFilter.hidden = false;
  searchForm.hidden = false;
  setRole('all', false);
  revealLinkedContent();
  window.addEventListener('hashchange', revealLinkedContent);

  // Expand only the currently visible questions while printing; restore the reader's state afterwards.
  let openBeforePrint = null;
  window.addEventListener('beforeprint', () => {
    if (openBeforePrint) return;
    openBeforePrint = questions.map(question => question.element.open);
    questions.forEach(question => { if (!question.element.hidden) question.element.open = true; });
  });
  window.addEventListener('afterprint', () => {
    if (!openBeforePrint) return;
    questions.forEach((question, index) => { question.element.open = openBeforePrint[index]; });
    openBeforePrint = null;
  });
})();
