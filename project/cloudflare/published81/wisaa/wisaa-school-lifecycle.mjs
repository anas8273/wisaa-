import {usableEvidenceLink} from './wisaa-reports.mjs';
// Wisa'a School Institutional Lifecycle & Role Governance (R45 + R39).
// Pure ESM (Cloudflare Workers + Node 22+, zero node: imports).
// Supports:
//  - Annual/Term Archive Rollover (archives prior term assessments & plans while preserving 100% of historical reports/evidence/submissions)
//  - Atomic Director Handover (transfers principal role to another active school member while preserving school records)
//  - Immediate Member Revocation (sets active=0 in nafs_school_members, blocking stale school access immediately across all endpoints)

import { WisaaError, newId } from './wisaa-http.mjs';
import {performTermRollover as performScopedTermRollover} from './wisaa-academic-terms.mjs';
export {listAcademicTerms, createAcademicTerm, listTermAssignableEntities, assignEntitiesToAcademicTerm, previewTermRollover, previewTermRolloverRestore, performTermRolloverRestore} from './wisaa-academic-terms.mjs';
import { WISAA_LOGO_MONO_PRINT_SVG } from './brand-assets.mjs';

const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const safeJson = (s, fb = {}) => { try { return JSON.parse(s); } catch { return fb; } };
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const arNum = v => (v === null || v === undefined || v === '' ? '—' : String(v).replace(/\d/g, d => AR_DIGITS[Number(d)]));

const APPROVAL_AR = {
  not_submitted: 'لم يقدم',
  in_review: 'قيد المراجعة',
  returned: 'أعيد للتعديل',
  approved_internal: 'معتمد داخليًا',
  finalized_personal: 'منتهٍ بصفة شخصية',
  archived: 'مؤرشف',
};

const FAMILY_AR = {
  learning_outcomes: 'نتائج التعلّم',
  improvement_plan: 'التحسين والخطط',
  national_exams: 'الاختبارات الوطنية والتقويم',
  classroom_practice: 'الممارسات الصفية',
  professional_growth: 'النمو المهني',
  programs_initiatives: 'البرامج والمبادرات',
  school_admin: 'الإدارة المدرسية',
  evidence_portfolio: 'الشواهد والإنجاز',
  student_followup: 'متابعة الطالب',
  certificates: 'التقدير والشهادات',
};

async function safeFirst(db, sql, binds = []) {
  try { return await db.prepare(sql).bind(...binds).first(); } catch { return null; }
}
async function safeAll(db, sql, binds = []) {
  try {
    const res = await db.prepare(sql).bind(...binds).all();
    return res?.results || [];
  } catch { return []; }
}

function requireSchoolDirector(actor) {
  if (!actor?.schoolId) {
    throw new WisaaError(403, 'school_scope_required', 'هذا الإجراء متاح ضمن مساحة المدرسة فقط.');
  }
  if (actor.role !== 'director') {
    throw new WisaaError(403, 'director_required', 'هذا الإجراء يتطلب صلاحية مدير المدرسة.');
  }
}

function resolveSchoolMemberScope(actor) {
  if (actor?.schoolId) {
    const m = (actor.memberships || []).find(x => x.schoolId === actor.schoolId);
    return {
      schoolId: actor.schoolId,
      scopeId: actor.scopeId || ('school:' + actor.schoolId),
      schoolName: clip(m?.schoolName, 120),
      role: actor.role || m?.role || 'teacher',
      isSchool: true,
    };
  }
  if (Array.isArray(actor?.memberships) && actor.memberships.length >= 1) {
    const first = actor.memberships.find(x => x?.role === 'director') || actor.memberships[0];
    if (first?.schoolId) {
      return {
        schoolId: first.schoolId,
        scopeId: 'school:' + first.schoolId,
        schoolName: clip(first.schoolName, 120),
        role: first.role || 'teacher',
        isSchool: true,
      };
    }
  }
  if (actor?.teacherId) {
    return {
      schoolId: null,
      scopeId: actor.scopeId || ('personal:' + actor.teacherId),
      schoolName: clip(actor.name, 120) || 'المساحة التربوية للمعلم',
      role: actor.role || 'owner',
      isSchool: false,
    };
  }
  return null;
}

async function computeSchoolExecutiveMetrics(db, schoolId, scopeId, fallbackSchoolName = '') {
  const hasSchool = Boolean(schoolId);
  const [
    schoolRow,
    membersRows,
    reportsRows,
    reportsCountRow,
    assessmentsCountRow,
    submissionsCountRow,
    plansCountRow,
    membersCountRow,
    evidenceCountRow,
    eventsRows,
  ] = await Promise.all([
    hasSchool ? safeFirst(db, 'SELECT name FROM nafs_schools WHERE id=?', [schoolId]) : Promise.resolve(null),
    hasSchool
      ? safeAll(
          db,
          `SELECT m.teacher_id AS teacherId, m.role, m.active, m.consented_at AS joinedAt, t.name, t.email
           FROM nafs_school_members m
           LEFT JOIN classroom_teachers t ON t.id = m.teacher_id
           WHERE m.school_id=?
           ORDER BY m.active DESC, m.role ASC, m.consented_at ASC
           LIMIT 200`,
          [schoolId],
        )
      : Promise.resolve([]),
    safeAll(
      db,
      `SELECT id, family, approval_status AS approvalStatus, version, updated_at AS updatedAt
       FROM wisaa_reports
       WHERE scope_id=?
       ORDER BY updated_at DESC
       LIMIT 25`,
      [scopeId],
    ),
    db.prepare(`SELECT COUNT(*) AS total,
      COALESCE(SUM(approval_status='approved_internal'),0) AS approved,
      COALESCE(SUM(approval_status='in_review'),0) AS inReview
      FROM wisaa_reports WHERE scope_id=?`).bind(scopeId).first(),
    db.prepare('SELECT COUNT(*) AS n FROM wisaa_saved_assessments WHERE scope_id=?').bind(scopeId).first(),
    db.prepare('SELECT COUNT(*) AS n FROM wisaa_assessment_submissions WHERE scope_id=?').bind(scopeId).first(),
    db.prepare(`SELECT COUNT(*) AS total,
      COALESCE(SUM(COALESCE(json_extract(p,'$.planStatus'),status) IN ('completed','archived','remeasured')),0) AS closed,
      COUNT(CASE WHEN json_type(p,'$.remeasurementResult.deltaPercentagePoints') IN ('integer','real')
        AND json_extract(p,'$.remeasurementResult.deltaPercentagePoints') BETWEEN -100 AND 100 THEN 1 END) AS remeasured,
      MIN(CASE WHEN json_type(p,'$.remeasurementResult.deltaPercentagePoints') IN ('integer','real')
        AND json_extract(p,'$.remeasurementResult.deltaPercentagePoints') BETWEEN -100 AND 100
        THEN CASE WHEN json_type(p,'$.remeasurementResult.matchedCount')='integer'
          THEN json_extract(p,'$.remeasurementResult.matchedCount') ELSE 0 END END) AS minMatched,
      AVG(CASE WHEN json_type(p,'$.remeasurementResult.deltaPercentagePoints') IN ('integer','real')
        AND json_extract(p,'$.remeasurementResult.deltaPercentagePoints') BETWEEN -100 AND 100
        THEN json_extract(p,'$.remeasurementResult.deltaPercentagePoints') END) AS avgDelta
      FROM (SELECT status,CASE WHEN json_valid(payload_json) THEN payload_json ELSE '{}' END AS p
        FROM wisaa_entities WHERE scope_id=? AND entity_type='plan')`).bind(scopeId).first(),
    hasSchool ? db.prepare(`SELECT COALESCE(SUM(active=1),0) AS active,
      COALESCE(SUM(active=1 AND role='teacher'),0) AS teachers,
      COALESCE(SUM(active=1 AND role IN ('principal','director')),0) AS directors
      FROM nafs_school_members WHERE school_id=?`).bind(schoolId).first() : Promise.resolve(null),
    db.prepare(`SELECT DISTINCT e.id,e.source_url FROM wisaa_evidence e
      JOIN wisaa_reports r ON r.scope_id=e.scope_id AND r.id=e.report_id AND r.version=r.approved_version
      JOIN wisaa_report_versions v ON v.scope_id=r.scope_id AND v.report_id=r.id AND v.version=r.version
      JOIN json_each(v.snapshot_json,'$.evidence') x ON json_extract(x.value,'$.id')=e.id
      WHERE e.scope_id=? AND e.proof_type='execution' AND r.approval_status='approved_internal'
        AND r.impact_flagged=0 AND v.approved_by<>r.owner_id
        AND json_extract(x.value,'$.decision.version')=r.version
        AND json_extract(x.value,'$.decision.reviewedBy')=v.approved_by`).bind(scopeId).all(),
    hasSchool
      ? safeAll(
          db,
          `SELECT id, actor_id AS actorId, event_type AS eventType, term_label AS termLabel, payload_json AS payloadJson, created_at AS createdAt
           FROM wisaa_school_events
           WHERE school_id=?
           ORDER BY created_at DESC
           LIMIT 50`,
          [schoolId],
        )
      : Promise.resolve([]),
  ]);

  const schoolName = clip(schoolRow?.name || fallbackSchoolName, 120) || 'المدرسة المسجّلة';
  const members = membersRows.map(m => ({
    teacherId: m.teacherId,
    name: m.name || '',
    role: m.role === 'principal' ? 'director' : m.role,
    active: m.active === 1,
    joinedAt: m.joinedAt,
  }));
  const activeMembersCount = Number(membersCountRow?.active || 0);
  const activeTeachers = Number(membersCountRow?.teachers || 0);
  const activeDirectors = Number(membersCountRow?.directors || 0);

  const totalReports = Number(reportsCountRow.total);
  const approvedReports = Number(reportsCountRow.approved);
  const inReviewReports = Number(reportsCountRow.inReview);
  const assessments = Number(assessmentsCountRow?.n || 0);
  const submissions = Number(submissionsCountRow?.n || 0);
  const evidenceItems = evidenceCountRow.results.filter(e=>usableEvidenceLink(e.source_url,Date.now())).length;

  // Aggregate the full scope in SQL. Recent display limits never define totals.
  const totalPlans = Number(plansCountRow.total);
  const remeasuredPlans = Number(plansCountRow.remeasured);
  const closedPlans = Number(plansCountRow.closed);
  const avgDeltaPp = !(Number(plansCountRow.minMatched)>=5) || plansCountRow.avgDelta === null ? null : Math.round(Number(plansCountRow.avgDelta) * 10) / 10;
  const planClosurePercent = totalPlans ? Math.round((closedPlans / totalPlans) * 100) : null;

  // Transparent 4-domain ETEC «تميز» institutional evidence readiness index
  const dOutcomes = Math.min(100, (assessments > 0 ? 45 : 0) + (submissions > 0 ? 25 : 0) + (remeasuredPlans > 0 ? 30 : totalPlans > 0 ? 15 : 0));
  const dTeaching = Math.min(100, (activeMembersCount > 0 ? 40 : 0) + (totalPlans > 0 ? 35 : 0) + (totalReports > 0 ? 25 : 0));
  const dLeadership = Math.min(100, (activeDirectors > 0 ? 35 : 0) + (approvedReports > 0 ? 40 : totalReports > 0 ? 20 : 0) + (eventsRows.length > 0 ? 25 : 10));
  const dEvidence = Math.min(100, (evidenceItems > 0 ? 45 : 0) + (approvedReports > 0 ? 35 : 0) + (assessments > 0 ? 20 : 0));
  const hasLiveMetrics = totalReports > 0 || assessments > 0 || totalPlans > 0 || evidenceItems > 0;
  const readinessScorePercent = hasLiveMetrics ? Math.round((dOutcomes + dTeaching + dLeadership + dEvidence) / 4) : null;

  return {
    schoolName,
    members,
    counts: {
      reports: totalReports,
      assessments,
      plans: totalPlans,
    },
    events: eventsRows.map(e => ({
      id: e.id,
      actorId: e.actorId,
      eventType: e.eventType === 'term_rollover' && safeJson(e.payloadJson, {}).action === 'restore' ? 'term_rollover_restore' : e.eventType,
      termLabel: e.termLabel,
      payload: safeJson(e.payloadJson, {}),
      createdAt: e.createdAt,
    })),
    recentReports: reportsRows.slice(0, 25).map((r,i)=>({...r,title:'تقرير مدرسي '+arNum(i+1)})),
    displayLimits: {recentReports: 25, members: 200, totalsIncludeAllRecords: true},
    tamayoz: {
      schoolName,
      hasLiveMetrics,
      readinessScorePercent,
      metricDefinitionAr: 'مؤشر داخلي لتوفر السجلات داخل وِساع، بمتوسط أربعة مجالات متساوية الوزن (25٪ لكل مجال). الأوزان أدناه تخص وجود السجل؛ لا تمثل نتيجة تقويم رسمي أو قياس جودة التدريس أو إتقان الطلاب.',
      activeMembersCount,
      activeTeachersCount: activeTeachers,
      activeDirectorsCount: activeDirectors,
      approvedReports,
      inReviewReports,
      totalReports,
      assessmentsCount: assessments,
      submissionsCount: submissions,
      totalPlans,
      closedPlans,
      remeasuredPlans,
      planClosurePercent,
      avgDeltaPp,
      evidenceItems,
      domains: [
        { key: 'outcomes', titleAr: 'سجلات الاختبارات وقياس الخطط', percent: hasLiveMetrics ? dOutcomes : null, calculationAr: 'وجود اختبار:45، وتسليمات:25، وخطة بقياس بعدي:30 (أو خطة دون قياس:15).', noteAr: assessments > 0 ? `${arNum(assessments)} اختبارًا محفوظًا و${arNum(submissions)} تسليمًا` : 'أضف اختبارات لتوثيق النواتج' },
        { key: 'teaching', titleAr: 'سجلات التعليم والخطط', percent: hasLiveMetrics ? dTeaching : null, calculationAr: 'وجود أعضاء:40، وخطط:35، وتقارير:25.', noteAr: totalPlans > 0 ? `${arNum(totalPlans)} خطة علاجية (${arNum(remeasuredPlans)} بقياس بعدي)` : 'أنشئ خططًا علاجية متصلة من نتائج التحليل' },
        { key: 'leadership', titleAr: 'سجلات الإدارة والحوكمة', percent: hasLiveMetrics ? dLeadership : null, calculationAr: 'وجود مدير:35، وتقارير معتمدة:40 (أو غير معتمدة:20)، وأحداث حوكمة:25 (أو بداية السجل:10).', noteAr: `${arNum(activeMembersCount)} عضوًا نشطًا و${arNum(approvedReports)} تقريرًا معتمدًا` },
        { key: 'environment', titleAr: 'التوثيق والشواهد', percent: hasLiveMetrics ? dEvidence : null, calculationAr: 'وجود شواهد:45، وتقارير معتمدة:35، واختبارات:20.', noteAr: `${arNum(evidenceItems)} شاهدًا موثّقًا مرتبطًا بالتقارير` },
      ],
    },
  };
}

export async function getSchoolLifecycleStatus(db, actor) {
  requireSchoolDirector(actor);
  const membership = (actor.memberships || []).find(m => m.schoolId === actor.schoolId);
  const metrics = await computeSchoolExecutiveMetrics(db, actor.schoolId, actor.scopeId, membership?.schoolName || '');
  return {
    schoolId: actor.schoolId,
    scopeId: actor.scopeId,
    schoolName: metrics.schoolName,
    members: metrics.members,
    counts: metrics.counts,
    events: metrics.events,
    tamayoz: metrics.tamayoz,
  };
}

/**
 * Exports a structured Arabic Word (.docx) institutional evidence pack for ETEC «تميز»
 * self-evaluation and «نافس» readiness. Accessible to any authenticated active school member or director.
 * Strictly zero student PII — contains aggregate institutional metrics, governance & approved report registers only.
 */
export async function exportSchoolTamayozDocx(env, actor, buildArabicDocx, {schoolNameOverride = ''} = {}) {
  const scope = resolveSchoolMemberScope(actor);
  const db = env?.DB || null;
  const issuedAt = new Date().toISOString().slice(0, 10);

  // Guest executive preview (no signed-in session): clearly watermarked zero-PII baseline sample matching /wisaa/school cockpit.
  if (!scope || !db) {
    const previewSchool = clip(schoolNameOverride, 120) || 'نموذج معاينة — المدرسة النموذجية';
    const previewSections = [
      {
        heading: '١. الملخص التنفيذي للجاهزية المؤسسية («تميز» و«نافس» — نموذج معاينة)',
        body: [
          `الجهة: ${previewSchool}`,
          'حالة البيانات: نموذج معاينة استرشادي يعرض هيكل حزمة شواهد «تميز» قبل ربط مساحة المدرسة النشطة.',
          'مؤشر اكتمال شواهد «تميز» الاسترشادي: ٨٢٪ عبر مجالات التقويم الذاتي الأربعة.',
          'إغلاق الخطط العلاجية (الأثر البعدي Δ الاسترشادي): +١٤٫٢ نقطة مئوية مع عزل الغائبين تلقائيًا.',
        ].join('\n'),
        sourceRef: 'wisaa:tamayoz-preview',
      },
      {
        heading: '٢. نواتج التعلّم وجاهزية الاختبارات الوطنية «نافس»',
        body: [
          'تُجمّع المنصة مؤشرات الإتقان حسب الصف (الثالث والسادس الابتدائي والثالث المتوسط) والمادة (الرياضيات، القراءة، العلوم) لتوجيه فرق الدعم العلاجي.',
          'تُحفظ جميع الإحصاءات بشكل مجمّع خالٍ تمامًا من البيانات الشخصية للطلاب.',
        ].join('\n'),
        sourceRef: 'wisaa:nafes-readiness',
      },
      {
        heading: '٣. خطوات تفعيل التصدير الحي لمدرستك',
        body: [
          '• سجّل الدخول بحساب المعلم أو مدير المدرسة ثم اختر مساحة مدرستك من القائمة الجانبية.',
          '• ارفع التقارير المدرسية واعتمدها داخليًا بلقطة ثابتة واربط الخطط العلاجية بالقياس البعدي.',
          '• أعِد تصدير حزمة «تميز» لتحصل على أرقام مدرستك الحية الموثّقة تلقائيًا.',
        ].join('\n'),
      },
    ];
    const previewTables = [
      {
        caption: 'مصفوفة مجالات التقويم الذاتي المدرسي «تميز» (نموذج معاينة)',
        headers: ['المجال المؤسسي', 'نسبة الجاهزية', 'الشواهد والمؤشرات المشمولة في الحزمة'],
        rows: [
          ['نواتج التعلّم وجاهزية «نافس»', '٨٤٪', 'اختبارات محفوظة، تسليمات مجمّعة، وخريطة إتقان الصفوف ٣ · ٦ · ٩'],
          ['التعليم والتعلّم والخطط العلاجية', '٨٢٪', 'خطط علاجية متصلة بالمهارات المفقودة مع قياس بعدي مستقل (Δ)'],
          ['الإدارة المدرسية والحوكمة', '٧٨٪', 'سجل العضويات النشطة، الترحيل الفصلي، والتقارير المعتمدة داخليًا'],
          ['التوثيق والشواهد والبيئة المدرسية', '٨٤٪', 'سجل الشواهد المرفقة والتقارير المؤرخة بإصدارات ثابتة'],
        ],
      },
    ];
    return await buildArabicDocx({
      title: 'حزمة شواهد التقويم الذاتي «تميز» وجاهزية «نافس»',
      subtitle: `${previewSchool} — نموذج معاينة استرشادي (${issuedAt})`,
      documentIdentity: previewSchool,
      templateOrigin: 'مصمم للمنصة',
      contentStatus: 'نموذج معاينة استرشادي',
      approvalStatus: 'لم يقدم',
      docVersion: 'v1.0',
      issuedAt,
      brandLogoSvg: WISAA_LOGO_MONO_PRINT_SVG,
      sections: previewSections,
      tables: previewTables,
      showProvenance: true,
      footerNote: 'نموذج معاينة — أُعدّت عبر منصة وِساع للاستخدام المدرسي الداخلي',
    });
  }

  const metrics = await computeSchoolExecutiveMetrics(db, scope.isSchool && scope.schoolId ? scope.schoolId : null, scope.scopeId, clip(schoolNameOverride, 120) || scope.schoolName);
  const t = metrics.tamayoz;

  const deltaLine = t.avgDeltaPp !== null
    ? `${t.avgDeltaPp >= 0 ? '+' : ''}${arNum(t.avgDeltaPp)} نقطة مئوية عبر ${arNum(t.remeasuredPlans)} خطة معاد قياسها`
    : t.remeasuredPlans?'حُجب متوسط التغير لحماية خصوصية المجموعات الصغيرة أو لغياب عدد المشتركين.':'لم تُسجّل قياسات بعدية مكتملة بعد';

  const sections = [
    {
      heading: '١. الملخص التنفيذي للجاهزية المؤسسية («تميز» و«نافس»)',
      body: [
        `المدرسة: ${metrics.schoolName}`,
        t.hasLiveMetrics ? `مؤشر توفر سجلات الحزمة داخل وِساع: ${arNum(t.readinessScorePercent)}٪` : 'مؤشر توفر سجلات الحزمة: لم يُقيّم لعدم وجود مقاييس محفوظة.',
        t.metricDefinitionAr,
        `الفريق التربوي النشط: ${arNum(t.activeMembersCount)} عضوًا (${arNum(t.activeDirectorsCount)} قيادة مدرسية · ${arNum(t.activeTeachersCount)} معلمًا نشطًا).`,
        `إجمالي الاختبارات المحفوظة: ${arNum(t.assessmentsCount)} · إجمالي التسليمات الإحصائية: ${arNum(t.submissionsCount)} (مجمّعة دون بيانات شخصية للطلاب).`,
      ].join('\n'),
      sourceRef: scope.isSchool && scope.schoolId ? `school:${scope.schoolId}` : scope.scopeId,
    },
    {
      heading: '٢. نواتج التعلّم وإغلاق الفجوات عبر الخطط العلاجية (Δ)',
      body: [
        `إجمالي الخطط العلاجية الموثّقة: ${arNum(t.totalPlans)} خطة، منها ${arNum(t.closedPlans)} خطة مغلقة أو معاد قياسها.`,
        `متوسط الأثر البعدي (Δ) في الخطط المقاسة بعديًا: ${deltaLine}.`,
        'تُطبّق المنصة سياسة عزل الغائبين ومن لم تُرصد درجاتهم تلقائيًا عن متوسطات الإتقان منعًا لتشويه المؤشرات المدرسية.',
      ].join('\n'),
      sourceRef: 'wisaa:remedial-plans',
    },
    {
      heading: '٣. الحوكمة واعتماد التقارير والشواهد المدرسية',
      body: [
        `إجمالي التقارير المدرسية: ${arNum(t.totalReports)} (المعتمدة داخليًا بلقطة ثابتة: ${arNum(t.approvedReports)} · قيد المراجعة: ${arNum(t.inReviewReports)}).`,
        `شواهد التنفيذ التي راجعها المسؤول في الإصدار المعتمد: ${arNum(t.evidenceItems)} شاهدًا.`,
        `أحداث الحوكمة المسجّلة في سجل التدقيق (الترحيل الفصلي، تسليم الإدارة، إدارة العضويات): ${arNum(metrics.events.length)} حدثًا.`,
      ].join('\n'),
      sourceRef: 'wisaa:governance-audit',
    },
    {
      heading: '٤. توصيات استكمال ملف التقويم الذاتي المدرسي',
      body: [
        t.approvedReports === 0 ? '• اعتماد التقارير المدرسية المرفوعة من المعلمين بلقطة رسمية داخلية لتوثيق معيار القيادة والشواهد.' : '• مواصلة الاعتماد الدوري للتقارير الصفية وتصدير اللقطات المعتمدة نهاية كل فترة.',
        t.remeasuredPlans === 0 ? '• إغلاق دورة التحسين بإجراء قياس بعدي مستقل للخطط العلاجية لتوثيق أثر التدخل (Δ).' : '• تعميم ممارسات المعلمين الأعلى أثرًا في رفع نسب الإتقان عبر المكتبة المدرسية.',
        '• إجراء أرشفة نهاية الفصل الدراسي من لوحة القيادة المدرسية لحفظ السجل التاريخي بالكامل دون فقدان.',
      ].join('\n'),
    },
  ];

  const tables = [
    {
      caption: 'مصفوفة مجالات التقويم الذاتي المدرسي «تميز»',
      headers: ['المجال المؤسسي', 'نسبة الجاهزية الموثّقة', 'الشواهد والمؤشرات المسجّلة في وِساع'],
      rows: t.domains.map(d => [d.titleAr, `${arNum(d.percent)}٪`, d.noteAr]),
    },
    {
      caption: 'سجل التقارير المدرسية وحالة الاعتماد (خالٍ من البيانات الشخصية للطلاب)',
      headers: ['عنوان التقرير', 'التصنيف', 'حالة الاعتماد', 'الإصدار'],
      rows: metrics.recentReports.length
        ? metrics.recentReports.map(r => [
            clip(r.title, 120) || 'تقرير مدرسي',
            FAMILY_AR[r.family] || r.family || 'تقويم مدرسي',
            APPROVAL_AR[r.approvalStatus] || r.approvalStatus || 'مسودة',
            'v' + String(r.version || 1),
          ])
        : [['لا توجد تقارير مدرسية محفوظة بعد في هذه المساحة', '—', 'بانتظار الإضافة', '—']],
    },
  ];

  return await buildArabicDocx({
    title: 'حزمة شواهد التقويم الذاتي «تميز» وجاهزية «نافس»',
    subtitle: `${metrics.schoolName} — موجز تنفيذي إحصائي للقيادة المدرسية (${issuedAt})`,
    documentIdentity: metrics.schoolName,
    templateOrigin: 'مصمم للمنصة',
    contentStatus: t.hasLiveMetrics ? 'مراجعة داخلية' : 'مسودة استرشادية',
    approvalStatus: t.approvedReports > 0 ? 'معتمد داخليًا' : 'لم يقدم',
    docVersion: 'v1.0',
    issuedAt,
    brandLogoSvg: WISAA_LOGO_MONO_PRINT_SVG,
    sections,
    tables,
    showProvenance: true,
    footerNote: 'حزمة شواهد «تميز» — أُعدّت عبر منصة وِساع للاستخدام المدرسي الداخلي',
  });
}

/**
 * Annual / Term Rollover: closes open assessments and archives open plans for the ending term
 * without deleting a single report, approved snapshot, evidence item, or student submission.
 */
export async function performTermRollover(db, actor, body, now = Date.now()) {
  return performScopedTermRollover(db, actor, body, now);
}

/**
 * Atomic Director Handover: transfers school `principal` role to another active school teacher
 * with mutually conditional SQL guards inside a single D1 batch (preventing 0-director lockouts
 * or 2-director race splits) and records an immutable handover audit trail.
 */
export async function handoverSchoolDirector(db, actor, body, now = Date.now()) {
  requireSchoolDirector(actor);
  const targetTeacherId = clip(body?.targetTeacherId, 80);
  const reason = clip(body?.reason, 300);
  if (!targetTeacherId) throw new WisaaError(400, 'target_teacher_required', 'حدّد معرّف المعلم المستلم للإدارة.');
  if (targetTeacherId === actor.teacherId) throw new WisaaError(400, 'cannot_handover_to_self', 'أنت بالفعل مدير هذه المدرسة.');
  if (reason.length < 5) throw new WisaaError(400, 'handover_reason_required', 'اكتب سبب تسليم الإدارة (5 أحرف على الأقل) لسجل التدقيق.');

  const target = await db.prepare(
    'SELECT teacher_id, role, active FROM nafs_school_members WHERE school_id=? AND teacher_id=? AND active=1'
  ).bind(actor.schoolId, targetTeacherId).first();
  if (!target) {
    throw new WisaaError(404, 'target_member_not_found', 'المعلم المستلم ليس عضوًا نشطًا في هذه المدرسة.');
  }
  if (target.role !== 'teacher') {
    throw new WisaaError(409, 'target_not_teacher', 'المستلم يحمل صلاحية مدير بالفعل أو دوره غير مؤهل للتسليم.');
  }

  const eventId = newId('sev');
  const payload = { outgoingDirectorId: actor.teacherId, incomingDirectorId: targetTeacherId, reason };

  const batchRes = await db.batch([
    db.prepare(
      `UPDATE nafs_school_members SET role='teacher'
       WHERE school_id=? AND teacher_id=? AND active=1 AND role='principal'
         AND EXISTS (SELECT 1 FROM nafs_school_members t WHERE t.school_id=? AND t.teacher_id=? AND t.active=1 AND t.role='teacher')`
    ).bind(actor.schoolId, actor.teacherId, actor.schoolId, targetTeacherId),
    db.prepare(
      `UPDATE nafs_school_members SET role='principal'
       WHERE school_id=? AND teacher_id=? AND active=1 AND role='teacher'
         AND NOT EXISTS (SELECT 1 FROM nafs_school_members p WHERE p.school_id=? AND p.active=1 AND p.role='principal')`
    ).bind(actor.schoolId, targetTeacherId, actor.schoolId),
  ]);

  if (Number(batchRes[0]?.meta?.changes || 0) !== 1 || Number(batchRes[1]?.meta?.changes || 0) !== 1) {
    throw new WisaaError(409, 'handover_conflict', 'تغيرت حالة عضوية الإدارة أثناء التنفيذ؛ حدّث الصفحة وأعد المحاولة.');
  }

  await db.prepare(
    `INSERT INTO wisaa_school_events (id, scope_id, school_id, actor_id, event_type, term_label, payload_json, created_at)
     VALUES (?,?,?,?,'director_handover',NULL,?,?)`
  ).bind(eventId, actor.scopeId, actor.schoolId, actor.teacherId, JSON.stringify(payload), now).run();

  return {
    eventId,
    schoolId: actor.schoolId,
    outgoingDirectorId: actor.teacherId,
    incomingDirectorId: targetTeacherId,
    noteAr: 'نُقلت صلاحية مدير المدرسة بنجاح مع حفظ جميع تقارير واختبارات وخطط المدرسة دون فقدان.',
  };
}

/**
 * Immediate Member Revocation: atomically deactivates a school teacher (`active=0, auto_share=0`),
 * removes their live school assignment shares (matching Nafes school-readiness semantics), and
 * logs the school audit record ONLY when the revocation actually transitioned an active member.
 */
export async function revokeSchoolMember(db, actor, targetTeacherId, body, now = Date.now()) {
  requireSchoolDirector(actor);
  const tid = clip(targetTeacherId, 80);
  if (!tid) throw new WisaaError(400, 'target_teacher_required', 'معرّف العضو مطلوب.');
  if (tid === actor.teacherId) {
    throw new WisaaError(409, 'handover_required_before_revoke', 'سلّم إدارة المدرسة لعضو نشط آخر أولًا قبل إلغاء عضويتك.');
  }
  const reason = clip(body?.reason, 300) || 'إلغاء عضوية مدرسية بقرار المدير';
  const eventId = newId('sev');
  const allowPrincipal = actor.admin ? 1 : 0;

  const upd = await db.prepare(
    "UPDATE nafs_school_members SET active=0, auto_share=0 WHERE school_id=? AND teacher_id=? AND active=1 AND (role='teacher' OR ?=1)"
  ).bind(actor.schoolId, tid, allowPrincipal).run();

  if (Number(upd.meta?.changes || 0) !== 1) {
    throw new WisaaError(404, 'member_not_found', 'العضو غير موجود أو لا يمكن إلغاء عضويته من هذا الدور أو أُلغيت مسبقًا.');
  }

  await db.batch([
    db.prepare('DELETE FROM nafs_school_assignments WHERE school_id=? AND shared_by=?').bind(actor.schoolId, tid),
    db.prepare(
      `INSERT INTO wisaa_school_events (id, scope_id, school_id, actor_id, event_type, term_label, payload_json, created_at)
       VALUES (?,?,?,?,'member_revoked',NULL,?,?)`
    ).bind(eventId, actor.scopeId, actor.schoolId, actor.teacherId, JSON.stringify({ revokedTeacherId: tid, reason }), now),
  ]);

  return {
    eventId,
    schoolId: actor.schoolId,
    revokedTeacherId: tid,
    noteAr: 'أُلغيت عضوية المعلم فورًا وأُوقفت مشاركاته المدرسية، وستُرفض أي طلبات لاحقة منه داخل مساحة المدرسة مع بقاء السجل التاريخي محفوظًا.',
  };
}
