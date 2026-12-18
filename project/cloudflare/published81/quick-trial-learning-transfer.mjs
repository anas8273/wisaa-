// A browser-local practice result must reach the matching learning plan. These
// receipts never call a classroom API, claim an authenticated student, or change
// an assignment score. The receiving learning bank owns answer correctness.
function replaceOnce(source, before, after, label) {
  if (source.split(before).length !== 2) throw Error('quick_trial_transfer_boundary_changed:' + label);
  return source.replace(before, () => after);
}

const scopeHelpers = String.raw`function quickTrialTransferScope() {
  const review = window.NafsReviewContext;
  if (review !== undefined && review !== null) {
    try {
      return /^[a-f0-9]{32}$/.test(review.scope || '') && review.isCurrent?.() === true ? 'review-' + review.scope : null;
    } catch { return null; }
  }
  const session = window.nafsSession;
  if (session) {
    try {
      if (typeof session.isCurrent !== 'function' || session.isCurrent() !== true) return null;
      if (session.authenticated === true) return /^account-[a-f0-9]{64}$/.test(session.scope || '') ? session.scope : null;
      return session.scope === 'guest' ? 'guest' : null;
    } catch { return null; }
  }
  // The separate quick-test page has no learning account context. Its practice
  // belongs only to the browser guest; it must never enter an account store.
  return 'guest';
}

function quickTrialInboxKey(scope) { return 'nafs-quick-trial-handoff-v1:' + scope; }

function readQuickTrialInbox(scope) {
  const raw = sessionStorage.getItem(quickTrialInboxKey(scope));
  if (raw === null) return [];
  if (raw.length > 160000) throw Error('quick_trial_inbox_invalid');
  const value = JSON.parse(raw);
  if (value?.version !== 1 || value.scope !== scope || !Array.isArray(value.rows) || value.rows.length > 24) throw Error('quick_trial_inbox_invalid');
  return value.rows;
}

function writeQuickTrialInbox(scope, rows) {
  if (quickTrialTransferScope() !== scope) return false;
  const text = JSON.stringify({version: 1, scope, rows});
  if (text.length > 160000) return false;
  sessionStorage.setItem(quickTrialInboxKey(scope), text);
  return sessionStorage.getItem(quickTrialInboxKey(scope)) === text;
}
`;

const queueQuickTrialSource = String.raw`function queueQuickTrialResult() {
  const scope = quickTrialTransferScope();
  if (!scope || !draft || !trialChecked || !selected.length) return false;
  if (!/^[a-f0-9]{32}$/.test(trialReceiptId)) trialReceiptId = randomId();
  if (!Number.isSafeInteger(trialCompletedAt) || trialCompletedAt <= 0) trialCompletedAt = Date.now();
  rememberTrial();
  try {
    const rows = readQuickTrialInbox(scope);
    if (!rows.some(row => row?.id === trialReceiptId)) {
      // Keep pending results rather than silently replacing one that has not
      // reached the plan. Delivered rows are a small idempotency journal.
      while (rows.length >= 24) {
        const delivered = rows.findIndex(row => row?.delivered === true);
        if (delivered < 0) return false;
        rows.splice(delivered, 1);
      }
      rows.push({version: 1, id: trialReceiptId, scope, grade: draft.grade, subject: draft.subject,
        time: trialCompletedAt, ids: selected.map(q => q.id),
        answers: Object.fromEntries(selected.map(q => [q.id, trialAnswers[q.id]])),
        repeated: trialRepeated, delivered: false});
    }
    if (!writeQuickTrialInbox(scope, rows)) return false;
    window.dispatchEvent(new Event('nafs-quick-trial-ready'));
    return true;
  } catch { return false; }
}
window.addEventListener('nafs-review-verified', () => {
  if (trialChecked && draft && selected.length && quickTrialTransferScope()) renderInteractive();
});
`;

const receiverSource = String.raw`
  let quickTrialImport = null, quickTrialImportQueued = false, quickTrialRefresh = false;
  function validQuickTrial(row, scope) {
    if (row?.version !== 1 || row.scope !== scope || !/^[a-f0-9]{32}$/.test(row.id || '') || !Number.isSafeInteger(row.time) || row.time <= 0 || row.time > Date.now() + 300000
      || !gradeIds.includes(row.grade) || !subjectNames[row.subject] || row.grade === 'g3' && row.subject === 'science'
      || !Array.isArray(row.ids) || !row.ids.length || row.ids.length > 60 || new Set(row.ids).size !== row.ids.length
      || !row.answers || typeof row.answers !== 'object' || Array.isArray(row.answers) || typeof row.repeated !== 'boolean'
      || Object.keys(row.answers).length !== row.ids.length) return null;
    const questions = row.ids.map(questionById);
    if (questions.some(q => !q || q.grade !== row.grade || q.subject !== row.subject || !Array.isArray(q.options)
      || !Number.isInteger(row.answers[q.id]) || row.answers[q.id] < 0 || row.answers[q.id] >= q.options.length)) return null;
    return questions;
  }
  function importQuickTrialResults() {
    if (quickTrialImport) { quickTrialImportQueued = true; return quickTrialImport; }
    const scope = quickTrialTransferScope();
    if (!bank || !scope) return Promise.resolve(false);
    quickTrialImport = (async () => {
      let rows, complete = true;
      try { rows = readQuickTrialInbox(scope); }
      catch { toast('تعذّر قراءة نتيجة التدريب السابقة. نتيجتك الأصلية ما زالت في صفحة الاختبار.'); return false; }
      const chronological = rows.slice().sort((a, b) => (Number.isSafeInteger(a?.time) ? a.time : 0) - (Number.isSafeInteger(b?.time) ? b.time : 0));
      for (const row of chronological) {
        if (row?.delivered === true) continue;
        const questions = validQuickTrial(row, scope);
        if (!questions) { complete = false; toast('لم تُربط نتيجة التدريب السابقة لأن بياناتها لا تطابق بنك الأسئلة الحالي.'); continue; }
        if (quickTrialTransferScope() !== scope) return false;
        const recorded = learn.sessions.some(session => session.source === 'quick-trial' && session.roundId === row.id);
        if (!recorded) {
          reserveExposure(row.ids);
          let score = 0, helped = 0;
          for (const question of questions) {
            const correct = row.answers[question.id] === question.correct;
            const helpTime = learn.assistance?.[question.id];
            const assisted = row.repeated || Boolean(helpTime && helpTime <= row.time);
            const history = learn.answers[question.id] || [];
            history.push({correct, assisted, time: row.time});
            learn.answers[question.id] = history.sort((a, b) => a.time - b.time).slice(-5);
            score += correct ? 1 : 0; helped += assisted ? 1 : 0;
          }
          learn.sessions.push({grade: row.grade, subject: row.subject, mode: 'test', time: row.time, score, total: questions.length,
            assisted: helped, source: 'quick-trial', roundId: row.id});
          learn.sessions = learn.sessions.sort((a, b) => a.time - b.time).slice(-60);
          // Answers and feedback are now available in the result. Preserve the
          // first attempt as recorded, while later repetitions require support.
          reserveAssistance(row.ids);
          const feedbackEvidence = new Set(questions.map(q => q.evidenceId || q.id));
          for (const question of bank.questions) if (feedbackEvidence.has(question.evidenceId || question.id)) {
            learn.assistance[question.id] = Math.min(learn.assistance[question.id] || row.time, row.time);
            learn.exposed[question.id] = Math.min(learn.exposed[question.id] || row.time, row.time);
          }
        }
        if (!await save()) return false;
        quickTrialRefresh = true;
        if (quickTrialTransferScope() !== scope) return false;
        try {
          // Re-read after saving: another completed result in the same page
          // must not be overwritten by an older asynchronous import.
          const current = readQuickTrialInbox(scope);
          const receipt = current.find(item => item?.id === row.id);
          if (receipt) receipt.delivered = true;
          if (!writeQuickTrialInbox(scope, current)) return false;
        } catch { return false; }
      }
      return complete;
    })().finally(() => {
      quickTrialImport = null;
      if (quickTrialRefresh && quickTrialTransferScope() === scope) {
        quickTrialRefresh = false;
        window.dispatchEvent(new Event('nafs-learning-hydrated'));
      }
      if (quickTrialImportQueued) { quickTrialImportQueued = false; void importQuickTrialResults(); }
    });
    return quickTrialImport;
  }
  window.addEventListener('nafs-quick-trial-ready', () => { void importQuickTrialResults(); });
  window.addEventListener('pageshow', event => { if (event.persisted) void importQuickTrialResults(); });
  window.addEventListener('nafs-review-verified', () => { void importQuickTrialResults(); });
`;

// Apply after patchQuickTrialProgression (the current client build does so).
export function patchQuickTrialTransferClient(source) {
  let code = replaceOnce(source, "let trialIdentity='',trialAnswers=Object.create(null),trialChecked=false,trialIndex=0;",
    "let trialIdentity='',trialAnswers=Object.create(null),trialChecked=false,trialIndex=0,trialReceiptId='',trialCompletedAt=0,trialRepeated=false;\n" + scopeHelpers + '\n' + queueQuickTrialSource, 'client-runtime');
  code = replaceOnce(code, 'submitted:trialChecked,index:trialIndex',
    'submitted:trialChecked,index:trialIndex,receiptId:trialReceiptId,completedAt:trialCompletedAt,repeated:trialRepeated', 'save-attempt-identity');
  code = replaceOnce(code, 'trialIdentity=identity;trialAnswers=Object.create(null);trialChecked=false;trialIndex=0;',
    "trialIdentity=identity;trialAnswers=Object.create(null);trialChecked=false;trialIndex=0;trialReceiptId=randomId();trialCompletedAt=0;trialRepeated=false;", 'new-attempt');
  code = replaceOnce(code, "saved.answers&&typeof saved.answers==='object'){if(Number.isInteger(saved.index)",
    "saved.answers&&typeof saved.answers==='object'){const hasReceipt=/^[a-f0-9]{32}$/.test(saved.receiptId||'');if(hasReceipt)trialReceiptId=saved.receiptId;trialCompletedAt=Number.isSafeInteger(saved.completedAt)&&saved.completedAt>0?saved.completedAt:0;trialRepeated=saved.repeated===true||saved.submitted===true&&!hasReceipt;if(Number.isInteger(saved.index)", 'restore-attempt');
  code = replaceOnce(code, 'trialAnswers=Object.create(null);trialChecked=false;trialIndex=0;rememberTrial();renderInteractive();',
    'trialRepeated=trialRepeated||trialChecked;trialReceiptId=randomId();trialCompletedAt=0;trialAnswers=Object.create(null);trialChecked=false;trialIndex=0;rememberTrial();renderInteractive();', 'repeat-after-feedback');
  code = replaceOnce(code, ' if(trialChecked){\n', ' if(trialChecked){\n  const transferReady=queueQuickTrialResult();\n', 'queue-result');
  code = replaceOnce(code, "root.innerHTML='<div data-trial-outcome></div><div class=\"easy-actions no-print\">",
    "root.innerHTML='<div data-trial-outcome></div><p class=\"nafs-trial-note\" role=\"status\" data-trial-transfer>'+ (transferReady?'حُفظت نتيجة هذه المحاولة مؤقتًا. افتح خطة المهارة في هذا التبويب لمتابعتها. التدريب شخصي ولا يُرسل إلى المعلم.':'تعذّر ربط النتيجة بخطة المهارة. نتيجتك ظاهرة هنا؛ أعد فتح النتيجة قبل الانتقال للمحاولة مجددًا.') +'</p><div class=\"easy-actions no-print\">", 'transfer-feedback');
  return replaceOnce(code, 'trialChecked=true;rememberTrial();const eventId=draft.requestId;',
    'trialChecked=true;trialCompletedAt=Date.now();rememberTrial();const eventId=draft.requestId;', 'completion-time');
}

// Apply after assistance and semantic-evidence patches. It reuses the existing
// merged learner store; active practice, other subjects and saved notes survive.
export function patchQuickTrialTransferLearning(source) {
  let code = source;
  code = replaceOnce(code, "const sessionKey=s=>s.source==='activity'&&s.roundId?'activity:'+s.roundId:",
    "const sessionKey=s=>['activity','quick-trial'].includes(s.source)&&s.roundId?s.source+':'+s.roundId:", 'receipt-session-key');
  code = replaceOnce(code, "activityMode:safeText(s.activityMode,30)}:{})})):[];",
    "activityMode:safeText(s.activityMode,30)}:s.source==='quick-trial'&&/^[a-f0-9]{32}$/.test(s.roundId||'')?{source:'quick-trial',roundId:s.roundId}:{})})):[];", 'receipt-normalization');
  code = replaceOnce(code, 'let bankPromise=Promise.all(bankFiles.map(bankJSON)).then(([base,addition,retest,practice])=>{',
    'let bankPromise=Promise.all(bankFiles.map(bankJSON)).then(async ([base,addition,retest,practice])=>{', 'await-transfer-hydration');
  code = replaceOnce(code, "  window.dispatchEvent(new Event('nafs-learning-hydrated'));",
    "  await importQuickTrialResults();\n  window.dispatchEvent(new Event('nafs-learning-hydrated'));", 'hydrate-result');
  code = replaceOnce(code, ' const answerKey=a=>', ' ' + scopeHelpers + '\n' + receiverSource + '\n const answerKey=a=>', 'receiver-runtime');
  return replaceOnce(code, 'window.nafsLearning={markAssistance:',
    'window.nafsLearning={importQuickTrialResults,markAssistance:', 'public-receiver');
}

// A local result is handed off through the current tab's sessionStorage. Both
// recommended actions must keep that tab; shared classroom results retain their
// existing new-tab behavior and never enter the local-practice handoff.
export function patchQuickTrialTransferOutcome(source) {
  let code = replaceOnce(source, " const target=host.querySelector('[data-outcome-recommendations]');",
    " const target=host.querySelector('[data-outcome-recommendations]');\n const localTrial=input.scope===undefined||input.scope==='local';\n const nextTarget=localTrial?'target=\"_self\"':'target=\"_blank\" rel=\"noopener\"';", 'outcome-tab-scope');
  code = replaceOnce(code, "links.skillURL+'\" target=\"_blank\" rel=\"noopener\">'",
    "links.skillURL+'\" '+nextTarget+'>'", 'outcome-skill-tab');
  code = replaceOnce(code, "links.activityURL+'\" target=\"_blank\" rel=\"noopener\">'",
    "links.activityURL+'\" '+nextTarget+'>'", 'outcome-activity-tab');
  return replaceOnce(code, "+'<p class=\"outcome-caption\">التدريب يفتح في تبويب آخر. درجتك الأصلية لا تتغيّر، وأي إعادة قياس محاولة مستقلة.</p>'",
    "+'<p class=\"outcome-caption\">'+(localTrial?'التدريب يفتح في هذا التبويب لمتابعة نتيجتك. نتيجتك الأصلية لا تتغيّر؛ إعادة القياس تحتاج إكمال محاولة جديدة.':'التدريب يفتح في تبويب آخر. درجتك الأصلية لا تتغيّر، وأي إعادة قياس محاولة مستقلة.')+'</p>'", 'outcome-tab-guidance');
}
