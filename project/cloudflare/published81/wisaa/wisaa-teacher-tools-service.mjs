// Wisa'a (وِساع) Teacher Tools Records & Performance Portfolio Service.
// Pure ESM (no node: imports; runs in Cloudflare Workers and Node 22+).
// Backed by D1 table `wisaa_teacher_records` (wisaa-schema-v2.sql).
// Governance invariants:
//   - Strictly separates `behavior_incident` (observed classroom facts) from `behavior_referral`
//     (formal referral requiring explicit linked `incidentId` or `actor.role === 'director'`,
//     never permitting medical/psychological diagnosis language).
//   - `performance_evidence` requires occurredOn, description, impactNote, and optional HTTPS-only
//     qrUrl; explicitly disclaims that portfolio completeness is NOT an official evaluation.
//   - `attendance` records explicit teacher-entered states (present|absent|late|excused) only —
//     NEVER inferred from digital click activity.
import {WisaaError, newId} from './wisaa-http.mjs';
import {buildArabicDocx} from './docx-export.mjs';
import {WISAA_MONO_PRINT_SVG} from './doc-math-qr.mjs';

export const TEACHER_RECORD_TYPES = [
  'lesson_prep',
  'followup',
  'attendance',
  'behavior_incident',
  'behavior_referral',
  'performance_evidence',
];

export const ATTENDANCE_STATES = ['present', 'absent', 'late', 'excused'];

export const ATTENDANCE_STATE_LABELS_AR = {
  present: 'حاضر',
  absent: 'غائب',
  late: 'متأخر',
  excused: 'غائب بعذر',
};

export const PERFORMANCE_EVALUATION_DISCLAIMER_AR =
  'تنبيه حوكمة: اكتمال ملف الشواهد وتوثيقها في منصة وِساع أداة تنظيمية للمعلم فقط، ولا يُعد تقييمًا وظيفيًا رسميًا ولا يغني عن التقييم المعتمد من الجهة المختصة.';

const MAX_PAYLOAD_BYTES = 100_000;

// Medical / psychological diagnostic terminology strictly disallowed in behavioral records/referrals.
// Matched against Arabic-normalized text (diacritics/tatweel stripped, alef/taa/yaa unified) so variants like إكتئاب/توحّد/فَصام are caught.
const CLINICAL_DIAGNOSIS_AR_RE =
  /(?:فرط\s*الحركه\s*وتشتت\s*الانتباه|اضطراب\s*فرط\s*الحركه|تشتت\s*الانتباه\s*وفرط|طيف\s*التوحد|توحد|اكتئاب|فصام|انفصام\s*الشخصيه|الوسواس\s*القهري|وسواس\s*قهري|اضطراب\s*نفسي|اضطراب\s*عقلي|اضطراب\s*الشخصيه|اضطراب\s*القلق|اضطراب\s*سلوكي\s*مرضي|اضطراب\s*ما\s*بعد\s*الصدمه|مرض\s*نفسي|مريض\s*نفسي|تشخيص\s*طبي|تشخيص\s*نفسي|ثنائي\s*القطب|ذهان|تخلف\s*عقلي|عسر\s*القراءه\s*الطبي)/i;

const CLINICAL_DIAGNOSIS_EN_RE =
  /\b(?:adhd|add|autism|autistic|asd|depression|depressed|bipolar|schizophrenia|ocd|ptsd|anxiety\s+disorder|personality\s+disorder|conduct\s+disorder|oppositional\s+defiant|dyslexia|psychosis|psychotic|mentally\s+ill|mental\s+disorder|psychiatric|clinical\s+diagnosis|diagnosed\s+with)\b/i;

function normalizeArabicForGuard(text) {
  return String(text ?? '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

function clip(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

function normTimestamp(now) {
  const n = Number(now);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : Date.now();
}

function parseJsonSafe(raw, fallback = {}) {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function requireActor(actor) {
  if (!actor || typeof actor.scopeId !== 'string' || !actor.scopeId || typeof actor.teacherId !== 'string' || !actor.teacherId) {
    throw new WisaaError(401, 'login_required', 'يلزم تسجيل الدخول بحساب معلم صالح.');
  }
}

function validateIsoDate(value, {required = false} = {}) {
  const raw = String(value ?? '').trim();
  if (!raw) {
    if (required) throw new WisaaError(400, 'occurred_on_required', 'التاريخ مطلوب بصيغة YYYY-MM-DD.');
    return null;
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) throw new WisaaError(400, 'invalid_date', 'صيغة التاريخ غير صالحة؛ استخدم الصيغة YYYY-MM-DD.');
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== mo || dt.getUTCDate() !== d) {
    throw new WisaaError(400, 'invalid_date', 'التاريخ المدخل غير صحيح تقويميًا.');
  }
  return raw;
}

function validateOptionalHttpsUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new WisaaError(400, 'invalid_qr_url', 'رابط الشاهد (QR) غير صالح؛ يُقبل رابط HTTPS صالح فقط.');
  }
  if (parsed.protocol !== 'https:') {
    throw new WisaaError(400, 'invalid_qr_url', 'يُقبل رابط HTTPS فقط؛ تُرفض الروابط غير الآمنة مثل javascript: أو http:.');
  }
  return parsed.toString().slice(0, 500);
}

function assertNoClinicalDiagnosisLanguage(texts) {
  for (const raw of texts) {
    const text = String(raw ?? '');
    if (!text) continue;
    const normAr = normalizeArabicForGuard(text);
    if (CLINICAL_DIAGNOSIS_AR_RE.test(normAr) || CLINICAL_DIAGNOSIS_EN_RE.test(text)) {
      throw new WisaaError(
        422,
        'clinical_diagnosis_forbidden',
        'يُمنع استخدام لغة التشخيص الطبي أو النفسي في السجلات السلوكية؛ اكتفِ بوصف الوقائع الملحوظة والإجراء التربوي فقط.',
      );
    }
  }
}

function collectStrings(value, out = [], depth = 0) {
  if (depth > 8 || value === null || value === undefined) return out;
  if (typeof value === 'string') {
    out.push(value);
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out, depth + 1);
    return out;
  }
  if (typeof value === 'object') {
    for (const v of Object.values(value)) collectStrings(v, out, depth + 1);
  }
  return out;
}

function rowToTeacherRecord(row) {
  if (!row) return null;
  const payload = parseJsonSafe(row.payload_json, {});
  const base = {
    id: row.id,
    scopeId: row.scope_id,
    ownerId: row.owner_id,
    recordType: row.record_type,
    title: row.title,
    className: row.class_name ?? null,
    studentRef: row.student_ref ?? null,
    occurredOn: row.occurred_on ?? null,
    status: row.status,
    qrUrl: row.qr_url ?? null,
    payload,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.record_type === 'performance_evidence') {
    return {
      ...base,
      isOfficialEvaluation: false,
      evaluationDisclaimerAr: PERFORMANCE_EVALUATION_DISCLAIMER_AR,
    };
  }
  return base;
}

/**
 * Creates a teacher record in `wisaa_teacher_records` scoped to `actor.scopeId`.
 * Supports: lesson_prep, followup, attendance, behavior_incident, behavior_referral, performance_evidence.
 */
export async function createTeacherRecord(db, actor, body = {}, now = Date.now()) {
  requireActor(actor);
  const ts = normTimestamp(now);
  const recordType = String(body?.recordType ?? body?.record_type ?? '').trim();
  if (!TEACHER_RECORD_TYPES.includes(recordType)) {
    throw new WisaaError(400, 'invalid_record_type', 'نوع السجل غير مدعوم.');
  }

  const rawPayload = body?.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
    ? body.payload
    : {};

  let title = clip(body?.title, 200);
  let className = body?.className ?? body?.class_name ? clip(body?.className ?? body?.class_name, 120) : null;
  let studentRef = body?.studentRef ?? body?.student_ref ? clip(body?.studentRef ?? body?.student_ref, 120) : null;
  let occurredOn = null;
  let status = clip(body?.status, 40) || 'active';
  let qrUrl = validateOptionalHttpsUrl(body?.qrUrl ?? body?.qr_url ?? rawPayload?.qrUrl ?? rawPayload?.qr_url);
  let payload = {};

  if (recordType === 'behavior_incident') {
    occurredOn = validateIsoDate(body?.occurredOn ?? body?.occurred_on, {required: true});
    const facts = clip(body?.facts ?? body?.observation ?? body?.description ?? rawPayload?.facts ?? rawPayload?.observation ?? rawPayload?.description, 4000);
    if (facts.length < 5) {
      throw new WisaaError(400, 'facts_required', 'وصف الوقائع الصفية الملحوظة مطلوب (5 أحرف على الأقل).');
    }
    const immediateAction = clip(body?.immediateAction ?? rawPayload?.immediateAction, 1000);
    const location = clip(body?.location ?? rawPayload?.location, 120);
    const notes = clip(body?.notes ?? rawPayload?.notes, 2000);
    if (!title) title = 'واقعة سلوكية ملحوظة';
    assertNoClinicalDiagnosisLanguage([title, facts, immediateAction, location, notes, ...collectStrings(rawPayload)]);
    payload = {
      category: 'observed_incident',
      isReferral: false,
      facts,
      immediateAction: immediateAction || null,
      location: location || null,
      notes: notes || null,
      governanceNoteAr: 'رصد واقعة صفية ملحوظة فقط؛ لا يُعد إحالة رسمية ولا يتضمن تشخيصًا طبيًا أو نفسيًا.',
    };
  } else if (recordType === 'behavior_referral') {
    const incidentId = clip(body?.incidentId ?? body?.incident_id ?? rawPayload?.incidentId ?? rawPayload?.incident_id, 80);
    let linkedIncident = null;
    if (incidentId) {
      linkedIncident = await db.prepare(
        `SELECT id, owner_id, occurred_on, class_name, student_ref FROM wisaa_teacher_records
         WHERE id=? AND scope_id=? AND record_type='behavior_incident'`
      ).bind(incidentId, actor.scopeId).first();
      if (!linkedIncident || (actor.role !== 'director' && linkedIncident.owner_id !== actor.teacherId)) {
        throw new WisaaError(
          404,
          'incident_not_found',
          'الواقعة السلوكية المرجعية غير موجودة في نطاقك أو ليست ضمن سجلاتك.',
        );
      }
    } else if (actor.role !== 'director') {
      throw new WisaaError(
        403,
        'referral_requires_incident_or_director',
        'إنشاء إحالة سلوكية يتطلب ربطها برقم واقعة ملحوظة مسجّلة (incidentId) أو صلاحية مدير المدرسة.',
      );
    }

    occurredOn = validateIsoDate(
      body?.occurredOn ?? body?.occurred_on ?? linkedIncident?.occurred_on ?? new Date(ts).toISOString().slice(0, 10),
      {required: true},
    );
    if (!className && linkedIncident?.class_name) className = linkedIncident.class_name;
    if (!studentRef && linkedIncident?.student_ref) studentRef = linkedIncident.student_ref;

    const referredTo = clip(body?.referredTo ?? rawPayload?.referredTo, 120) || 'الموجه الطلابي';
    const reason = clip(body?.reason ?? body?.actionRequested ?? body?.description ?? body?.facts ?? rawPayload?.reason ?? rawPayload?.description ?? rawPayload?.facts, 4000);
    if (reason.length < 5) {
      throw new WisaaError(400, 'referral_reason_required', 'سبب الإحالة والإجراء المطلوب مطلوبان (5 أحرف على الأقل).');
    }
    const actionRequested = clip(body?.actionRequested ?? rawPayload?.actionRequested, 1000);
    const notes = clip(body?.notes ?? rawPayload?.notes, 2000);
    if (!title) title = `إحالة سلوكية إلى ${referredTo}`;
    assertNoClinicalDiagnosisLanguage([title, referredTo, reason, actionRequested, notes, ...collectStrings(rawPayload)]);
    status = clip(body?.status, 40) || 'referred';
    payload = {
      category: 'formal_referral',
      isReferral: true,
      incidentId: linkedIncident ? linkedIncident.id : null,
      referredTo,
      reason,
      actionRequested: actionRequested || null,
      notes: notes || null,
      governanceNoteAr: 'إجراء إحالة تربوية/إدارية مفصول عن رصد الواقعة ولا يتضمن أي تشخيص طبي أو نفسي.',
    };
  } else if (recordType === 'performance_evidence') {
    occurredOn = validateIsoDate(body?.occurredOn ?? body?.occurred_on, {required: true});
    const description = clip(body?.description ?? rawPayload?.description, 4000);
    if (description.length < 5) {
      throw new WisaaError(400, 'description_required', 'وصف شاهد الأداء مطلوب (5 أحرف على الأقل).');
    }
    const impactNote = clip(
      body?.impactNote ?? body?.impact_note ?? body?.impact ?? rawPayload?.impactNote ?? rawPayload?.impact_note ?? rawPayload?.impact,
      2000,
    );
    if (impactNote.length < 3) {
      throw new WisaaError(400, 'impact_note_required', 'ملاحظة الأثر مطلوبة لتوثيق شاهد الأداء الوظيفي.');
    }
    const element = clip(body?.element ?? body?.criterion ?? body?.domain ?? rawPayload?.element, 200);
    if (!title) title = element || '';
    if (title.length < 2) {
      throw new WisaaError(400, 'title_required', 'عنوان شاهد الأداء مطلوب (حرفان على الأقل).');
    }
    const semester = clip(body?.semester ?? rawPayload?.semester, 80);
    const notes = clip(body?.notes ?? rawPayload?.notes, 2000);
    payload = {
      element: element || null,
      description,
      impactNote,
      qrUrl,
      semester: semester || null,
      notes: notes || null,
      isOfficialEvaluation: false,
      evaluationDisclaimerAr: PERFORMANCE_EVALUATION_DISCLAIMER_AR,
    };
  } else if (recordType === 'attendance') {
    occurredOn = validateIsoDate(body?.occurredOn ?? body?.occurred_on, {required: true});
    if (!className) {
      throw new WisaaError(400, 'class_name_required', 'اسم الفصل مطلوب لتسجيل الحضور.');
    }
    // Reject any attempt to infer attendance from digital click / online activity.
    const sourceTag = String(body?.source ?? rawPayload?.source ?? '').toLowerCase();
    if (
      body?.inferredFromClicks === true
      || body?.inferredFromClick === true
      || body?.inferred === true
      || rawPayload?.inferredFromClicks === true
      || rawPayload?.inferredFromClick === true
      || rawPayload?.inferred === true
      || /click|auto_detect|inferred/.test(sourceTag)
    ) {
      throw new WisaaError(
        422,
        'inferred_attendance_forbidden',
        'يُسجّل الحضور بحالات صريحة فقط (حاضر، غائب، متأخر، بعذر) ولا يُستنتج أبدًا من نشاط النقر الرقمي.',
      );
    }

    const rawEntries = Array.isArray(body?.entries)
      ? body.entries
      : (Array.isArray(rawPayload?.entries) ? rawPayload.entries : null);
    let entries = [];
    if (rawEntries && rawEntries.length > 0) {
      entries = rawEntries.slice(0, 200).map((entry, idx) => {
        const st = String(entry?.state ?? entry?.status ?? '').trim();
        if (!ATTENDANCE_STATES.includes(st)) {
          throw new WisaaError(
            400,
            'invalid_attendance_state',
            `حالة الحضور غير صالحة في السجل رقم ${idx + 1}؛ القيم المسموحة فقط: present, absent, late, excused.`,
          );
        }
        const ref = clip(entry?.studentRef ?? entry?.studentId ?? entry?.studentName ?? entry?.name, 120);
        if (!ref) {
          throw new WisaaError(400, 'student_ref_required', `معرّف أو اسم الطالب مطلوب في سجل الحضور رقم ${idx + 1}.`);
        }
        return {
          studentRef: ref,
          state: st,
          stateAr: ATTENDANCE_STATE_LABELS_AR[st],
          note: clip(entry?.note, 300) || null,
        };
      });
    } else {
      const singleState = String(body?.state ?? body?.attendanceState ?? rawPayload?.state ?? '').trim();
      if (!ATTENDANCE_STATES.includes(singleState)) {
        throw new WisaaError(
          400,
          'invalid_attendance_state',
          'حدد حالة حضور صريحة ضمن: present (حاضر)، absent (غائب)، late (متأخر)، أو excused (غائب بعذر).',
        );
      }
      entries = [{
        studentRef: studentRef || 'class_entry',
        state: singleState,
        stateAr: ATTENDANCE_STATE_LABELS_AR[singleState],
        note: clip(body?.note ?? rawPayload?.note, 300) || null,
      }];
    }

    const summary = {present: 0, absent: 0, late: 0, excused: 0, total: entries.length};
    for (const e of entries) summary[e.state]++;
    if (!title) title = `سجل الحضور — ${className} (${occurredOn})`;
    payload = {
      recordingMode: 'explicit_teacher_entry',
      inferredFromClicks: false,
      entries,
      summary,
      period: clip(body?.period ?? rawPayload?.period, 40) || null,
      governanceNoteAr: 'رصد حضور صريح مسجّل من المعلم ولا يُستنتج من نشاط النقر الرقمي.',
    };
  } else if (recordType === 'lesson_prep') {
    occurredOn = validateIsoDate(body?.occurredOn ?? body?.occurred_on, {required: false});
    if (title.length < 2) {
      throw new WisaaError(400, 'title_required', 'عنوان تحضير الدرس مطلوب (حرفان على الأقل).');
    }
    const objectives = Array.isArray(body?.objectives ?? rawPayload?.objectives)
      ? (body?.objectives ?? rawPayload?.objectives).map(o => clip(o, 400)).filter(Boolean).slice(0, 20)
      : [];
    payload = {
      subject: clip(body?.subject ?? rawPayload?.subject, 100) || null,
      grade: clip(body?.grade ?? rawPayload?.grade, 100) || null,
      objectives,
      strategies: clip(body?.strategies ?? rawPayload?.strategies, 2000) || null,
      activities: clip(body?.activities ?? rawPayload?.activities, 4000) || null,
      assessment: clip(body?.assessment ?? rawPayload?.assessment, 2000) || null,
      homework: clip(body?.homework ?? rawPayload?.homework, 1000) || null,
      notes: clip(body?.notes ?? rawPayload?.notes, 2000) || null,
    };
  } else {
    // followup
    occurredOn = validateIsoDate(body?.occurredOn ?? body?.occurred_on, {required: false});
    if (!title) title = 'ملاحظة متابعة صفية';
    payload = {
      category: clip(body?.category ?? rawPayload?.category, 80) || 'academic',
      notes: clip(body?.notes ?? body?.description ?? rawPayload?.notes, 4000) || null,
      actionTaken: clip(body?.actionTaken ?? rawPayload?.actionTaken, 2000) || null,
      nextStep: clip(body?.nextStep ?? rawPayload?.nextStep, 1000) || null,
    };
  }

  const payloadJson = JSON.stringify(payload);
  if (payloadJson.length > MAX_PAYLOAD_BYTES) {
    throw new WisaaError(413, 'payload_too_large', 'حجم بيانات السجل يتجاوز الحد المسموح (100 كيلوبايت).');
  }

  const id = newId('trc');
  await db.prepare(
    `INSERT INTO wisaa_teacher_records
      (id, scope_id, owner_id, record_type, title, class_name, student_ref, occurred_on, status, qr_url, payload_json, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).bind(
    id, actor.scopeId, actor.teacherId, recordType, title,
    className, studentRef, occurredOn, status, qrUrl, payloadJson, ts, ts,
  ).run();

  const saved = await db.prepare('SELECT * FROM wisaa_teacher_records WHERE id=?').bind(id).first();
  return rowToTeacherRecord(saved);
}

/**
 * Lists teacher records scoped strictly to `actor.scopeId`, with optional filters
 * for `recordType`, `className`, `fromDate`, and `toDate`.
 */
export async function listTeacherRecords(db, actor, {recordType, className, fromDate, toDate} = {}) {
  requireActor(actor);
  const where = ['scope_id=?'];
  const values = [actor.scopeId];
  // Horizontal teacher privacy inside school workspaces: only directors view colleagues' records.
  if (actor.role !== 'director') {
    where.push('owner_id=?');
    values.push(actor.teacherId);
  }

  if (recordType && TEACHER_RECORD_TYPES.includes(recordType)) {
    where.push('record_type=?');
    values.push(recordType);
  }
  const cls = clip(className, 120);
  if (cls) {
    where.push('class_name=?');
    values.push(cls);
  }
  const from = validateIsoDate(fromDate, {required: false});
  if (from) {
    where.push('occurred_on>=?');
    values.push(from);
  }
  const to = validateIsoDate(toDate, {required: false});
  if (to) {
    where.push('occurred_on<=?');
    values.push(to);
  }

  const sql = `SELECT * FROM wisaa_teacher_records WHERE ${where.join(' AND ')} ORDER BY COALESCE(occurred_on, '') DESC, updated_at DESC LIMIT 200`;
  const {results} = await db.prepare(sql).bind(...values).all();
  return (results || []).map(rowToTeacherRecord);
}

/**
 * Exports either a single `performance_evidence` item (when `recordId` is provided)
 * or the full teacher performance portfolio (cover + index table + evidence entries with QR links text
 * + explicit disclaimer that completeness != official professional evaluation) as Arabic RTL .docx bytes.
 */
export async function exportPerformancePortfolioDocx(db, actor, {recordId, schoolName} = {}) {
  requireActor(actor);
  const teacherName = clip(actor.name, 120) || 'المعلم';
  let resolvedSchoolName = clip(schoolName, 160);
  if (!resolvedSchoolName && actor.schoolId) {
    try {
      const sRow = await db.prepare('SELECT name FROM nafs_schools WHERE id=?').bind(actor.schoolId).first();
      if (sRow?.name) resolvedSchoolName = clip(sRow.name, 160);
    } catch {
      // Optional lookup when nafs_schools table is not present in minimal test schemas.
    }
  }
  const schoolLabel = resolvedSchoolName || (actor.schoolId ? 'مساحة المدرسة' : 'المساحة الشخصية');
  const todayIso = new Date().toISOString().slice(0, 10);

  if (recordId) {
    const row = await db.prepare(
      `SELECT * FROM wisaa_teacher_records
       WHERE id=? AND scope_id=? AND record_type='performance_evidence'`
    ).bind(String(recordId), actor.scopeId).first();

    if (!row || (actor.role !== 'director' && row.owner_id !== actor.teacherId)) {
      throw new WisaaError(404, 'evidence_record_not_found', 'شاهد الأداء الوظيفي غير موجود أو خارج نطاقك.');
    }
    const rec = rowToTeacherRecord(row);
    const p = rec.payload || {};
    return buildArabicDocx({
      title: `شاهد أداء وظيفي — ${rec.title}`,
      subtitle: `${teacherName} — ${schoolLabel} — التاريخ: ${rec.occurredOn || todayIso}`,
      documentIdentity: `ملف شواهد الأداء — ${schoolLabel}`,
      templateOrigin: 'مصمم للمنصة',
      contentStatus: 'شاهد موثق من المعلم',
      approvalStatus: 'ملف تنظيمي (ليس تقييمًا وظيفيًا رسميًا)',
      docVersion: 'v1.0',
      issuedAt: rec.occurredOn || todayIso,
      brandLogoSvg: WISAA_MONO_PRINT_SVG,
      footerNote: 'اكتمال ملف الشواهد لا يُعد تقييمًا وظيفيًا رسميًا — منصة وِساع',
      sections: [
        {
          heading: 'وصف الشاهد',
          body: [
            p.element ? `العنصر / المعيار: ${p.element}` : '',
            rec.className ? `الفصل: ${rec.className}` : '',
            `تاريخ التنفيذ: ${rec.occurredOn || '—'}`,
            `الوصف: ${p.description || '—'}`,
          ].filter(Boolean).join('\n'),
        },
        {
          heading: 'الأثر الملحوظ',
          body: p.impactNote || '—',
        },
        {
          heading: 'رمز الاستجابة السريعة (QR) والتحقق الرقمي',
          body: rec.qrUrl ? '' : 'لا يوجد رابط QR مرفق لهذا الشاهد.',
          qrUrl: rec.qrUrl || '',
          qrSizeMm: 26,
          qrLabel: 'امسح رمز QR التالي للوصول المباشر إلى رابط الشاهد الرقمي:',
          sourceRef: rec.qrUrl || `معرّف السجل: ${rec.id}`,
        },
        {
          heading: 'تنبيه حوكمة وإخلاء مسؤولية',
          body: PERFORMANCE_EVALUATION_DISCLAIMER_AR,
        },
      ],
      tables: [
        {
          caption: 'بطاقة ملخص الشاهد',
          headers: ['العنوان', 'العنصر / المعيار', 'التاريخ', 'الأثر', 'رابط QR'],
          colWidths: [1.8, 1.4, 1.1, 2.3, 2.4],
          rows: [[rec.title, p.element || '—', rec.occurredOn || '—', p.impactNote || '—', rec.qrUrl || '—']],
        },
      ],
    });
  }

  // Full teacher performance portfolio: cover page + index table + evidence entries with QR links + disclaimer.
  const querySql = actor.role === 'director'
    ? `SELECT * FROM wisaa_teacher_records WHERE scope_id=? AND record_type='performance_evidence' ORDER BY COALESCE(occurred_on, '') DESC, created_at ASC LIMIT 450`
    : `SELECT * FROM wisaa_teacher_records WHERE scope_id=? AND owner_id=? AND record_type='performance_evidence' ORDER BY COALESCE(occurred_on, '') DESC, created_at ASC LIMIT 450`;
  const bindVals = actor.role === 'director' ? [actor.scopeId] : [actor.scopeId, actor.teacherId];
  const {results} = await db.prepare(querySql).bind(...bindVals).all();
  const records = (results || []).map(rowToTeacherRecord);

  const indexRows = records.length
    ? records.map((rec, i) => [
      String(i + 1),
      rec.title,
      rec.payload?.element || '—',
      rec.occurredOn || '—',
      clip(rec.payload?.impactNote, 140) || '—',
      rec.qrUrl || '—',
    ])
    : [['—', 'لا توجد شواهد أداء وظيفي مسجلة بعد', '—', '—', '—', '—']];

  const coverPage = {
    blocks: [
      {type: 'svg', svg: WISAA_MONO_PRINT_SVG, widthMm: 42, heightMm: 12.7, align: 'center', alt: 'شعار وِساع'},
      {type: 'spacer', size: 60},
      {type: 'p', text: 'ملف شواهد الأداء الوظيفي للمعلم', bold: true, size: 40, color: '0A1628', align: 'center', spacingAfter: 120},
      {type: 'p', text: `${schoolLabel} — ${teacherName}`, size: 26, color: '1D4ED8', align: 'center', spacingAfter: 200},
      {
        type: 'table',
        headers: ['المعلم', 'المدرسة / النطاق', 'عدد الشواهد', 'تاريخ الإصدار'],
        colWidths: [2.2, 2.4, 1.1, 1.3],
        rows: [[teacherName, schoolLabel, String(records.length), todayIso]],
      },
      {type: 'spacer', size: 140},
      {
        type: 'table',
        headers: ['هوية المستند', 'أصل القالب', 'حالة المحتوى', 'حالة الاعتماد', 'الإصدار والتاريخ'],
        colWidths: [2.1, 1.4, 1.4, 2.2, 1.5],
        rows: [[`ملف شواهد — ${schoolLabel}`, 'مصمم للمنصة', records.length ? 'موثق من المعلم' : 'ملف فارغ', 'ملف تنظيمي (غير معتمد كتقييم رسمي)', `v1.0 — ${todayIso}`]],
      },
      {type: 'spacer', size: 180},
      {type: 'p', text: 'تنبيه حوكمة مهم', bold: true, size: 26, color: '991B1B', spacingAfter: 60},
      {type: 'p', text: PERFORMANCE_EVALUATION_DISCLAIMER_AR, size: 22, color: '334155', spacingAfter: 120},
    ],
  };

  const indexPage = {
    blocks: [
      {type: 'p', text: 'فهرس شواهد الأداء الوظيفي', bold: true, size: 32, color: '1D4ED8', keepNext: true, spacingAfter: 120},
      {
        type: 'table',
        headers: ['م', 'عنوان الشاهد', 'العنصر / المعيار', 'التاريخ', 'الأثر الملحوظ', 'رابط QR'],
        colWidths: [0.45, 1.85, 1.35, 1.05, 2.15, 2.15],
        rows: indexRows,
        fontSize: 18,
        headerFontSize: 20,
      },
      {type: 'spacer', size: 100},
      {type: 'p', text: PERFORMANCE_EVALUATION_DISCLAIMER_AR, size: 18, color: '334155', spacingAfter: 80},
    ],
  };

  const STATUS_AR = { active: 'نشط', completed: 'مكتمل', archived: 'مؤرشف', draft: 'مسودة' };
  const entryPages = records.map((rec, i) => {
    const p = rec.payload || {};
    const statusAr = STATUS_AR[String(rec.status || 'active').toLowerCase()] || rec.status || 'نشط';
    return {
      blocks: [
        {type: 'p', text: `شاهد رقم ${i + 1}: ${rec.title}`, bold: true, size: 30, color: '1D4ED8', keepNext: true, spacingAfter: 100},
        {
          type: 'table',
          headers: ['تاريخ الشاهد', 'العنصر / المعيار', 'الفصل', 'الحالة'],
          colWidths: [1.3, 2.6, 1.4, 1.1],
          rows: [[{text: rec.occurredOn || '—', rtl: false, align: 'center'}, p.element || '—', rec.className || '—', statusAr]],
          fontSize: 20,
        },
        {type: 'spacer', size: 80},
        {type: 'p', text: 'الوصف التفصيلي:', bold: true, size: 24, color: '0A1628', keepNext: true, spacingAfter: 40},
        {type: 'p', text: p.description || '—', size: 22, spacingAfter: 120},
        {type: 'p', text: 'الأثر الملحوظ:', bold: true, size: 24, color: '0A1628', keepNext: true, spacingAfter: 40},
        {type: 'p', text: p.impactNote || '—', size: 22, spacingAfter: 120},
        {type: 'p', text: 'رابط الشاهد / رمز الاستجابة السريعة (QR):', bold: true, size: 24, color: '0A1628', keepNext: true, spacingAfter: 40},
        ...(rec.qrUrl
          ? [
            {type: 'qr', url: rec.qrUrl, sizeMm: 26, align: 'center', caption: rec.qrUrl},
          ]
          : [{type: 'p', text: 'لا يوجد رابط QR مرفق.', size: 20, color: '475569', spacingAfter: 120}]),
        ...(p.notes ? [
          {type: 'p', text: 'ملاحظات إضافية:', bold: true, size: 22, color: '0A1628', keepNext: true, spacingAfter: 40},
          {type: 'p', text: p.notes, size: 20, spacingAfter: 120},
        ] : []),
        {type: 'p', text: PERFORMANCE_EVALUATION_DISCLAIMER_AR, size: 18, color: '334155', spacingAfter: 40},
      ],
    };
  });

  return buildArabicDocx({
    title: 'ملف شواهد الأداء الوظيفي للمعلم',
    subtitle: `${schoolLabel} — ${teacherName}`,
    documentIdentity: `ملف شواهد الأداء — ${schoolLabel}`,
    templateOrigin: 'مصمم للمنصة',
    contentStatus: records.length ? 'موثق من المعلم' : 'ملف فارغ',
    approvalStatus: 'ملف تنظيمي (ليس تقييمًا وظيفيًا رسميًا)',
    docVersion: 'v1.0',
    issuedAt: todayIso,
    footerNote: 'اكتمال ملف الشواهد لا يُعد تقييمًا وظيفيًا رسميًا — منصة وِساع',
    pages: [coverPage, indexPage, ...entryPages],
  });
}
