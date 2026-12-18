import {
  assertClassroomWrite, classroomDigest, classroomJsonInput, ClassroomRequestError,
  isClassroomId, readClassroomAccount, requireClassroomOrigin,
} from './classroom-account.mjs';
import { checkTargetRevision, isReportSkillId } from './independent-reassessment.js';

const endpoint = /^\/api\/classroom\/assignments\/([^/]+)\/report-assistant$/;
const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};
const reply = (data, status = 200, headers = {}) => Response.json(data, {
  status, headers: { ...privateHeaders, ...headers },
});
const fail = (status, code) => { throw new ClassroomRequestError(status, code); };

async function throttle(db, teacherId) {
  if (!db) return;
  const bucket = Math.floor(Date.now() / 600000);
  const key = await classroomDigest('report-assistant:' + teacherId + ':' + bucket);
  const row = await db.prepare('INSERT INTO classroom_limits(key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count')
    .bind(key, (bucket + 2) * 600).first();
  if (Number(row?.count || 0) > 60) fail(429, 'too_many_attempts');
}

function requestedActions(prompt, assignmentSubject = '') {
  const text = prompt.normalize('NFKC')
    .replace(/[\p{Mark}\u0640]/gu, '').replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[^\p{Letter}\p{Number}]+/gu, ' ')
    .replace(/(?:^| )(?:بدون|من دون|بلا) (?:ذكر )?(?:اسماء|الاسماء)(?: الطلاب| الطالبات)?(?= |$)/g, ' ')
    .replace(/\s+/g, ' ').trim();
  // Treat the text as a request for a view, never as code or a mutation.
  const privacyOrMutation = /(?:^| )(?:[وف]?(?:احذف|حذف|امسح|امسحي|عدل|عدلي|غيري|انشر|انشري|ارسل|ارسلي|ارسال|شارك|شاركي|ارشف|ارشفي|اسماء)|الاسماء|بالاسم|باسماء|اسم (?:الطالب|الطالبه|المعلم)|مفتاح الاجابه|بيانات شخصيه|كلمه المرور)(?= |$)/;
  const unrelated = /(?:^| )(?:الطقس|الجو|المخزون|الاسهم|السفر|السيره الذاتيه|انتخابات|(?:ال)?سلوك|(?:ال)?غياب|(?:ال)?حضور|(?:ال)?جاهزيه المدرسه|اداء المعلمين)(?= |$)/;
  const contrary = /(?:^| )(?:(?:تكليف|اختبار|فصل|صف) اخر|لا (?:اريد|ابغي|تجهز|تكتب|تعمل))(?= |$)/;
  const mentionedSubjects = [['science', 'علوم'], ['math', 'رياضيات'], ['reading', 'قراءه']];
  const otherSubject = mentionedSubjects
    .filter(([code]) => code !== assignmentSubject)
    .map(([, word]) => word)
    .join('|');
  const externalTest = new RegExp(`(?:^| )(?:اختبار|اختبارات|تدريب) (?:${otherSubject}|في موضوع)(?= |$)|(?:^| )(?:اختبار|اختبارات|تدريب) عن (?!نتائج |المهاره |مهاره )`);
  if (privacyOrMutation.test(text) || unrelated.test(text) || contrary.test(text) || externalTest.test(text)) {
    return { intent: 'unsupported' };
  }

  const report = /(?:^| )(?:[واف]?(?:ال)?(?:تقريرا?|تقارير|ملخصا?|نتيجه|نتايج|نتائج|درجه|درجات)|لخص|لخصي|حلل|حللي|تحليل|اضعف مهاره|اقل مهاره|المهارات المتعثره|نقاط الضعف|قراءه للاداء|مستوي (?:الفصل|الطلاب)|نسبه (?:النجاح|الاتقان|الاجابات))(?= |$)/.test(text);
  const plan = /(?:^| )(?:[فوب]?(?:ال)?(?:خطه|معالجه)|علاج|علاجيه|علاجي|عالج|عالجي|نعالج|يعالج|دعم المهاره)(?= |$)/.test(text);
  // A source reference such as "تقرير الاختبار" is not a request to create a test.
  const explicitPractice = /(?:^| )[فو]?(?:اختبار|اختبارا|اختبارات|تدريبا?|قياسا?|اعاده القياس|اسئله|مسوده اختبار)(?= |$)/.test(text);
  const followupPractice = /(?:^| )[فو]?(?:ال)?(?:قياس|اختبار|اختبارات|تدريب|اسئله) (?:متابعه|جديد(?:ه|ا)?|لاحق|بديله|مستقل)(?= |$)/.test(text);
  const sourceReference = /(?:تقريرا?|نتائج|ملخصا?|تحليل|خطه) (?:عن |لهذا |لهذه |ل)?(?:ال)?(?:اختبار|تدريب|قياس)(?= |$)/;
  const practice = followupPractice || (explicitPractice && !sourceReference.test(text));
  const actions = [report && 'report', plan && 'plan', practice && 'practice'].filter(Boolean);
  return { intent: actions.length > 1 ? 'combined' : actions[0] || 'unsupported', plan, practice };
}

async function readAssignmentApi(request, env, ctx, previous, path) {
  const headers = new Headers({ Cookie: request.headers.get('Cookie') || '' });
  const response = await previous.fetch(new Request(new URL(path, request.url), { headers }), env, ctx);
  if (response.ok) return response.json();
  await response.body?.cancel();
  if (response.status === 401) fail(401, 'login_required');
  if (response.status === 403) fail(403, 'subscription_required');
  if (response.status === 404) fail(404, 'assignment_not_found');
  fail(503, 'report_assistant_unavailable');
}

function assignmentSummary(detail, id) {
  const { assignment, students, questions } = detail;
  if (assignment?.id !== id || typeof assignment.title !== 'string' || typeof assignment.className !== 'string'
    || !Array.isArray(students) || !Array.isArray(questions) || questions.length > 60
    || new Set(questions.map(question => question?.id)).size !== questions.length) {
    fail(503, 'report_assistant_unavailable');
  }

  const submitted = students.filter(student => student.submitted_at != null);
  const skills = new Map();
  for (const question of questions) {
    if (typeof question?.id !== 'string' || !Number.isInteger(question.correct) || question.correct < 0 || question.correct > 3) {
      fail(503, 'report_assistant_unavailable');
    }
    if (typeof question.skill !== 'string' || !question.skill.trim()) continue;
    const key = JSON.stringify([question.group, question.skill]);
    const skill = skills.get(key) || {
      key, label: question.skill, correctCount: 0, attemptCount: 0, questionCount: 0, affected: new Set(),
    };
    skill.questionCount++;
    for (const student of submitted) {
      skill.attemptCount++;
      if (student.answers?.[question.id]?.choice === question.correct) skill.correctCount++;
      else skill.affected.add(student.id);
    }
    skills.set(key, skill);
  }
  // Count all opportunities on a final submission, including blank answers.
  // Compare the unrounded rates and prefer more evidence when tied.
  const ranked = [...skills.values()]
    .sort((a, b) => a.correctCount * b.attemptCount - b.correctCount * a.attemptCount
      || b.attemptCount - a.attemptCount || a.key.localeCompare(b.key, 'ar'))
    .map(({ affected, ...skill }) => ({
      ...skill, affectedCount: affected.size,
      percent: skill.attemptCount ? Math.round(skill.correctCount * 1000 / skill.attemptCount) / 10 : null,
    }));

  return {
    title: assignment.title, className: assignment.className, submittedCount: submitted.length,
    rosterCount: students.length, skills: ranked,
    weakestSkill: ranked.find(skill => skill.affectedCount) || null,
  };
}

function supportPlan(result, selectedSkill) {
  const evidence = result.skills?.find(skill => skill.id === selectedSkill.key);
  const target = result.learningTargets?.find(skill => skill.skillId === selectedSkill.key);
  if (!evidence || typeof target?.objective !== 'string' || !target.objective
    || !Number.isInteger(target.questionCount) || !Number.isInteger(evidence.affected)) return null;
  const practice = target.questionCount > 0
    ? 'استخدم أسئلة المهارة المتاحة في خطة الدعم، واطلب من الطلاب توضيح طريقة الحل أو الدليل.'
    : 'جهّز تمرينًا لهذه المهارة، فبنك الدعم الحالي لا يحتوي على أسئلة متاحة لها.';
  return {
    skillLabel: selectedSkill.label,
    affectedCount: evidence.affected,
    supportQuestionCount: target.questionCount,
    steps: [
      'في بداية الأسبوع، حدد سبب الخطأ مع الطلاب المحتاجين إلى الدعم في هذه المهارة.',
      target.objective,
      practice,
      'في نهاية الأسبوع، راجع تطبيقًا مستقلًا للمهارة بعد الدعم وسجّل النتيجة لكل طالب.',
    ],
  };
}

function verifySummarySnapshot(result, id, summary, skillId) {
  if (result.sourceAssignmentId !== id || !result.summary || (result.skillId ?? null) !== skillId) {
    fail(503, 'report_assistant_unavailable');
  }
  if (result.summary.submitted !== summary.submittedCount || result.summary.total !== summary.rosterCount) {
    fail(409, 'draft_stale');
  }
}

async function practiceDraft(result, assignment, selectedSkill, skillId) {
  const proof = result.independence;
  if (proof?.scope !== 'linked-assignment-chain' || proof.sourceAssignmentId !== assignment.id || proof.verified !== true
    || !Array.isArray(result.targetStudents) || !result.targetStudents.length
    || result.targetStudents.some(student => !isClassroomId(student?.id))
    || !Array.isArray(result.questionIds) || !result.questionIds.length || result.questionIds.length > 60
    || !Array.isArray(result.worksheet?.questions) || result.worksheet.questions.length !== result.questionIds.length) {
    fail(503, 'report_assistant_unavailable');
  }
  const covered = result.learningTargets.filter(target => target.questionCount > 0);
  if (!covered.some(target => target.skillId === selectedSkill.key)
    || (skillId && (covered.length !== 1 || proof.skillId !== skillId
      || result.targetStudents.length !== selectedSkill.affectedCount))) {
    fail(503, 'report_assistant_unavailable');
  }
  return {
    title: result.title, className: assignment.className, grade: assignment.grade, subject: assignment.subject,
    questionIds: result.questionIds, questionCount: result.questionIds.length, targetCount: result.targetStudents.length,
    skills: covered.map(target => target.name), linkedSourceAssignmentId: assignment.id, stage: 'check',
    ...(skillId ? {skillId} : {}),
    targetRevision: await checkTargetRevision(result),
    questions: result.worksheet.questions.map(question => ({
      id: question.id, text: question.question, options: question.options,
      passage: question.passage, stimulus: question.stimulus,
    })),
  };
}

export async function routeReportAssistant(request, env, ctx, { previous }) {
  const match = new URL(request.url).pathname.match(endpoint);
  if (!match) return null;
  if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405, { Allow: 'POST' });

  try {
    requireClassroomOrigin(request, env);
    const account = await readClassroomAccount(request, env, ctx, previous);
    assertClassroomWrite(request, account);
    await throttle(env.DB, account.teacher.id);
    const id = match[1];
    if (!isClassroomId(id)) fail(404, 'assignment_not_found');
    const input = await classroomJsonInput(request, 4096);
    if (Object.keys(input).some(key => !['prompt', 'skillId'].includes(key)) || typeof input.prompt !== 'string'
      || !input.prompt.trim() || input.prompt.length > 400) fail(400, 'invalid_prompt');
    if (input.skillId !== undefined && !isReportSkillId(input.skillId)) fail(400, 'invalid_report_skill');
    const skillId = input.skillId ?? null;

    const assignmentPath = '/api/classroom/assignments/' + id;
    // Reuse the established owner and entitlement gate on the selected report.
    const detail = await readAssignmentApi(request, env, ctx, previous, assignmentPath);
    const { intent, plan, practice } = requestedActions(input.prompt, detail?.assignment?.subject || '');
    const output = { ok: true, intent, summary: null, plan: null, draft: null, message: '' };
    if (intent === 'unsupported') {
      output.message = 'اطلب ملخص نتائج، أو خطة دعم، أو قياس متابعة للتكليف المحدد.';
      return reply(output);
    }

    const summary = assignmentSummary(detail, id);
    const selected = skillId ? summary.skills.find(skill => skill.key === skillId) : summary.weakestSkill;
    if (skillId && !selected) fail(404, 'report_skill_not_found');
    if (skillId) summary.selectedSkill = selected;
    output.summary = summary;
    if (!selected?.affectedCount) {
      if (skillId) output.reasonCode = summary.submittedCount ? 'no_priority' : 'no_submissions';
      output.message = !summary.submittedCount
        ? 'لم يصل تسليم نهائي لهذا التكليف بعد.'
        : skillId
          ? 'لم تظهر إجابات تحتاج دعمًا في هذه المهارة ضمن التسليمات الحالية.'
          : detail.questions.length
          ? 'لم تظهر مهارة مصنّفة تستدعي دعمًا في التسليمات المتاحة.'
          : 'هذا التكليف يحتوي على أنشطة دون أسئلة يمكن تحليلها بحسب المهارة.';
      return reply(output);
    }

    const messages = ['تعتمد الأرقام على التسليمات النهائية وتشمل الأسئلة المتروكة.'];
    if (summary.submittedCount < 5) messages.push('عدد التسليمات صغير؛ راجع الشواهد الصفية قبل تعميم النتيجة.');
    if (detail.assignment.kind === 'practice') messages.push('المصدر تدريب وقد تتضمن نتائجه استخدام التلميحات.');
    const remediationPath = assignmentPath + '/remediation';
    const scopeQuery = skillId ? 'skillId=' + encodeURIComponent(skillId) : '';
    if (plan) {
      const remediation = await readAssignmentApi(request, env, ctx, previous,
        remediationPath + (scopeQuery ? '?' + scopeQuery : ''));
      verifySummarySnapshot(remediation, id, summary, skillId);
      output.plan = supportPlan(remediation, selected);
      if (!output.plan) messages.push('لم تتوفر خطة دعم موثّقة لهذه المهارة.');
    }
    if (practice) {
      if (detail.assignment.archived) {
        messages.push('استعد التكليف من الأرشيف لإنشاء قياس متابعة.');
      } else if (account.teacher.active !== true) {
        messages.push('إنشاء قياس المتابعة يتطلب اشتراك المعلم.');
      } else {
        const check = await readAssignmentApi(request, env, ctx, previous,
          remediationPath + '?stage=check' + (scopeQuery ? '&' + scopeQuery : ''));
        verifySummarySnapshot(check, id, summary, skillId);
        if (check.eligible) {
          output.draft = await practiceDraft(check, detail.assignment, selected, skillId);
          messages.push(skillId
            ? 'تخص المسودة المهارة المختارة والطلاب الذين ظهرت لديهم حاجة للدعم في تسليماتهم.'
            : 'تغطي المسودة المهارات الظاهرة أدناه وتخص الطلاب المحتاجين إليها في هذا التكليف.');
          messages.push('جرى استبعاد أسئلة القياس الأول وورقة الدعم الحالية والتكليفات المرتبطة المسجلة.');
          if (skillId && output.draft.questionCount === 1) {
            output.reasonCode = 'single_independent_question';
            messages.push('يتوفر سؤال بديل واحد لهذه المهارة. نتيجته مؤشر محدود ويحتاج إلى شواهد أخرى.');
          }
        } else {
          if (skillId) output.reasonCode = check.reasonCode;
          messages.push(check.reason || 'تعذّر إعداد قياس متابعة بأسئلة بديلة لهذا التكليف.');
        }
      }
    }
    output.message = messages.join(' ');
    return reply(output);
  } catch (error) {
    if (error instanceof ClassroomRequestError) return reply({ error: error.code }, error.status);
    return reply({ error: 'report_assistant_unavailable' }, 503);
  }
}
