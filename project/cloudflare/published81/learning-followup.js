(function personalLearningFollowup() {
  'use strict';
  if (window.NafsLearningFollowup) return;

  const VERSION = 'published81-personal-followup-v1';
  const PREFIX = 'nafs-public81-followup-v1:';
  const LIMITS = Object.freeze({records: 120, text: 2000, raw: 900000});
  const paths = {g3: ['math', 'reading'], g6: ['math', 'reading', 'science'], g9: ['math', 'reading', 'science']};
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));
  const clean = value => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  const normalizeName = value => clean(value).normalize('NFKC').replace(/[\u064b-\u065f\u0670ـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/\s+/g, ' ');
  const pathOK = (grade, subject) => Boolean(paths[grade]?.includes(subject));
  const dateOK = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const localDate = (date = new Date()) => String(date.getFullYear()).padStart(4, '0') + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
  const empty = () => ({version: 1, records: {}});
  const isObject = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const drafts = new Map();
  let serial = 0, catalogPromise, catalogValue, queued = false, stopped = false;

  function scope() {
    const changed = {key: null, kind: 'changed', label: 'تغيّر الحساب أو لم يكتمل التحقق منه. أعد التحقق قبل حفظ التطبيق.'};
    if (stopped) return changed;
    const review = window.NafsReviewContext;
    if (review !== undefined && review !== null) {
      // The private gateway provides an opaque account scope. Never fall back
      // to browser-wide work while that gateway cannot verify the current user.
      let verified = false;
      try {verified = /^[a-f0-9]{32}$/.test(review.scope || '') && typeof review.isCurrent === 'function' && review.isCurrent() === true;} catch { /* A failed identity check must deny writes. */ }
      if (!verified) return changed;
      return {key: PREFIX + 'native-review-' + review.scope, kind: 'account', label: 'تطبيقات شخصية لهذا الحساب في المساحة الخاصة، محفوظة على هذا المتصفح. لا تُرسل إلى المعلم ولا تُزامن تلقائيًا.'};
    }
    const session = window.nafsSession;
    if (session?.isCurrent && !session.isCurrent()) return changed;
    if (session?.authenticated === true && /^account-[a-f0-9]{64}$/.test(session.scope || '')) {
      return {key: PREFIX + session.scope, kind: 'account', label: 'تطبيقات شخصية لهذا الحساب، محفوظة على هذا المتصفح. لا تُرسل إلى المعلم ولا تُزامن تلقائيًا.'};
    }
    return {key: PREFIX + 'browser', kind: 'browser', label: 'تطبيقات شخصية محفوظة في هذا المتصفح فقط، ويمكن لمستخدم هذا المتصفح رؤيتها. لا تُرسل إلى المعلم.'};
  }

  function skillKey(skill) {
    return skill.grade + '|' + skill.subject + '|' + (skill.skillId ? 'id:' + skill.skillId : 'name:' + normalizeName(skill.name || skill.skill));
  }

  function safeLink(value, kind) {
    if (typeof value !== 'string' || value.length > 400) return null;
    const pattern = kind === 'activity'
      ? /^\/#activity\/[a-zA-Z0-9_-]{1,160}\/[a-z]{1,30}$/
      : /^\/#improvement\/(g3|g6|g9)\/(math|reading|science)\/[a-zA-Z0-9_-]{1,160}$/;
    return pattern.test(value) ? value : null;
  }

  function linkMatchesPath(value, grade, subject) {
    return value === null || Boolean(safeLink(value, 'skill') && value.startsWith('/#improvement/' + grade + '/' + subject + '/'));
  }

  function normalizeState(value) {
    if (!isObject(value) || value.version !== 1 || !isObject(value.records) || Object.keys(value.records).length > LIMITS.records) throw Error('invalid_followup_state');
    if (Object.keys(value).some(key => !['version', 'records'].includes(key))) throw Error('invalid_followup_state');
    const records = {};
    for (const [key, row] of Object.entries(value.records)) {
      if (!isObject(row) || !pathOK(row.grade, row.subject) || typeof row.skill !== 'string' || !row.skill.trim() || row.skill.length > 160 || row.skill !== clean(row.skill) || typeof row.skillId !== 'string' || row.skillId.length > 160 || typeof row.text !== 'string' || !row.text.trim() || row.text.length > LIMITS.text || row.text !== clean(row.text) || typeof row.reviewOn !== 'string' || row.reviewOn && !dateOK(row.reviewOn) || !Number.isSafeInteger(row.updatedAt) || row.updatedAt < 0 || key !== skillKey({...row, name: row.skill})) throw Error('invalid_followup_record');
      if (Object.keys(row).some(field => !['grade', 'subject', 'skillId', 'skill', 'text', 'reviewOn', 'updatedAt', 'skillURL', 'activityURL'].includes(field))) throw Error('invalid_followup_record');
      if (!linkMatchesPath(row.skillURL, row.grade, row.subject) || row.activityURL !== null && !safeLink(row.activityURL, 'activity')) throw Error('invalid_followup_link');
      records[key] = {...row};
    }
    return {version: 1, records};
  }

  function read() {
    const current = scope();
    if (!current.key) return {ok: false, code: 'account_changed', state: empty(), scope: current};
    try {
      const raw = localStorage.getItem(current.key);
      if (raw === null) return {ok: true, state: empty(), scope: current};
      if (raw.length > LIMITS.raw) throw Error('state_too_large');
      return {ok: true, state: normalizeState(JSON.parse(raw)), scope: current};
    } catch (error) {
      return {ok: false, code: error instanceof SyntaxError || /^invalid_|state_too_large/.test(error?.message || '') ? 'invalid_saved_work' : 'storage_unavailable', state: empty(), scope: current};
    }
  }

  function findRecord(state, skill) {
    const direct = state.records[skillKey(skill)];
    if (direct) return {key: skillKey(skill), record: direct};
    const matches = Object.entries(state.records).filter(([, row]) => row.grade === skill.grade && row.subject === skill.subject && normalizeName(row.skill) === normalizeName(skill.name) && (!row.skillId || !skill.skillId));
    return matches.length === 1 ? {key: matches[0][0], record: matches[0][1]} : null;
  }

  function saveRecord(skill, value, {expectedUpdatedAt = null, expectedKey = null} = {}) {
    if (!skill || !pathOK(skill.grade, skill.subject) || typeof skill.name !== 'string' || !clean(skill.name) || clean(skill.name).length > 160 || skill.skillId !== undefined && (typeof skill.skillId !== 'string' || skill.skillId.length > 160 || skill.skillId !== clean(skill.skillId)) || typeof value?.text !== 'string' || value.text.length > LIMITS.text || !clean(value.text) || value.reviewOn !== undefined && (typeof value.reviewOn !== 'string' || value.reviewOn && !dateOK(value.reviewOn)) || skill.links?.skillURL && !linkMatchesPath(skill.links.skillURL, skill.grade, skill.subject)) return {ok: false, code: 'invalid_work'};
    const saved = read();
    if (!saved.ok) return saved;
    if (expectedKey && saved.scope.key !== expectedKey) return {ok: false, code: 'account_changed'};
    const key = skillKey(skill), existing = findRecord(saved.state, skill);
    if (existing && existing.record.updatedAt !== expectedUpdatedAt) return {ok: false, code: 'work_changed'};
    if (!existing && expectedUpdatedAt !== null) return {ok: false, code: 'work_changed'};
    if (!existing && Object.keys(saved.state.records).length >= LIMITS.records) return {ok: false, code: 'work_limit'};
    const record = {
      grade: skill.grade, subject: skill.subject, skillId: String(skill.skillId || ''), skill: clean(skill.name),
      // Two tabs can save during the same millisecond. A newer revision must
      // still receive a distinct value so a stale editor cannot overwrite it.
      text: clean(value.text), reviewOn: value.reviewOn || '', updatedAt: Math.max(Date.now(), (existing?.record.updatedAt ?? -1) + 1),
      skillURL: safeLink(skill.links?.skillURL || null, 'skill'), activityURL: safeLink(skill.links?.activityURL || null, 'activity'),
    };
    const next = {version: 1, records: {...saved.state.records}};
    if (existing && existing.key !== key) delete next.records[existing.key];
    next.records[key] = record;
    try {
      const serialized = JSON.stringify(normalizeState(next));
      if (serialized.length > LIMITS.raw) return {ok: false, code: 'work_limit'};
      if (scope().key !== saved.scope.key) return {ok: false, code: 'account_changed'};
      localStorage.setItem(saved.scope.key, serialized);
      const durable = localStorage.getItem(saved.scope.key);
      if (durable !== serialized) return {ok: false, code: 'storage_unavailable'};
      return {ok: true, record, key, scope: saved.scope};
    } catch {
      return {ok: false, code: 'storage_unavailable'};
    }
  }

  function dueReviews(state, {grade, subject, today = localDate()} = {}) {
    return Object.values(state.records).filter(row => row.reviewOn && row.reviewOn <= today && (!grade || row.grade === grade) && (!subject || row.subject === subject)).sort((a, b) => a.reviewOn.localeCompare(b.reviewOn) || b.updatedAt - a.updatedAt);
  }

  function validateCatalog(value) {
    if (!Array.isArray(value?.questions) || value.questions.length > 5000 || !Array.isArray(value.units) || value.units.length > 1000 || new Set(value.questions.map(q => q?.id)).size !== value.questions.length || value.questions.some(q => !q?.id || !pathOK(q.grade, q.subject))) throw Error('catalog_unavailable');
    return value;
  }

  async function catalog() {
    if (catalogValue) return catalogValue;
    const context = window.nafsLearning?.context?.(), units = window.nafsActivities?.units?.();
    if (context?.bank?.questions && Array.isArray(units)) return validateCatalog({questions: context.bank.questions, units});
    if (!catalogPromise) catalogPromise = fetch('/easy-plan-resource-index.json', {signal: AbortSignal.timeout(12000)}).then(async response => {
      if (!response.ok) throw Error('catalog_unavailable');
      catalogValue = validateCatalog(await response.json()); return catalogValue;
    }).catch(error => {catalogPromise = null; throw error;});
    return catalogPromise;
  }

  function skillsForOutcome(input, model, sourceCatalog) {
    if (!model?.total || !window.NafsOutcome?.analysis) return [];
    const metadata = new Map((sourceCatalog?.questions || []).map(q => [q.id, q]));
    const enriched = input.questions.map(q => ({...q, skillId: q.skillId || metadata.get(q.id)?.skillId, skill: q.skill || metadata.get(q.id)?.skill}));
    const detailed = window.NafsOutcome.analysis(enriched, input.answers, input);
    return detailed.skills.map(skill => ({...skill, links: sourceCatalog ? window.NafsOutcome.resourceLinks(skill, sourceCatalog) : null, needsSupport: skill.wrong + skill.unanswered > 0}));
  }

  function taskFor(skill) {
    if (skill.needsSupport) return skill.subject === 'reading'
      ? 'اكتب الدليل من النص الذي يساعدك على تصحيح الإجابة، وفسّر سبب اختيارك.'
      : skill.subject === 'science' ? 'فسّر المفهوم الذي راجعته، واكتب مثالًا يساعدك على التحقق من فهمه.'
        : 'اكتب الخطوة التي صححتها في الحل، وكيف تحققت من الناتج بطريقة أخرى.';
    return skill.subject === 'reading' ? 'اكتب دليلًا آخر يدعم الفكرة، ثم اقترح عنوانًا وفسّر اختيارك.'
      : skill.subject === 'science' ? 'اكتب تطبيقًا للمفهوم في الحياة اليومية، وفسّر متى ينطبق.'
        : 'غيّر أحد معطيات المثال، وحل التطبيق الجديد ثم تحقّق من الناتج.';
  }

  function errorMessage(code) {
    return ({invalid_work: 'اكتب تطبيقًا لا يزيد على ٢٠٠٠ حرف، وراجع التاريخ المختار.', storage_unavailable: 'تعذّر الحفظ على هذا المتصفح. بقي نصك في الحقل؛ أعد المحاولة أو احتفظ بنسخة منه.', invalid_saved_work: 'تعذّر استعادة سجل التطبيقات؛ لن نستبدله بسجل جديد. احتفظ بنصك الحالي وأعد المحاولة.', account_changed: 'تغيّر الحساب. حدّث الصفحة قبل حفظ التطبيق.', work_changed: 'تغيّر هذا التطبيق في تبويب آخر. بقي نصك هنا؛ حمّل المحفوظ لمراجعته قبل التعديل.', work_limit: 'وصل السجل إلى حد الحفظ المحلي. احتفظ بنسخة من تطبيقاتك قبل إضافة تطبيق آخر.'})[code] || 'تعذّر حفظ التطبيق. حاول مجددًا.';
  }

  function mount(container, skills, {source = 'outcome', current = () => true, catalogError = false} = {}) {
    if (!container?.isConnected || !skills.length || !current()) return null;
    const identity = scope();
    const existingPanel = container.querySelector('[data-personal-followup]');
    if (existingPanel) return existingPanel;
    const panel = document.createElement('section'), id = 'personal-followup-' + (++serial);
    panel.className = 'learning-followup'; panel.setAttribute('data-personal-followup', VERSION); panel.setAttribute('aria-labelledby', id + '-title');
    panel.innerHTML = '<h3 id="' + id + '-title">طبّق الفكرة وحدّد مراجعتك</h3><p class="followup-intro">سجّل تطبيقًا شخصيًا بعد الشرح أو النشاط. حفظ العمل أو فتح المراجعة لا يغيّر الدرجة ولا يثبت الإتقان.</p><p class="followup-storage" data-followup-storage>' + escape(identity.label) + '</p>' +
      '<form data-followup-form><label for="' + id + '-skill">المهارة</label><select id="' + id + '-skill" data-followup-skill>' + skills.map((skill, index) => '<option value="' + index + '">' + escape(skill.name) + '</option>').join('') + '</select><p class="followup-task" data-followup-task></p>' +
      '<label for="' + id + '-text">تفسيرك أو ما أنجزته في التطبيق</label><textarea id="' + id + '-text" data-followup-text rows="4" maxlength="2000" required></textarea><label for="' + id + '-date">موعد مراجعة تختاره — اختياري</label><input id="' + id + '-date" data-followup-date type="date"><p class="followup-caption">هذا موعد في سجلك الشخصي، وليس إشعارًا مجدولًا أو تسليمًا للمعلم.</p><div class="followup-actions"><button type="submit" data-followup-save>حفظ التطبيق</button><button type="button" data-followup-load>استبدال النص بالمحفوظ</button></div><p data-followup-status role="status" aria-live="polite"></p></form><div data-followup-handoff></div><div data-followup-due></div>';
    container.append(panel);
    const select = panel.querySelector('[data-followup-skill]'), text = panel.querySelector('[data-followup-text]'), date = panel.querySelector('[data-followup-date]'), status = panel.querySelector('[data-followup-status]'), form = panel.querySelector('[data-followup-form]'), button = panel.querySelector('[data-followup-save]');
    let selectedIndex = 0, expectedUpdatedAt = null;
    const activeSkill = () => skills[selectedIndex];
    const viewCurrent = () => current() && panel.isConnected && scope().key === identity.key && Boolean(identity.key);
    const draftKey = skill => identity.key + '|' + skillKey(skill);
    // A draft remains based on the revision the user actually loaded. Switching
    // skills must not silently approve replacing work saved in another tab.
    const capture = () => drafts.set(draftKey(activeSkill()), {text: text.value, reviewOn: date.value, expectedUpdatedAt});
    function refreshDue() {
      const saved = read(), due = saved.ok ? dueReviews(saved.state, {grade: activeSkill().grade, subject: activeSkill().subject}) : [];
      panel.querySelector('[data-followup-due]').innerHTML = due.length ? '<h4>مراجعات حان موعدها</h4><ul>' + due.slice(0, 5).map(row => '<li><span>' + escape(row.skill) + ' · <bdi dir="ltr">' + escape(row.reviewOn) + '</bdi></span>' + (row.skillURL ? '<a href="' + escape(row.skillURL) + '">افتح خطة المهارة</a>' : '') + '</li>').join('') + '</ul><p class="followup-caption">الموعد للتنظيم فقط؛ عدّله من التطبيق المحفوظ بعد المراجعة.</p>' : '';
    }
    function fill({reload = false} = {}) {
      const skill = activeSkill(), saved = read(), matched = saved.ok ? findRecord(saved.state, skill) : null, draft = !reload && drafts.get(draftKey(skill));
      expectedUpdatedAt = draft ? draft.expectedUpdatedAt : matched?.record.updatedAt ?? null;
      text.value = draft ? draft.text : matched?.record.text || ''; date.value = draft ? draft.reviewOn : matched?.record.reviewOn || '';
      panel.querySelector('[data-followup-task]').textContent = taskFor(skill);
      button.disabled = !identity.key || !viewCurrent();
      status.textContent = !saved.ok ? errorMessage(saved.code) : draft ? 'نصك الحالي لم يُحفظ بعد.' : matched ? 'استعدنا تطبيقك المحفوظ لهذه المهارة. يمكنك مراجعته وتعديله.' : '';
      const handoff = panel.querySelector('[data-followup-handoff]');
      if (source === 'plan') handoff.innerHTML = '<button type="button" data-followup-check>انتقل إلى خطوة القياس</button><p class="followup-caption">الزر التالي تابع لخطة المهارة الحالية. إذا نفدت البدائل فالمتاح مراجعة متكررة؛ الدرجة السابقة تبقى كما هي.</p>';
      else handoff.innerHTML = skill.links?.skillURL ? '<a href="' + escape(skill.links.skillURL) + '" data-followup-plan>تابع إلى خطة المهارة</a><p class="followup-caption">الشرح والتدريب وإعادة القياس في الخطة نفسها. احفظ تطبيقك لاستعادته لاحقًا. تكرار السؤال لا يثبت تحسنًا مستقلًا.</p>' : '<p class="followup-caption">' + (catalogError ? 'تعذّر تحميل ربط المهارة بالتدريب. يمكنك حفظ تطبيقك الآن.' : 'لا يوجد رابط تدريب مطابق متاح لهذه المهارة حاليًا.') + '</p>' + (catalogError ? '<button type="button" data-followup-retry-links>إعادة تحميل روابط التدريب</button>' : '');
      handoff.querySelector('[data-followup-plan]')?.addEventListener('click', event => {
        if (!viewCurrent()) {event.preventDefault(); status.textContent = errorMessage('account_changed'); return;}
        // Keep the student's notes and one continuous learning journey in this tab.
        // A full document navigation would discard the in-memory draft.
        if (typeof window.nafsUI?.navigate !== 'function') return;
        event.preventDefault(); capture();
        window.nafsUI.navigate(skill.links.skillURL.slice(1), {refresh: true});
      });
      handoff.querySelector('[data-followup-check]')?.addEventListener('click', () => {
        if (!viewCurrent()) return;
        const target = document.querySelector('#learningArea [data-improve-purpose="assessment"], #learningArea [data-improve-purpose="reassessment"]');
        if (!target) {status.textContent = 'تعذّر العثور على خطوة القياس. افتح خطة المهارة مجددًا.'; return;}
        target.scrollIntoView({block: 'center', behavior: 'auto'}); target.focus({preventScroll: true});
      });
      handoff.querySelector('[data-followup-retry-links]')?.addEventListener('click', async event => {
        if (!viewCurrent()) return;
        const retryButton = event.currentTarget;
        capture(); retryButton.disabled = true; status.textContent = 'جارٍ تحميل روابط التدريب…';
        try {
          const nextCatalog = await catalog(); if (!viewCurrent()) return;
          for (const row of skills) row.links = window.NafsOutcome.resourceLinks(row, nextCatalog);
          catalogError = false; fill();
        } catch {if (viewCurrent()) status.textContent = 'لم يكتمل تحميل الروابط. بقي نص تطبيقك في الحقل؛ يمكنك المحاولة مجددًا.';}
        finally {if (retryButton.isConnected) retryButton.disabled = false;}
      });
      refreshDue();
    }
    select.onchange = () => {capture(); const next = Number(select.value); if (Number.isInteger(next) && skills[next]) {selectedIndex = next; fill();}};
    text.oninput = date.oninput = () => {capture(); status.textContent = 'لم يُحفظ هذا التعديل بعد.';};
    panel.querySelector('[data-followup-load]').onclick = () => {if (!viewCurrent()) {status.textContent = errorMessage('account_changed'); return;} drafts.delete(draftKey(activeSkill())); fill({reload: true});};
    form.onsubmit = event => {
      event.preventDefault();
      if (!viewCurrent()) {status.textContent = errorMessage('account_changed'); return;}
      capture();
      const result = saveRecord(activeSkill(), {text: text.value, reviewOn: date.value}, {expectedUpdatedAt, expectedKey: identity.key});
      status.textContent = result.ok ? 'حُفظ تطبيقك وموعد المراجعة على هذا المتصفح. الدرجة الأصلية لم تتغير.' : errorMessage(result.code);
      if (result.ok) {expectedUpdatedAt = result.record.updatedAt; drafts.delete(draftKey(activeSkill())); refreshDue();}
    };
    fill();
    return panel;
  }

  async function mountOutcome(host, input, model, token) {
    const valid = () => host.isConnected && host._outcomeToken === token && (!input.current || input.current());
    if (!valid() || !model?.total) return;
    let sourceCatalog = null, failed = false;
    try {sourceCatalog = await catalog();} catch {failed = true;}
    if (!valid()) return;
    const skills = skillsForOutcome(input, model, sourceCatalog);
    mount(host, skills, {current: valid, catalogError: failed});
  }

  function installOutcome() {
    const outcome = window.NafsOutcome;
    if (!outcome || typeof outcome.render !== 'function' || outcome.render._personalFollowup) return false;
    const original = outcome.render;
    const decorated = async function renderWithPersonalFollowup(host, input) {
      const pending = original.call(this, host, input), token = host._outcomeToken;
      const model = await pending;
      try {await mountOutcome(host, input, model, token);} catch { /* Optional notes must never replace or invalidate an assessment result. */ }
      return model;
    };
    decorated._personalFollowup = VERSION; outcome.render = decorated; return true;
  }

  function scanPlan() {
    const match = String(location.hash || '').match(/^#improvement\/(g3|g6|g9)\/(math|reading|science)\/([a-zA-Z0-9_-]{1,160})$/);
    if (!match || !pathOK(match[1], match[2])) return;
    const context = window.nafsLearning?.context?.(), bank = context?.bank;
    const requested = bank?.questions?.find(q => q.id === match[3] && q.grade === match[1] && q.subject === match[2]);
    const host = document.querySelector('#learningArea .improve-followup');
    if (!requested || !host || host.querySelector('[data-personal-followup]')) return;
    const anchor = bank.questions.find(q => q.id === requested.baseQuestionId) || requested;
    const units = window.nafsActivities?.units?.() || [], state = window.nafsLearning.getState();
    const plan = window.NafsImprovementCore?.plan?.(bank, units, state, match[1], match[2], requested.id);
    const skill = {grade: match[1], subject: match[2], name: anchor.skill, skillId: anchor.skillId || '', needsSupport: !plan || ['initial', 'review', 'incomplete', 'independent'].includes(plan.evidence?.status), links: {skillURL: '/#improvement/' + match[1] + '/' + match[2] + '/' + anchor.id}};
    const hash = location.hash;
    mount(host, [skill], {source: 'plan', current: () => location.hash === hash && host.isConnected});
  }

  function scan() {installOutcome(); scanPlan();}
  function schedule() {if (queued) return; queued = true; queueMicrotask(() => {queued = false; scan();});}
  function stop() {
    stopped = true;
    document.querySelectorAll('[data-personal-followup]').forEach(panel => {
      panel.querySelectorAll('input,textarea,select,button').forEach(field => {field.disabled = true;});
      const status = panel.querySelector('[data-followup-status]'); if (status) status.textContent = errorMessage('account_changed');
    });
  }

  window.NafsLearningFollowup = Object.freeze({version: VERSION, limits: LIMITS, scope, localDate, dateOK, skillKey, normalizeState, read, saveRecord, findRecord, dueReviews, skillsForOutcome, taskFor, mount, installOutcome, scanPlan});
  installOutcome();
  for (const event of ['hashchange', 'nafs-navigation', 'nafs-learning-hydrated', 'nafs:learning-completed']) window.addEventListener(event, schedule);
  window.addEventListener('nafs-session-changed', stop);
  window.addEventListener('storage', event => {if (event.key === scope().key) schedule();});
  function start() {
    scan();
    if (typeof MutationObserver === 'function' && document.body) new MutationObserver(records => {
      if (records.length && records.every(record => record.target?.closest?.('[data-personal-followup]'))) return;
      schedule();
    }).observe(document.body, {childList: true, subtree: true});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true}); else start();
})();
