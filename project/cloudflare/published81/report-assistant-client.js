'use strict';
(() => {
  const examples = [
    ['ملخّص النتائج', 'لخّص نتائج هذا التكليف وحدّد المهارة التي تحتاج إلى دعم'],
    ['خطة علاجية', 'جهّز خطة علاجية أسبوعية لهذا التكليف'],
    ['اختبار متابعة', 'جهّز اختبار متابعة بأسئلة جديدة لهذا التكليف'],
    ['النتائج والخطة والاختبار', 'لخّص النتائج واقترح خطة علاجية وجهّز اختبار متابعة بأسئلة جديدة']
  ];
  const idPattern = /^[a-f0-9]{32}$/;
  const selectedSkillRequest = 'جهّز خطة علاجية أسبوعية واختبار متابعة بأسئلة جديدة للمهارة المحددة';
  const revisionPattern = /^[a-f0-9]{64}$/;
  const formatNumber = new Intl.NumberFormat('ar-SA', {maximumFractionDigits: 1});
  const n = value => formatNumber.format(value);
  const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  const newRequestId = () => hex(crypto.getRandomValues(new Uint8Array(16)));

  const errors = {
    login_required: 'انتهت جلسة المعلم. سجّل الدخول من جديد لفتح التقرير.',
    subscription_required: 'يتطلب هذا الإجراء اشتراكًا مفعّلًا.',
    assignment_not_found: 'التكليف غير متاح. افتح تكليفًا قائمًا من لوحة المعلم.',
    invalid_prompt: 'اكتب طلبًا واضحًا من الأمثلة أو بصياغتك.',
    invalid_report_skill: 'اختر مهارة من التقرير وحدّث النتائج إذا تغيّرت القائمة.',
    report_skill_not_found: 'المهارة غير متاحة في هذا التقرير. حدّث النتائج واختر مهارة من القائمة.',
    draft_stale: 'تغيّرت نتائج التكليف أو أسئلة المتابعة. أعد تنفيذ الطلب وراجع النتيجة المحدثة.',
    assignment_limit_or_conflict: 'تعذّر الإنشاء بسبب تعارض أو بلوغ حد التكليفات. حدّث النتائج والتحقّق من سجل المتابعات قبل إصدار اختبار جديد.',
    rate_limited: 'وصلت إلى حد المحاولات المؤقت. انتظر قليلًا ثم أعد المحاولة.',
    too_many_attempts: 'وصلت إلى حد المحاولات المؤقت. انتظر قليلًا ثم أعد المحاولة.'
  };
  const staleCodes = new Set([
    'draft_stale', 'invalid_remediation', 'invalid_questions', 'invalid_report_skill', 'report_skill_not_found',
    'remediation_unavailable', 'remediation_mismatch', 'content_withdrawn', 'assignment_not_found'
  ]);

  function element(tag, value, attributes = {}) {
    const node = document.createElement(tag);
    if (value != null) node.textContent = value;
    for (const [key, attr] of Object.entries(attributes)) node.setAttribute(key, attr);
    return node;
  }

  function sameIds(left, right) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length &&
      left.every((id, index) => id === right[index]);
  }

  function activityKeys(activities) {
    return (activities || []).map(({id, mode}) => JSON.stringify([id, mode]));
  }

  function textList(values) {
    const list = element('ol');
    for (const value of values) list.append(element('li', value));
    return list;
  }

  function resultSection(title, label) {
    const section = element('section', null, {'class': 'report-assistant-result', [label]: ''});
    section.append(element('h3', title));
    return section;
  }

  function showSummary(summary) {
    const section = resultSection('ملخص النتائج', 'data-report-assistant-summary');
    const facts = element('dl');
    const pairs = [
      ['التكليف', summary.title],
      ['المجموعة', summary.className],
      ['التسليمات', n(summary.submittedCount)]
    ];
    if (summary.rosterCount != null) pairs.push(['عدد الطلاب المسجلين', n(summary.rosterCount)]);
    for (const [label, value] of pairs) {
      const row = element('div');
      row.append(element('dt', label), element('dd', value));
      facts.append(row);
    }
    section.append(facts);
    const skill = summary.selectedSkill || summary.weakestSkill;
    if (skill) {
      const sentence = element('p', summary.selectedSkill ? 'المهارة المحددة ' : 'المهارة ذات أقل نسبة إجابات صحيحة ');
      sentence.append(element('strong', skill.label), document.createTextNode(skill.attemptCount > 0
        ? `، ${n(skill.correctCount)} من ${n(skill.attemptCount)} إجابة صحيحة (${n(skill.percent)}٪).`
        : ' · بانتظار تسليم نهائي.'));
      section.append(sentence);
      if (summary.selectedSkill && Number.isInteger(skill.affectedCount)) {
        section.append(element('p', `طلاب يحتاجون إلى متابعة في هذه المهارة ${n(skill.affectedCount)}.`));
      }
    }
    return section;
  }

  function showPlan(plan) {
    const section = resultSection('خطة علاجية أسبوعية', 'data-report-assistant-plan');
    if (plan.skillLabel) section.append(element('p', 'المهارة المستهدفة هي ' + plan.skillLabel + '.'));
    section.append(textList(plan.steps));
    return section;
  }

  function renderQuestion(question) {
    const row = element('li', null, {'data-report-assistant-question': ''});
    if (question.passage?.body) {
      const passage = element('div', null, {'class': 'report-assistant-passage'});
      passage.append(element('h4', question.passage.title || 'نص السؤال'), element('p', question.passage.body));
      row.append(passage);
    }
    row.append(element('p', question.text, {'class': 'report-assistant-question-text'}));
    if (question.stimulus) {
      const visual = window.NafsQuestionVisuals;
      if (!visual?.validate(question.stimulus)) return null;
      // This is the existing renderer for validated bank images and tables.
      row.insertAdjacentHTML('beforeend', visual.render({stimulus: question.stimulus}));
    }
    row.append(textList(question.options));
    return row;
  }

  function stale() {
    const error = new Error(errors.draft_stale);
    error.code = 'draft_stale';
    return error;
  }

  function mount({id, ownerId, report, current, showRoster, paidAction, api, message}) {
    const host = document.querySelector('#workspace #reportContent');
    if (!host || !idPattern.test(id) || !ownerId ||
      host.previousElementSibling?.matches('[data-report-assistant]')) return;

    const panel = element('section', null, {
      'class': 'panel no-print report-assistant', 'data-report-assistant': '', 'aria-labelledby': 'report-assistant-title'
    });
    const title = element('h2', 'مساعد المعلم', {id: 'report-assistant-title'});
    const description = element('p', 'اختر مهارة أو اطلب ملخّصًا أو خطة أو اختبار متابعة من نتائج هذا التكليف.', {
      id: 'report-assistant-scope', 'class': 'muted'
    });
    const form = element('form');
    const skillOptions = report ? window.NafsAnalytics?.analyze(report, '')?.skills ?? [] : [];
    const scopeLabel = element('label', 'المهارة المستهدفة', {for: 'report-assistant-skill', 'class': 'field'});
    const scope = element('select', null, {id: 'report-assistant-skill', 'data-report-assistant-skill': ''});
    scope.append(element('option', 'اقتراح تلقائي من نتائج المجموعة', {value: ''}));
    for (const skill of skillOptions.filter(item => item.affected > 0)) {
      scope.append(element('option', `${skill.name} · ${skill.group} · ${n(skill.affected)} تحتاج متابعة`, {value: skill.key}));
    }
    scopeLabel.append(scope);
    const label = element('label', 'طلبك للمساعد', {for: 'report-assistant-prompt', 'class': 'field'});
    const prompt = element('textarea', null, {
      id: 'report-assistant-prompt', rows: '2', maxlength: '400', required: '',
      'aria-describedby': description.id, 'data-report-assistant-prompt': ''
    });
    label.append(prompt);
    const shortcuts = element('div', null, {'class': 'actions report-assistant-examples'});
    const shortcutButtons = examples.map(([name, content]) => {
      const button = element('button', name, {type: 'button'});
      button.addEventListener('click', () => {
        prompt.value = content;
        onInput();
        prompt.focus();
      });
      shortcuts.append(button);
      return button;
    });
    const run = element('button', 'تنفيذ الطلب', {
      type: 'submit', 'class': 'primary', 'data-report-assistant-run': ''
    });
    const status = element('p', '', {'class': 'report-assistant-status', role: 'status', 'data-report-assistant-status': ''});
    const output = element('div', null, {
      'class': 'report-assistant-output', tabindex: '-1', 'data-report-assistant-output': ''
    });
    if (scope.options.length > 1) form.append(scopeLabel);
    form.append(label, shortcuts, run);
    const scopeNotice = element('p', 'نطاق المساعد: كل الصف أو مهارة محددة من التقرير.', {
      'class': 'report-assistant-scope-note', role: 'status',
    });
    panel.append(title, description, scopeNotice);
    if (report?.assignment.kind === 'test' && !report.assignment.archived) {
      panel.append(element('a', 'خطة الأسبوعين من هذا التكليف', {
        href: '/school-plan?assignment=' + encodeURIComponent(id),
      }));
    }
    panel.append(form, status, output);
    host.before(panel);
    const studentFilter = document.querySelector('#studentReport');
    if (studentFilter) {
      const syncStudentNote = () => {
        scopeNotice.textContent = studentFilter.value
          ? 'ملاحظة: التقرير أدناه مخصّص لطالب واحد، بينما مسودات المساعد تبقى على مستوى كل الصف أو المهارة المحددة.'
          : 'نطاق المساعد: كل الصف أو مهارة محددة من التقرير.';
      };
      studentFilter.addEventListener('change', syncStudentNote);
      syncStudentNote();
    }

    const base = '/assignments/' + id;
    const valid = () => panel.isConnected && current() && location.hash === '#assignment/' + id;
    let preview = null;
    let busy = false;

    function onInput() {
      if (busy) return;
      preview = null;
      status.textContent = '';
      output.replaceChildren();
    }

    function setBusy(value) {
      busy = value;
      form.setAttribute('aria-busy', String(value));
      prompt.readOnly = value;
      scope.disabled = value;
      run.disabled = value;
      shortcutButtons.forEach(button => { button.disabled = value; });
      output.querySelectorAll('button[data-report-draft-switch]').forEach(button => { button.disabled = value; });
    }

    async function verifyOwner(expected) {
      const account = await api('/me');
      if (!valid()) return null;
      const teacher = account?.teacher;
      if (!teacher?.id || (expected && teacher.id !== expected)) {
        const error = new Error(errors.login_required);
        error.code = 'login_required';
        throw error;
      }
      return teacher;
    }

    // Keep errors from an authorized operation in this form's status. The
    // shared wrapper handles session changes itself and consumes errors.
    async function withAccess(action) {
      let started = false;
      let failure;
      await paidAction(async () => {
        if (!valid()) return;
        started = true;
        try {
          await action();
        } catch (error) {
          failure = error;
        }
      });
      if (!valid()) return;
      if (failure) throw failure;
      if (!started) throw new Error();
    }

    function showDraft(draft, teacherId, skillId, stage = 'check') {
      const support = stage === 'support';
      const section = resultSection(support ? 'مسودة تدريب الدعم' : 'مسودة اختبار المتابعة', 'data-report-assistant-draft');
      section.dataset.reportDraftStage = stage;
      section.append(element('p', draft.title), element('p',
        `المجموعة ${draft.className} · ${n(draft.questionCount)} سؤال · ${n(draft.targetCount)} طالبًا`));
      if (draft.skills?.length) section.append(element('p', 'المهارات المستهدفة: ' + draft.skills.join('، ')));

      const questions = element('ol', null, {'class': 'report-assistant-questions'});
      const ids = draft.questions?.map(question => question.id);
      if (!sameIds(draft.questionIds, ids) || !ids.length || draft.linkedSourceAssignmentId !== id ||
        draft.stage !== stage || (draft.skillId || '') !== skillId || !revisionPattern.test(draft.targetRevision)) {
        section.append(element('p', 'تعذّر تجهيز المسودة. نفّذ الطلب مرة أخرى.'));
        return section;
      }
      for (const question of draft.questions) {
        const row = renderQuestion(question);
        if (!row) {
          section.append(element('p', 'تعذّر عرض معطيات أحد الأسئلة. حدّث الصفحة قبل إصدار الاختبار.'));
          return section;
        }
        questions.append(row);
      }
      const details = element('details', null, {open: '', 'class': 'report-assistant-questions-panel'});
      details.append(element('summary', 'الأسئلة وخيارات الإجابة'), questions);
      if (support) section.append(element('p', 'يستطيع الطالب الاستعانة بالشرح في تدريب الدعم. يُقاس تقدّمه في اختبار مستقل بعد التدريب.'));
      if (support && draft.activities?.length) {
        section.append(element('h4', 'أنشطة تدريب الدعم'), textList(draft.activities.map(activity => activity.title || 'نشاط تدريبي')));
      }
      if (draft.targetStudents?.length) {
        const roster = element('details', null, {'class': 'report-assistant-questions-panel'});
        roster.append(element('summary', 'الطلاب المستهدفون'), textList(draft.targetStudents.map(student => student.name)));
        section.append(roster);
      }
      const confirmation = element('label', null, {'class': 'report-assistant-review'});
      const review = element('input', null, {type: 'checkbox', 'data-report-assistant-review': ''});
      confirmation.append(review, document.createTextNode(' راجعت الأسئلة وأوافق على إنشاء ' + (support ? 'تدريب الدعم.' : 'اختبار المتابعة.')));
      const create = element('button', support ? 'إنشاء تدريب الدعم وروابط الطلاب' : 'إنشاء الاختبار وروابط الطلاب', {
        type: 'button', 'class': 'primary', 'data-report-assistant-create': '', disabled: ''
      });
      const creationStatus = element('p', '', {
        role: 'status', 'class': 'report-assistant-status', 'data-report-assistant-create-status': ''
      });
      const approval = {draft, teacherId, requestId: newRequestId(), payload: null};
      preview = approval;
      review.addEventListener('change', () => { create.disabled = !review.checked || busy || preview !== approval; });
      create.addEventListener('click', async () => {
        if (!review.checked || busy || preview !== approval || !valid()) return;
        setBusy(true);
        create.disabled = true;
        review.disabled = true;
        creationStatus.textContent = 'جارٍ التحقق من المسودة وإنشاء الروابط…';
        try {
          await withAccess(async () => {
            const teacher = await verifyOwner(approval.teacherId);
            if (!teacher) return;
            if (!teacher.active) {
              creationStatus.textContent = errors.subscription_required;
              return;
            }
            if (!approval.payload) {
              const live = await api(base + '/remediation?stage=' + stage + (skillId ? '&skillId=' + encodeURIComponent(skillId) : ''));
              if (!valid()) return;
              const targets = live.targetStudents;
              if (!live.eligible || live.sourceAssignmentId !== id || (!support && !live.independence?.verified) ||
                !sameIds(draft.questionIds, live.questionIds) || !Array.isArray(targets) ||
                targets.length !== draft.targetCount || (live.skillId || '') !== skillId ||
                (support && !sameIds(activityKeys(draft.activities), activityKeys(live.activities)))) throw stale();
              let revision = live.targetRevision;
              if (!skillId) {
                const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(
                  JSON.stringify(targets.map(student => student.id))
                ));
                if (!valid()) return;
                revision = hex(new Uint8Array(digest));
              }
              if (revision !== draft.targetRevision) throw stale();
              approval.payload = {
                requestId: approval.requestId, title: draft.title, className: draft.className,
                grade: draft.grade, subject: draft.subject, kind: support ? 'practice' : 'test', questionIds: draft.questionIds,
                activities: support ? (live.activities || []).map(({id, mode}) => ({id, mode})) : [],
                students: targets.map(student => student.name), joinMode: 'code', dueAt: null,
                remediation: {sourceAssignmentId: id, stage, targetRevision: draft.targetRevision,
                  ...(skillId ? {skillId} : {})}
              };
            }
            const created = await api('/assignments', {method: 'POST', data: approval.payload});
            if (!valid()) return;
            if (!idPattern.test(created?.id)) throw new Error();
            preview = null;
            if (created.reused) {
              location.hash = '#assignment/' + created.id;
              message?.('استعدنا التكليف المحفوظ. يمكنك مشاركة رابطه من التقرير.');
            } else {
              showRoster({...created, assignment: {title: draft.title, className: draft.className, joinMode: 'code'}});
            }
          });
        } catch (error) {
          if (!valid()) return;
          if (staleCodes.has(error.code)) {
            preview = null;
            review.checked = false;
            creationStatus.textContent = errors.draft_stale;
          } else {
            creationStatus.textContent = errors[error.code] ||
              'تعذّر التحقق من نتيجة الإنشاء. أعد المحاولة من الزر نفسه لاستعادة الاختبار إن كان قد حُفظ.';
          }
        } finally {
          if (valid()) {
            setBusy(false);
            review.disabled = preview !== approval;
            create.disabled = !review.checked || preview !== approval;
          }
        }
      });
      section.append(details, confirmation, create, creationStatus);
      return section;
    }

    function showScopedDrafts(result, teacherId, skillId) {
      const actions = element('div', null, {'class': 'actions report-assistant-draft-actions'});
      const area = element('div');
      const choices = [
        ['support', 'معاينة تدريب الدعم', Boolean(result.plan)],
        ['check', 'معاينة اختبار المتابعة', Boolean(result.draft)],
      ];
      for (const [stage, label, available] of choices) {
        if (!available) continue;
        const button = element('button', label, {type: 'button', 'data-report-draft-switch': stage});
        actions.append(button);
        button.addEventListener('click', async () => {
          if (busy || !valid()) return;
          preview = null;
          area.replaceChildren();
          setBusy(true);
          status.textContent = 'جارٍ تجهيز المعاينة وقائمة الطلاب…';
          try {
            await withAccess(async () => {
              const teacher = await verifyOwner(teacherId);
              if (!teacher) return;
              const live = await api(base + '/remediation?stage=' + stage + '&skillId=' + encodeURIComponent(skillId));
              if (!valid() || !area.isConnected) return;
              if (live.skillId !== skillId || live.sourceAssignmentId !== id) throw stale();
              if (!live.eligible) {
                status.textContent = live.reason || 'تعذّر تجهيز أسئلة لهذا الإجراء. راجع خطة المهارة.';
                return;
              }
              if (stage === 'check' && result.draft.targetRevision !== live.targetRevision) throw stale();
              const draft = {
                ...live, stage, linkedSourceAssignmentId: live.sourceAssignmentId,
                questionCount: live.questionIds.length, targetCount: live.targetStudents.length,
                skills: live.learningTargets.map(target => target.name),
                questions: live.worksheet.questions.map(question => ({...question, text: question.question})),
              };
              area.append(showDraft(draft, teacher.id, skillId, stage));
              status.textContent = stage === 'check' ? result.message : 'تم تجهيز تدريب الدعم لهذه المهارة. راجع الأسئلة والطلاب قبل اعتماد الإنشاء.';
              area.setAttribute('tabindex', '-1');
              area.focus();
            });
          } catch (error) {
            if (valid()) status.textContent = errors[error.code] || 'تعذّر تجهيز المعاينة. أعد المحاولة بعد التحقق من الاتصال.';
          } finally {
            if (valid()) setBusy(false);
          }
        });
      }
      if (actions.childElementCount) output.append(actions, area);
    }

    function skillHistory(skillId) {
      const section = resultSection('سجل الدعم وإعادة القياس', 'data-report-assistant-history');
      const rows = element('ol');
      const notice = element('p', '', {role: 'status', tabindex: '-1'});
      const load = element('button', 'عرض سجل هذه المهارة', {type: 'button', 'data-report-assistant-history-load': ''});
      let offset = 0;
      load.addEventListener('click', async () => {
        if (load.disabled || !valid()) return;
        const hadFocus = document.activeElement === load;
        load.disabled = true;
        notice.textContent = 'جارٍ تحميل سجل المهارة…';
        try {
          const data = await api(base + '/followups?skillId=' + encodeURIComponent(skillId) + '&offset=' + offset);
          if (!valid() || !section.isConnected) return;
          if (!Array.isArray(data.followups) || data.followups.some(item => item.skillId !== skillId) ||
            (data.hasMore && (!Number.isInteger(data.nextOffset) || data.nextOffset <= offset))) throw new Error();
          for (const item of data.followups) {
            const support = item.stage === 'support';
            const count = item.students ?? item.studentCount ?? 0;
            const row = element('li', null, {'data-report-history-stage': item.stage});
            row.append(element('strong', support ? 'تدريب الدعم' : 'إعادة القياس'), element('p', item.title));
            row.append(element('p', `سلّم ${n(item.submitted ?? 0)} من ${n(count)}.`));
            const comparison = item.comparison;
            const matched = comparison?.matchedCount ?? comparison?.matched ?? 0;
            if (!support) row.append(element('p', matched > 0
              ? `شارك ${n(matched)} في القياسين على المهارة نفسها.`
              : 'تظهر المقارنة عند وصول تسليم مطابق للقياس الأول.'));
            if (!support && matched > 0 && Number.isFinite(comparison.beforePercent) && Number.isFinite(comparison.afterPercent)) {
              row.append(element('p', `القياس الأول ${n(comparison.beforePercent)}٪ · القياس اللاحق ${n(comparison.afterPercent)}٪.`));
            }
            if (idPattern.test(item.id)) row.append(element('a', 'فتح النتائج', {href: '#assignment/' + item.id}));
            rows.append(row);
          }
          notice.textContent = rows.childElementCount ? 'عُرض سجل المهارة المحددة.' : 'لا يوجد تدريب أو قياس مرتبط بهذه المهارة بعد.';
          if (data.hasMore) {
            offset = data.nextOffset;
            load.textContent = 'عرض متابعات أقدم';
            load.disabled = false;
          } else {
            if (hadFocus && (document.activeElement === load || document.activeElement === document.body)) notice.focus();
            load.hidden = true;
          }
        } catch (error) {
          if (!valid() || !section.isConnected) return;
          notice.textContent = errors[error.code] || 'تعذّر تحميل سجل المهارة. أعد المحاولة.';
          load.disabled = false;
        }
      });
      section.append(load, notice, rows);
      return section;
    }

    function showScopedPlan(result) {
      const plan = showPlan(result.plan);
      const print = element('button', 'طباعة الخطة أو حفظها PDF', {type: 'button', 'data-report-assistant-print-plan': ''});
      const printStatus = element('p', '', {role: 'status', 'data-report-assistant-plan-print-status': ''});
      const makePlanExportOptions = () => {
        const documentBody = element('article', null, {'class': 'rem-export-document'});
        const heading = element('header', null, {'class': 'rem-document-header'});
        heading.append(element('p', 'Upgrade نافس'), element('h1', 'خطة دعم المهارة'),
          element('p', result.summary.title + ' · ' + result.summary.className));
        const printablePlan = showPlan(result.plan);
        documentBody.append(heading, showSummary(result.summary), printablePlan,
          element('p', 'تعتمد الخطة على التسليمات النهائية. النتائج اللاحقة تظهر بعد إكمال القياس المستقل.'));
        return {
          html: documentBody.outerHTML,
          title: 'خطة دعم المهارة',
          filename: 'خطة-دعم-المهارة',
          styles: ['/classroom.css', '/classroom-report.css', '/classroom-remediation.css', '/report-assistant.css'],
          current: () => valid() && plan.isConnected,
          authorize: async () => {
            try { return Boolean(await verifyOwner(ownerId)); } catch { return false; }
          },
        };
      };
      const downloadPdf = element('button', 'تنزيل الخطة PDF', {type: 'button', 'class': 'secondary'});
      print.addEventListener('click', async () => {
        if (!valid() || print.disabled) return;
        print.disabled = downloadPdf.disabled = true;
        printStatus.textContent = 'جارٍ تجهيز الخطة للطباعة…';
        try {
          await withAccess(async () => {
            if (!valid() || !plan.isConnected) return;
            const output = await window.NafsExport.print(makePlanExportOptions());
            if (valid() && plan.isConnected && output) printStatus.textContent = 'الخطة جاهزة في نافذة الطباعة.';
          });
        } catch (error) {
          if (valid() && plan.isConnected) printStatus.textContent = errors[error.code] || 'تعذّر تجهيز الخطة. أعد المحاولة.';
        } finally { if (plan.isConnected) print.disabled = downloadPdf.disabled = false; }
      });
      downloadPdf.addEventListener('click', async () => {
        if (!valid() || downloadPdf.disabled) return;
        print.disabled = downloadPdf.disabled = true;
        printStatus.textContent = 'جارٍ تجهيز ملف PDF للخطة…';
        try {
          await withAccess(async () => {
            if (!valid() || !plan.isConnected) return;
            const output = await window.NafsExport.pdf(makePlanExportOptions());
            if (valid() && plan.isConnected && output) printStatus.textContent = 'ملف PDF جاهز للتنزيل.';
          });
        } catch (error) {
          if (valid() && plan.isConnected) printStatus.textContent = errors[error.code] || 'تعذّر تجهيز ملف PDF. أعد المحاولة.';
        } finally { if (plan.isConnected) print.disabled = downloadPdf.disabled = false; }
      });
      plan.append(print, downloadPdf, printStatus);
      return plan;
    }

    prompt.addEventListener('input', onInput);
    scope.addEventListener('change', onInput);
    host.addEventListener('click', event => {
      const button = event.target.closest('button[data-assistant-report-skill]');
      if (!button || !host.contains(button) || busy || !valid()) return;
      const skillId = button.dataset.assistantReportSkill;
      if (![...scope.options].some(option => option.value === skillId)) return;
      scope.value = skillId;
      prompt.value = selectedSkillRequest;
      scope.focus();
      form.requestSubmit();
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy || !valid()) return;
      const request = prompt.value.trim();
      const skillId = scope.value;
      if (!request) {
        status.textContent = errors.invalid_prompt;
        prompt.focus();
        return;
      }
      onInput();
      setBusy(true);
      status.textContent = 'جارٍ قراءة نتائج التكليف…';
      try {
        await withAccess(async () => {
          const teacher = await verifyOwner(ownerId);
          if (!teacher) return;
          const result = await api(base + '/report-assistant', {
            method: 'POST', data: {prompt: request, ...(skillId ? {skillId} : {})},
          });
          if (!valid()) return;
          if (!result?.ok) throw new Error();
          if (result.summary) output.append(showSummary(result.summary));
          if (result.plan) output.append(skillId ? showScopedPlan(result) : showPlan(result.plan));
          if (skillId && result.summary?.selectedSkill) {
            showScopedDrafts(result, teacher.id, skillId);
            output.append(skillHistory(skillId));
          }
          else if (result.draft) output.append(showDraft(result.draft, teacher.id, ''));
          status.textContent = result.message || 'تم تجهيز المطلوب من نتائج التكليف.';
          if (output.childElementCount) output.focus();
        });
      } catch (error) {
        if (!valid()) return;
        preview = null;
        output.replaceChildren();
        status.textContent = errors[error.code] || 'تعذّر تنفيذ الطلب. أعد المحاولة بعد التحقق من الاتصال.';
      } finally {
        if (valid()) setBusy(false);
      }
    });
    try {
      const key = 'nafes-intervention-open-check';
      const intent = JSON.parse(sessionStorage.getItem(key));
      if (intent?.assignment === id) {
        sessionStorage.removeItem(key);
        if ([...scope.options].some(option => option.value && option.value === intent.skill)) {
          scope.value = intent.skill;
          prompt.value = selectedSkillRequest;
          form.requestSubmit();
        } else status.textContent = 'تغيّرت المهارات المتاحة في التقرير. اختر المهارة بعد تحديث النتائج.';
      }
    } catch {}
  }

  window.NafsReportAssistant = Object.freeze({mount});
})();
