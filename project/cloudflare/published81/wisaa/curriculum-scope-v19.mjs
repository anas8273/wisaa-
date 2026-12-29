import {sciencePracticeOnly,practiceNotice,gradeFiveBook,ministryPlan} from './curriculum-1448.mjs';
// Explicit exceptions in the internal 1447 catalogue. This is a risk list,
// not a whitelist for other grades, study tracks, or textbook editions.
function scopeKey(q={}) {
  const raw = String(q?.subjectId || q?.subject || '').trim().toLowerCase();
  const subject = /كيمياء/.test(raw) ? 'chemistry' : /أعمال|اعمال|الاقتصاد|الإدارة المالية|القانون/.test(raw) ? 'business' : /فيزياء/.test(raw) ? 'physics' : /[أا]حياء/.test(raw) ? 'biology' : /رقمية/.test(raw) ? 'digital' : raw;
  const grade = String(q?.gradeId ?? '').trim().toLowerCase();
  const term = Number(q?.semester || q?.term);
  if (grade === 's3' && subject === 'biology') return 'biology-s3';
  return [subject,grade,term].join('-');
}
// The practice generator still needs the complete, pinned set of variants.
// Review eligibility is a separate decision and never promotes these packs.
// Keep unverified annual models in practice across search, generation and exports.
const annualPractice = new Set(['biology-s1-2','critical-s1-2','digital-s3-2','reading-s3-1']);
const mixed=new Set(['business-s2-1','business-s2-2','business-s3-1','business-s3-2','chemistry-s3-2','chemistry-s2-2']);
const NOTES = new Map([
  ['biology-s3','لا يرد الأحياء ضمن مسارات السنة الثالثة الخمسة في دليل الخطط، الإصدار الخامس ص٢٧. لمقرر الأحياء ٢ اختر ثاني ثانوي. في مسار الصحة والحياة راجع «أنظمة جسم الإنسان» أو «الرعاية الصحية» وفق خطة مدرستك.'],
]);
// Further mixed scopes contain valid lessons and lessons that may belong
// to the other semester. Do not label the whole course as unavailable.
const LESSON_REVIEW = new Map([
  ['digital-s3-1','مراجعة كامل مقرر التقنية الرقمية ٣ للمسار العام. طابق الفصل والدروس مع توزيع المدرسة.'],
  ['digital-s3-2','مراجعة كامل مقرر التقنية الرقمية ٣ للمسار العام. استخدم هذه المجموعة فقط إن وافقت خطة مدرستك للفصل الثاني.'],
  ['physics-s2-2','طابق ترتيب دروس الجاذبية والحركة والطاقة في فيزياء ٢ مع توزيع مدرستك.'],
  ['physics-s3-1','طابق عناوين دروس فيزياء ٣-١ ومواضعها مع طبعتك.'],
  ['biology-s2-2','طابق أجهزة الجسم والمناعة مع فهرس أحياء ٢-٢ قبل الاعتماد.'],
  ['biology-s2-1','راجع أسئلة أجهزة جسم الإنسان، فقد ترد في أحياء ٢-٢.'],
  ['science-m2-1','طابق دروس الطاقة الحرارية والموجات مع فهرس كتابك.'],
  ['science-m2-2','راجع موضع دروس الدوران والمناعة والهضم والتنفس في كتابك.'],
  ['science-m3-1','راجع موضع دروس الروابط والتفاعلات الكيميائية في كتابك.'],
  ['science-m3-2','طابق أسئلة الانقسام والوراثة مع فهرس كتابك.'],
]);
// Previously saved questions and their supplements keep the historical restriction.
// A changed course outline alone cannot make an old draft suitable for assessment.
function retired(q) {
  const id=String(q?.catalogItemId || q?.id || '').replace(/^bank_q_\d+_/, '');
  if (/^(?:ws-|ws-extra18-|tf18-|ws-pair19-)s3-digital-/.test(id)) return !id.endsWith('-r29');
  if (/^(?:ws-|ws-extra18-|tf18-|ws-pair19-)s3-biology-/.test(id)) return true;
  return /^(?:ws-|ws-extra18-)(?:s2-(?:biology|physics)-(?:final-)?s2|s3-physics-(?:final-)?s1)-/.test(id)
    && !id.endsWith('-r28');
}
export function isPracticeScope(scope) {
  return curriculumReviewFor(scope).practiceOnly;
}
export function excludeFromPairPool(scope) {
  return retired(scope) || NOTES.has(scopeKey(scope));
}
// Evidence is annual. A course name verifies neither the semester nor the questions.
function scopeAdvice(scope,key){
  const [subject,grade]=key.split('-');
  const page=grade==='s3'?27:grade==='s2'?26:25;
  const common='طابق أسماء الدروس مع فهرس كتاب مدرستك وتوزيعها قبل بناء اختبار فصلي.';
  const suggestions={
    business:grade==='s2'?'حدّد مقرر مسار إدارة الأعمال، مثل مقدمة في الأعمال أو صناعة القرار في الأعمال. لا تخلط بين مقررات المسار.':'حدّد مقرر مسار إدارة الأعمال، مثل مبادئ الإدارة أو إدارة الفعاليات. لا تستعمل الحزمة لمقرر واحد.',
    chemistry:'حدّد مسارك (العام، أو علوم الحاسب والهندسة، أو الصحة والحياة) والدرس من كيمياء '+(grade==='s2'?'٢':'٣')+' وأرفق مرجع الفصل الثاني.',
    biology:grade==='s3'?'راجع اسم المادة مع المدرسة. لمقرر أحياء ٢ اختر ثاني ثانوي.':'أرفق توزيع أحياء ١ أو حدّد الدرس من كتابك.',
    digital:'تحقق من توزيع التقنية الرقمية ٣ في المسار العام. يمكن تدريب الطلاب على مهارة بعينها دون نسبتها للفصل.',
    reading:'اختر اسم المادة المقصودة. الدراسات الأدبية والدراسات البلاغية والنقدية ليستا مقررًا واحدًا.',
    critical:'حدّد دروس التفكير الناقد من توزيع المدرسة ثم أنشئ أسئلتك من المرجع.',
  };
  return {reviewStepsAr:[suggestions[subject]||common,'جهّز مسودة من مرجعك المصرّح، ثم راجع الأسئلة ومفاتيحها.'],
    reviewReference:{level:'annual_plan_only',edition:5,page,semesterVerified:false,...(grade==='s1'?{annualHoursPage:28}:{}),url:ministryPlan+'#page='+page}};
}
export function curriculumReviewFor(scope) {
  if(sciencePracticeOnly(scope)) return {
    status:'topic_only',certified:false,practiceOnly:true,lessonCaution:practiceNotice,warning:practiceNotice,
    reasonId:'science-p5-1448-part1',scopeCheck:'secondary_copy',reviewReference:{...gradeFiveBook},
    reviewStepsAr:['طابق موضع الدرس مع توزيع مدرستك.','لإصدار اختبار استخدم مرجعًا مصرّحًا وراجع كل سؤال ومفتاحه.']
  };
  const key = scopeKey(scope);
  const bank = (scope?.mode==='bank' || scope?.sourceType==='catalog_bank' || !!scope?.catalogItemId || scope?.bankCourseKey);
  const reason = NOTES.get(key) || (bank && annualPractice.has(key) && 'لم تثبت مطابقة نموذج البنك لتوزيع هذا الفصل. راجع خطة المدرسة.') || (bank && mixed.has(key) && 'تضمّ الحزمة دروسًا من مقرر آخر. راجع نطاقها قبل الاستخدام.') || (retired(scope) ? 'تغيّرت خريطة الدروس. أعد إنشاء مسودة من البنك المحدّث.' : '');
  return {
    status:reason ? 'semester_conflict' : 'teacher_review_required',
    certified:false,
    practiceOnly:Boolean(reason),
    lessonCaution:LESSON_REVIEW.get(key) || '',
    warning:reason ? 'تدريب غير رسمي فقط. تعارض محتمل مع المقرر. ' + reason : '',
    ...(reason ? {reasonId:key,scopeCheck:'internal_1447_mapping',...scopeAdvice(scope,key)} : {}),
  };
}
const arNum=n=>String(n).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
export function refineLessonActionOptions(options=[],{spec,bankRes,neighborCount=0,deficit=0}={}) {
  const list=Array.isArray(options)?options.slice():[];
  if(!(spec?.lessonId||spec?.lesson) || deficit<=0 || neighborCount<=0 || bankRes?.semesterUnverified)return list;
  const filtered=list.filter(o=>o?.action!=='review_unverified_candidates');
  filtered.unshift({action:'expand_neighboring_lessons',requiresTeacherApproval:true,semesterVerified:true,candidateCount:neighborCount,
    labelAr:`معاينة ${arNum(neighborCount)} سؤالًا من دروس مجاورة موثّقة في الفصل نفسه (بموافقة المعلم فقط — دون استعارة تلقائية)`});
  return filtered;
}
