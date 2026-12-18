function replaceExact(code, before, after) {
  if (code.split(before).length !== 2) throw Error('student_journey_boundary_changed: ' + before);
  return code.replace(before, () => after);
}

// A subject test is a manageable sample, not the entire growing question bank.
// Rotate toward untried items while distributing the sample across domains and
// skills; equivalent restatements cannot fill multiple places in one round.
export function balancedStudentAssessment(rows, state = {}, limit = 30) {
  const groups = new Map(), selected = [], evidence = new Set(), skills = new Set();
  for (const q of rows) {
    const group = groups.get(q.group) || [];
    group.push(q); groups.set(q.group, group);
  }
  const seenDirect = q => Boolean(state.exposed?.[q.id] || state.answers?.[q.id]?.length);
  const seenEvidence = new Set(rows.filter(seenDirect).map(q => q.evidenceId || q.id));
  const seen = q => seenDirect(q) || seenEvidence.has(q.evidenceId || q.id);
  for (const pool of groups.values()) pool.sort((a, b) => Number(seen(a)) - Number(seen(b)));
  while (selected.length < limit) {
    let added = false;
    for (const pool of groups.values()) {
      const eligible = pool.filter(q => !evidence.has(q.evidenceId || q.id));
      const q = eligible.find(q => !skills.has(q.skillId || q.skill)) || eligible[0];
      if (!q) continue;
      selected.push(q); evidence.add(q.evidenceId || q.id); skills.add(q.skillId || q.skill); added = true;
      if (selected.length === limit) break;
    }
    if (!added) break;
  }
  return selected;
}

export function browserSkillCheckpoint(candidateExpression = localReassessmentCandidates.toString()) {
  // Both independently shipped browser scripts need the same dependency after bundling.
  return '((find, choose) => (plan, state) => choose(plan, state, find))(' + candidateExpression + ',' + skillCheckpoint.toString() + ')';
}

// Freshness is checked against local attempts AND reserved/exposed rounds.
// A legacy transport flag does not decide whether an authored question can be
// used for follow-up. Known semantic aliases and identical prompts are excluded.
export function localReassessmentCandidates(questions, anchor, state = {}) {
  const normal = value => String(value ?? '').normalize('NFKC').replace(/[٠-٩۰-۹]/g, c => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(c) % 10)).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
  const stable = value => value && typeof value === 'object' ? (Array.isArray(value) ? value.map(stable) : Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]))) : typeof value === 'string' ? normal(value) : value;
  const signature = q => JSON.stringify([normal(q.question), stable(q.passage || null), stable(q.stimulus || null)]);
  const exposed = q => q.id === anchor.id || Boolean(state.exposed?.[q.id] || state.answers?.[q.id]?.length || state.active?.ids?.includes(q.id));
  const oldEvidence = new Set(questions.filter(exposed).map(q => q.evidenceId || q.id));
  const oldPrompts = new Set(questions.filter(exposed).map(signature));
  const chosen = [], usedEvidence = new Set(), usedPrompts = new Set();
  const ordered = [...questions].sort((a, b) => Number(b.reassessment === true) - Number(a.reassessment === true));
  for (const q of ordered) {
    const id = q.evidenceId || q.id, prompt = signature(q);
    if (exposed(q) || oldEvidence.has(id) || oldPrompts.has(prompt) || usedEvidence.has(id) || usedPrompts.has(prompt)) continue;
    chosen.push(q); usedEvidence.add(id); usedPrompts.add(prompt);
  }
  return chosen;
}

// Keep the initial assessment short and account for the questions the linked
// support activity will show before the learner returns for remeasurement.
export function skillCheckpoint(plan, state, findCandidates = localReassessmentCandidates) {
  const sessions = state?.sessions || [];
  const findLast = (list, pred) => { for (let i = list.length - 1; i >= 0; i--) if (pred(list[i])) return list[i]; return undefined; };
  const skillQuestionIds = new Set((plan.baseQuestions || [plan.anchor]).map(q => q.id));
  const sameSkill = session => skillQuestionIds.has(session.focus?.questionId) &&
    session.grade === plan.grade && session.subject === plan.subject;
  const baseline = findLast(sessions, session =>
    session.mode === 'test' && session.focus?.purpose === 'assessment' && sameSkill(session));
  const followup = baseline && findLast(sessions, session =>
    session.mode === 'diagnostic' && session.focus?.purpose === 'reassessment' && sameSkill(session) &&
    session.time > baseline.time && session.assisted === 0 && session.focus.repeat !== true);
  const latest = followup || baseline;
  const supportReason = latest && (latest.score < latest.total ? 'review'
    : latest.assisted > 0 ? 'independent'
    : latest.focus.repeat === true ? 'repeated' : 'extend');
  const needsSupport = latest && supportReason !== 'extend';
  const freshCount = plan.freshAlternativeCount;
  const reservedIds = new Set((plan.questions || []).filter(q => q.reservedForReassessment).map(q => q.id));
  const supportIds = new Set([...(plan.practiceIds || []), ...(plan.activity?.questionIds || [])]);
  const afterSupport = findCandidates(plan.questions || [], plan.anchor, {
    ...state, exposed: { ...state?.exposed, ...Object.fromEntries([...supportIds].map(id => [id, true])) },
  }).sort((a, b) => Number(reservedIds.has(b.id)) - Number(reservedIds.has(a.id)));
  const hold = new Set(afterSupport.slice(0, 2).map(q => q.id));
  const eligible = plan.reassessmentIds.filter(id => !reservedIds.has(id));
  const preferred = eligible.filter(id => !hold.has(id));
  // If one fresh baseline and two fresh follow-ups cannot coexist, keep one
  // follow-up and give the baseline an unexposed question whenever possible.
  const baselinePool = preferred.length ? preferred : eligible.filter(id => id !== afterSupport[0]?.id);
  const freshAssessmentIds = plan.independent && freshCount > 1
    ? baselinePool.slice(0, Math.min(3, freshCount - 1))
    : [];
  const assessmentUsesFresh = freshAssessmentIds.length > 0;
  const assessmentIds = assessmentUsesFresh ? freshAssessmentIds : plan.practiceIds;
  const comparison = followup && baseline.assisted === 0 && baseline.focus.repeat !== true
    ? {before: baseline, after: followup} : null;
  return {latest, supportReason, needsSupport, assessmentIds, assessmentUsesFresh, comparison};
}

export function patchCompleteStudentLearning(source) {
  let code = source;
  // Follow-up answers count towards progress and selection of the next
  // practice domain. Reserved questions still stay outside general practice.
  code = replaceExact(code, 'function gradeQuestions(){return bank.questions.filter(q=>q.grade===learn.grade);}',
    'function gradeQuestions(subject){return bank.questions.filter(q=>q.grade===learn.grade&&(!subject||q.subject===subject));}');
  code = replaceExact(code, '(subject?available(subject):gradeQuestions()).filter(q=>latest(q))',
    'gradeQuestions(subject).filter(q=>latest(q))');
  code = replaceExact(code, 'function groupStats(questions=available())',
    'function groupStats(questions=gradeQuestions(learn.subject))');
  code = replaceExact(code, " const labels={practice:", ' const balancedStudentAssessment=' + balancedStudentAssessment.toString() + ';\n const labels={practice:');
  code = replaceExact(code, "answers:{},sessions:[],active:null,week:1", "answers:{},exposed:{},sessions:[],active:null,week:1");
  code = replaceExact(code, "return {...local,answers,sessions:mergeRows", "return {...local,answers,exposed:{...remote.exposed,...local.exposed},sessions:mergeRows");
  code = replaceExact(code, 's.total,s.assisted||0]);',
    's.total,s.assisted||0,s.focus?.purpose,s.focus?.questionId,s.focus?.repeat===true]);');
  code = replaceExact(code, ' const save=({replace=false}={})=>{', ` function reserveExposure(ids){
  learn.exposed ||= {};let changed=false;
  for(const id of ids||[])if(questionById(id)&&!learn.exposed[id]){learn.exposed[id]=Date.now();changed=true;}
  return changed;
 }
 const save=({replace=false}={})=>{`);
  code = replaceExact(code, '  const operation={base:copyLearning(learningBaseline)', '  reserveExposure(learn.active?.ids);\n  const operation={base:copyLearning(learningBaseline)');
  code = replaceExact(code, "  if(raw.answers&&typeof raw.answers==='object')", "  if(raw.exposed&&typeof raw.exposed==='object')for(const [id,time]of Object.entries(raw.exposed))if(questionById(id)&&Number.isSafeInteger(time)&&time>0)clean.exposed[id]=time;\n  if(raw.answers&&typeof raw.answers==='object')");
  code = replaceExact(code, '  }return clean;', `   for(const id of clean.active.ids)clean.exposed[id] ||= clean.active.started;
   if(clean.active.finished&&clean.active.ids.some(id=>!clean.active.responses[id]?.locked))clean.active.finished=false;
  }return clean;`);
  code = replaceExact(code, "if(mode==='test')return rows;", "if(mode==='test')return balancedStudentAssessment(rows,learn,30);");
  code = replaceExact(code, '`${ar(count)} سؤالًا من نموذج المادة، دون إظهار الحل أثناء الاختبار.`', '`${ar(Math.min(count,30))} سؤالًا متنوعة من المادة، دون إظهار الحل أثناء الاختبار.`');
  code = replaceExact(code, 'window.nafsLearning={startTargeted,', "window.nafsLearning={markExposure:ids=>reserveExposure(ids)?save():Promise.resolve(true),startTargeted,");
  code = replaceExact(code, "if(!qs.length||qs.some(q=>q.grade!==qs[0].grade||q.subject!==qs[0].subject))return;for(const q of qs)", "if(!qs.length||qs.some(q=>q.grade!==qs[0].grade||q.subject!==qs[0].subject))return;reserveExposure(qs.map(q=>q.id));for(const q of qs)");
  code = replaceExact(code, "s.ids.some(id=>questionById(id).reassessment)?'أسئلة بديلة بحسب المتابعة المحفوظة. تظهر الحلول بعد الإنهاء.'", "!s.focus.repeat?'أسئلة بديلة بحسب المتابعة المحفوظة. تظهر الحلول بعد الإنهاء.'");
  code = replaceExact(code, "['practice','reassessment'].includes(a.focus.purpose)", "['practice','assessment','reassessment'].includes(a.focus.purpose)");
  code = replaceExact(code, "a.focus.repeat===true&&a.focus.purpose==='practice'", "a.focus.repeat===true&&a.focus.purpose!=='reassessment'");
  code = replaceExact(code, "options.repeat===true&&purpose==='practice'", "options.repeat===true&&purpose!=='reassessment'");
  code = replaceExact(code, "const purpose=options.purpose==='reassessment'?'reassessment':'practice'", "const purpose=['assessment','reassessment'].includes(options.purpose)?options.purpose:'practice'");
  const skillMeasurement = "((s.focus?.purpose==='assessment'&&s.mode==='test')||(s.focus?.purpose==='reassessment'&&s.mode==='diagnostic'))";
  code = replaceExact(code, "assisted:Math.max(0,Math.min(Number(s.assisted)||0,s.total)),",
    `assisted:Math.max(0,Math.min(Number(s.assisted)||0,s.total)),...(${skillMeasurement}&&questionById(s.focus.questionId)?.reassessment!==true&&questionById(s.focus.questionId)?.grade===s.grade&&questionById(s.focus.questionId)?.subject===s.subject?{focus:{purpose:s.focus.purpose,questionId:s.focus.questionId,...(s.focus.repeat===true?{repeat:true}:{})}}:{}),`);
  code = replaceExact(code, "assisted:s.ids.filter(id=>s.hints[id]).length};learn.sessions.push",
    `assisted:s.ids.filter(id=>s.hints[id]).length,...(${skillMeasurement}?{focus:{...s.focus}}:{})};learn.sessions.push`);
  code = replaceExact(code, "s.focus.repeat?'مراجعة لأسئلة سبق استخدامها؛ لا تُعد قياسًا مستقلًا.':", "s.focus.repeat?(s.focus.purpose==='assessment'?'أسئلة من مجموعة التدريب. تظهر الحلول بعد الإنهاء.':'مراجعة لأسئلة سبق استخدامها؛ لا تُعد قياسًا مستقلًا.'):"); 
  code = replaceExact(code, "function roundLabel(s){return s.focus?", "function roundLabel(s){if(s.focus?.purpose==='assessment')return 'تقويم المهارة';return s.focus?");
  code = replaceExact(code, "'اقرأ التغذية الراجعة ثم انتقل إلى النشاط وإعادة القياس.'", "s.focus.purpose==='assessment'?'أجب عن جميع الأسئلة. ستظهر النتيجة والتفسير عند الإنهاء.':'اقرأ التغذية الراجعة ثم انتقل إلى النشاط وتقويم المهارة.'");
  return code;
}

export function patchCompleteSkillPlan(source) {
  let code = source;
  code = replaceExact(code, " const paths={g3:", ' const balancedStudentAssessment=' + balancedStudentAssessment.toString() + ';\n const localReassessmentCandidates=' + localReassessmentCandidates.toString() + ';\n const paths={g3:');
  code = replaceExact(code, 'const fresh=transfer.filter(q=>!seen(q)),independent=fresh.length>0;', 'const fresh=localReassessmentCandidates(questions,anchor,state),independent=fresh.length>0;');
  code = replaceExact(code, 'let questions=w===9?all:w===1?', 'let questions=w===9?balancedStudentAssessment(all,state,30):w===1?');
  code = replaceExact(code, ' function showPlan(p){', ' const skillCheckpoint=' + browserSkillCheckpoint('localReassessmentCandidates') + ';\n function showPlan(p){');
  code = replaceExact(code, 'e=p.evidence,activity=p.activity;', 'e=p.evidence,activity=p.activity,checkpoint=skillCheckpoint(p,state()),comparison=checkpoint.comparison;');
  code = replaceExact(code, "e.status==='initial'?'حدد نقطة البداية':'افهم الفكرة ثم تدرب'", "'افهم الفكرة ثم تدرب'");
  code = replaceExact(code, "e.status==='initial'?'نفّذ السؤال أولًا لمعرفة نقطة البداية. يمكنك فتح الشرح عند الحاجة؛ وستظهر المساعدة في متابعة المحاولة.':'راجع طريقة التفكير، ثم حاول بنفسك. لا يكفي حفظ موضع الإجابة.'", "'افتح المثال عند الحاجة، ثم جرّب التدريب واقرأ تفسير إجابتك. تُسجَّل الاستعانة بالشرح في المتابعة.'");
  code = replaceExact(code, "e.status==='initial'?'ابدأ محاولة المهارة':'تدرب على المهارة'", "'تدرب على المهارة'");
  code = replaceExact(code, "لا توجد إجابات محفوظة لهذه المهارة. ابدأ بقياس قصير قبل اختيار التدخل.", "لا توجد إجابات محفوظة لهذه المهارة. ابدأ بالشرح والتدريب، ثم جرّب النشاط والتقويم.");
  code = replaceExact(code, '<span class="improve-step-number">٣</span><h2>', `<span class="improve-step-number">٣</span><h2>\${checkpoint.latest?(checkpoint.latest.focus.purpose==='reassessment'?'نتيجة إعادة القياس وخطوتك التالية':'نتيجة التقويم وخطوتك التالية'):'تقويم المهارة'}</h2>\${checkpoint.latest?\`<p class="skill-checkpoint-guidance"><strong>\${checkpoint.needsSupport?'علاج المهارة':'إثراء المهارة'}</strong> · \${ar(checkpoint.latest.score)} من \${ar(checkpoint.latest.total)}. \${checkpoint.needsSupport?'راجع طريقة الحل، ثم جرّب حل سؤال بمفردك واشرح سبب اختيارك.':'فسّر سبب إجابتك وطبّق الفكرة على مثال مختلف، ثم جرّب إعادة القياس.'}</p><button class="text-button" type="button" data-improve-start="\${question.id}" data-improve-purpose="practice">\${checkpoint.needsSupport?'ابدأ التدريب العلاجي':'تدريب إضافي للمهارة'}</button>\`:\`<p>\${checkpoint.assessmentUsesFresh?'حل الأسئلة بعد النشاط لترى النتيجة وخطوتك التالية. تظهر الحلول بعد الإنهاء.':'تقويم قصير من مجموعة التدريب. قد تكون الأسئلة مألوفة، وتفيد النتيجة في المراجعة.'}</p><button class="button primary" data-improve-start="\${question.id}" data-improve-purpose="assessment">ابدأ التقويم \${icon('target')}</button>\`}</section><section class="improve-step panel" data-skill-remeasurement><span class="improve-step-number">٤</span><h2>\${!checkpoint.latest?'إعادة القياس بعد التقويم':`);
  code = replaceExact(code, "${p.independent?'جرّب أسئلة بديلة':'راجع وثبّت الفهم'}</h2><p>",
    "p.independent?'إعادة القياس':'راجع وثبّت الفهم'}</h2>${comparison?`<p class=\"improve-comparison\" data-skill-comparison>تقويم المهارة <strong>${ar(comparison.before.score)} من ${ar(comparison.before.total)}</strong>، وآخر إعادة قياس دون مساعدة <strong>${ar(comparison.after.score)} من ${ar(comparison.after.total)}</strong>. النتيجتان من عينتين قصيرتين من المهارة نفسها. استعن بأدلة إضافية قبل الحكم على الإتقان.</p>`:''}${!checkpoint.latest?'<p>أكمل التقويم أولًا لتظهر خطوة العلاج أو الإثراء، ثم عُد لإعادة القياس.</p>':`<p>");
  code = replaceExact(code, '${p.criterion}</p></details></section></div>', '${p.criterion}</p></details>\`}</section></div>');
  code = replaceExact(code, 'data-improve-purpose="practice">${checkpoint.needsSupport?', 'data-improve-purpose="practice" data-skill-recommended-action>${checkpoint.needsSupport?');
  code = replaceExact(code, "className='button light'){return `<a class=\"${className}\" href=\"${p.hash}\" data-improvement-route>", "className='button light',reviewAssessment=false){return `<a class=\"${className}\" href=\"${p.hash}\" data-improvement-route${reviewAssessment?' data-improve-review-result':''}>");
  code = replaceExact(code, "'ابدأ خطة هذه المهارة','button primary')}", "'ابدأ خطة هذه المهارة','button primary',session.focus?.purpose==='assessment')}");
  code = replaceExact(code, "if(!p)return;const followup=target.dataset.improvePurpose==='reassessment',repeat=", "if(!p)return;const checkpoint=skillCheckpoint(p,state());if(target.dataset.improvePurpose==='assessment'){window.nafsLearning.startTargeted(checkpoint.assessmentIds,{focusQuestionId:p.anchor.id,purpose:'assessment',mode:'test',repeat:!checkpoint.assessmentUsesFresh});return;}const followup=target.dataset.improvePurpose==='reassessment';if(followup&&!checkpoint.latest)return;const repeat=");
  code = replaceExact(code, "session.focus?'ارجع إلى خطة المهارة':'ابدأ خطة هذه المهارة'", "session.focus?.purpose==='assessment'?((session.focus.repeat||session.ids.some(id=>session.responses?.[id]?.choice!==byId(bank,id)?.correct||session.hints?.[id]))?'انتقل إلى علاج المهارة':'انتقل إلى إثراء المهارة'):session.focus?.purpose==='activity'?'ارجع إلى خطة المهارة للتقويم':session.focus?'ارجع إلى خطة المهارة':'ابدأ خطة هذه المهارة'");

  code = replaceExact(code, "if(event.target.matches?.('[data-improve-explanation]')&&event.target.open)explained.add(event.target.dataset.improveExplanation);", "if(event.target.matches?.('[data-improve-explanation]')&&event.target.open){explained.add(event.target.dataset.improveExplanation);void window.nafsLearning?.markExposure?.([event.target.dataset.improveExplanation]);}");
  return code;
}

export function patchActivityExposure(source) {
  return replaceExact(source,
    "const mode=route.mode==='worksheet'?'worksheet':u.modes.includes(route.mode)?route.mode:modeFor(u);",
    "const mode=route.mode==='worksheet'?'worksheet':u.modes.includes(route.mode)?route.mode:modeFor(u);\n  void window.nafsLearning?.markExposure?.(questions(u).map(q=>q.id));");
}

export function patchOutcomeStudentContext(source) {
  let code = source;
  code = replaceExact(code, 'function analysis(questions,answers,{grade,subject,score,total}={})',
    'function analysis(questions,answers,{grade,subject,score,total,hints,assistedIds}={})');
  code = replaceExact(code, ' const correct=rows.filter(r=>r.status===', ` const statusById=new Map(rows.map(row=>[row.id,row.status]));
 const helped=new Set(Array.isArray(assistedIds)?assistedIds:[]);
 for(const skill of groups.values()){
  skill.assistedQuestionIds=skill.questionIds.filter(id=>answers?.[id]?.assisted===true||hints?.[id]===true||helped.has(id));
  const target=skill.wrong?'wrong':skill.unanswered?'unanswered':null;
  skill.followupQuestionIds=target?skill.questionIds.filter(id=>statusById.get(id)===target):
    skill.assistedQuestionIds.length?skill.assistedQuestionIds:skill.questionIds;
 }
 const correct=rows.filter(r=>r.status===`);
  code = replaceExact(code, 'const matched=skill.questionIds.map(',
    'const matched=(skill.followupQuestionIds||skill.questionIds).map(');
  code = replaceExact(code, "explanation:String(q.explanation||''),skill});",
    "explanation:String(q.explanation||''),skill,passage:q.passage&&typeof q.passage==='object'?q.passage:null,stimulus:q.stimulus||null});");
  code = replaceExact(code, 'function markup(model,', `function outcomeContext(row){
 const passage=row.passage?'<div class="outcome-passage"><h5>'+esc(row.passage.title||'النص')+'</h5><p>'+esc(row.passage.body||'')+'</p></div>':'';
 const visual=row.stimulus?(window.NafsQuestionVisuals?.render({stimulus:row.stimulus})||window.NafsVisuals?.render(row.stimulus)||'<p role="alert">تعذّر عرض معطيات السؤال. حدّث الصفحة لإكمال المراجعة.</p>'):'';
 return passage+visual;
}
function markup(model,`);
  code = replaceExact(code, ". '+fmt(r.question)+'</h4><b class=\"outcome-label ",
    ". '+fmt(r.question)+'</h4>'+outcomeContext(r)+'<b class=\"outcome-label ");
  return code;
}
