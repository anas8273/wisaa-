// Purely synthetic Stage 2 (BANK-01..BANK-05) test fixtures.
// Contains NO private specification text, NO raw provider transcripts, and NO real student/school data.

export const INTENT_TEST_CASES = Object.freeze([
  {
    id: 'INT-01',
    query: 'علوم خامس',
    expected: {
      grade: 'p5', subject: 'science', semester: null, period: null, examType: null,
      totalPoints: null, questionCount: null, variants: null, includeKey: null,
      unknown: ['semester', 'edition'], conflict: null, next: 'resolve_semester',
    },
  },
  {
    id: 'INT-02',
    query: 'اختبار نهائي علوم خامس ابتدائي الفصل الأول 40 درجة مع نموذج الإجابة',
    expected: {
      grade: 'p5', subject: 'science', semester: 1, period: null, examType: 'final',
      totalPoints: 40, questionCount: null, variants: null, includeKey: true,
      unknown: ['edition'], conflict: null, next: 'resolve_edition',
    },
  },
  {
    id: 'INT-03',
    query: 'رياضيات ثالث متوسط اختبار مركزي تدريبي',
    expected: {
      grade: 'm3', subject: 'math', semester: null, period: null, examType: 'central',
      totalPoints: null, questionCount: null, variants: null, includeKey: null,
      unknown: ['semester', 'edition'], conflict: null, next: 'resolve_semester',
    },
  },
  {
    id: 'INT-04',
    query: 'إنجليزي خامس ابتدائي نموذجين مختلفين',
    expected: {
      grade: 'p5', subject: 'english', semester: null, period: null, examType: null,
      totalPoints: null, questionCount: null, variants: 2, includeKey: null,
      unknown: ['semester', 'edition'], conflict: null, next: 'resolve_semester',
    },
  },
  {
    id: 'INT-05',
    query: 'ابغى اختبار انقليزي خامس ف١ من ٢٠ سوال',
    expected: {
      grade: 'p5', subject: 'english', semester: 1, period: null, examType: null,
      totalPoints: null, questionCount: 20, variants: null, includeKey: null,
      unknown: ['edition'], conflict: null, next: 'resolve_edition',
    },
  },
]);

export const INTENT_ADVERSARIAL_CONFLICTS = Object.freeze([
  {id: 'CONF-SEM', query: 'اختبار علوم خامس الفصل الأول الفصل الثاني', conflictField: 'semester'},
  {id: 'CONF-SUBJ-GRADE', query: 'اختبار فيزياء الأول ابتدائي', conflictField: 'subject_grade'},
  {id: 'CONF-KEY', query: 'اختبار رياضيات سادس مع الحل بدون مفتاح', conflictField: 'includeKey'},
  {id: 'CONF-GRADE', query: 'اختبار رياضيات خامس سادس', conflictField: 'grade'},
]);

export const SYNTHETIC_SHARED_SEMESTER_MAP = Object.freeze([
  {
    modelId: 'ws-p1-reading-final-1',
    gradeId: 'p1',
    subject: 'reading',
    sharedSemesters: [1, 2],
    sharedScopeEvidence: 'مهارات هجائية وقرائية تراكمية مشتركة بين الفصلين الأول والثاني في خطة الصف الأول ١٤٤٧هـ',
    edition: '1447',
    lessonAr: 'الظواهر اللغوية التراكمية',
    outcomeAr: 'يميز اللام الشمسية والقمرية والتنوين عبر العام الدراسي',
    reference: {
      titleAr: 'مرجع تجريبي اصطناعي للمهارات المشتركة',
      issuer: 'بيئة اختبار معزولة',
      retrievedAt: '2026-12-22',
    },
    rights: 'authorised',
  },
]);

export const SYNTHETIC_INVALID_MAP_ENTRIES = Object.freeze([
  {label: 'missing_edition', entry: {modelId: 'ws-p1-math-final-1', gradeId: 'p1', subject: 'math', semester: 1, lessonAr: 'العد', outcomeAr: 'يعد', reference: {titleAr: 'مرجع', issuer: 'اختبار', retrievedAt: '2026-12-22'}, rights: 'authorised'}, expectErr: 'edition'},
  {label: 'bad_edition', entry: {modelId: 'ws-p1-math-final-1', gradeId: 'p1', subject: 'math', semester: 1, edition: 'unknown', lessonAr: 'العد', outcomeAr: 'يعد', reference: {titleAr: 'مرجع', issuer: 'اختبار', retrievedAt: '2026-12-22'}, rights: 'authorised'}, expectErr: 'edition'},
  {label: 'inferred_from_period', entry: {modelId: 'ws-p1-math-final-1', gradeId: 'p1', subject: 'math', semester: 1, edition: '1447', inferredFromPeriod: true, lessonAr: 'العد', outcomeAr: 'يعد', reference: {titleAr: 'مرجع', issuer: 'اختبار', retrievedAt: '2026-12-22'}, rights: 'authorised'}, expectErr: 'inferred_semester_forbidden'},
  {label: 'inferred_from_final', entry: {modelId: 'ws-p1-math-final-1', gradeId: 'p1', subject: 'math', semester: 2, edition: '1447', inferredFromFinal: true, lessonAr: 'العد', outcomeAr: 'يعد', reference: {titleAr: 'مرجع', issuer: 'اختبار', retrievedAt: '2026-12-22'}, rights: 'authorised'}, expectErr: 'inferred_semester_forbidden'},
  {label: 'shared_without_evidence', entry: {modelId: 'ws-p1-math-final-1', gradeId: 'p1', subject: 'math', sharedSemesters: [1, 2], edition: '1447', lessonAr: 'العد', outcomeAr: 'يعد', reference: {titleAr: 'مرجع', issuer: 'اختبار', retrievedAt: '2026-12-22'}, rights: 'authorised'}, expectErr: 'shared_scope_evidence_required'},
  {label: 'unauthorised_rights', entry: {modelId: 'ws-p1-math-final-1', gradeId: 'p1', subject: 'math', semester: 1, edition: '1447', lessonAr: 'العد', outcomeAr: 'يعد', reference: {titleAr: 'مرجع', issuer: 'اختبار', retrievedAt: '2026-12-22'}, rights: 'leaked'}, expectErr: 'rights'},
  {label: 'missing_reference', entry: {modelId: 'ws-p1-math-final-1', gradeId: 'p1', subject: 'math', semester: 1, edition: '1447', lessonAr: 'العد', outcomeAr: 'يعد', rights: 'authorised'}, expectErr: 'reference'},
]);

export const SYNTHETIC_IMPORT_ROSTER = Object.freeze([
  {studentId: 'syn-stu-01', name: 'طالب تجريبي أول', email: 'syn.stu1@example.invalid'},
  {studentId: 'syn-stu-02', name: 'طالب تجريبي ثانٍ', email: 'syn.stu2@example.invalid'},
]);

export const SYNTHETIC_FORMS_CSV = [
  'Response ID,Timestamp,Email Address,Name,Total points',
  'resp-001,2026-12-20T09:00:00Z,syn.stu1@example.invalid,طالب تجريبي أول,18 / 20',
  'resp-002,2026-12-20T09:05:00Z,syn.stu2@example.invalid,طالب تجريبي ثانٍ,15 / 20',
].join('\n');
