// Only independent authored forms use these stricter checks. Preserve the
// workflow's item validation, overlap checks, undo and review invalidation.
import {applyNaturalLanguageEdit as editDraft, compareExamVariants as compareBase, validateQuestionItem} from './wisaa-workflow.mjs';
import {collectCatalogBankResult, collectCatalogBankResultAsync, normAr, subjectFromText} from './catalog-lib.mjs';

import {pairedCandidates} from './catalog-pairs-v19.mjs';
import {isPracticeScope} from './curriculum-scope-v19.mjs';

const rows = form => Array.isArray(form) ? form : form?.sections?.length
  ? form.sections.flatMap(section => rows(section)) : form?.questions || form?.items || [];
const value = input => String(input ?? '').trim().toLowerCase();
const bloom = q => {
  const k = value(q.bloomLevel || q.bloom);
  return ['remember','understand','apply','analyze','evaluate','create'].includes(k)
    && !(q.bloomLevel && q.bloom && value(q.bloom) !== k) ? k : '';
};
const dimensions = q => [value(q.lessonId), bloom(q), ['easy','medium','hard'].includes(value(q.difficulty)) ? value(q.difficulty) : '',
  normAr(q.skillId || q.skills?.[0] || q.s), value(q.type), value(q.unitId), value(q.learningOutcomeId)];
const keys = ['lesson','bloom','difficulty','skill','type','unit','outcome'];
const labels = ['الدرس','بلوم','الصعوبة','المهارة','النوع','الوحدة','ناتج التعلّم'];
const scopeFields = ['gradeId','subject','semester','edition'];
const subject = q => value(q?.subjectId || subjectFromText(q?.subject) || q?.subject);
const scopeValue = (q, key) => key === 'subject' ? subject(q) : value(q?.[key]);
function outside(q, ref) {
  return scopeFields.some(k => {
    const a = scopeValue(q, k), b = scopeValue(ref, k);
    return a && b && a !== b;
  });
}
function reviewCourse(q) { return isPracticeScope({...q,subjectId:subject(q)}); }
const courseNote = 'راجع توزيع دروس المقرر على الصف والفصل والمسار مع فهرس الكتاب قبل الاعتماد.';
const caution = 'يلزم تقدير المعلم، ولم يُقَس التكافؤ إحصائيًا.';

// Recheck declared dimensions per slot. Counts alone cannot detect a Bloom
// level swap between different lessons with unchanged global totals.
export function compareExamVariants(a, b, scope = {}) {
  const core = compareBase(a, b);
  if (b?.kind !== 'independent_variant') return core;
  const left = rows(a), right = rows(b), absent = new Set(), differences = new Set();
  const combined = {};
  for (const key of scopeFields) combined[key] = scopeValue(scope, key)
    || [...left, ...right].map(q => scopeValue(q, key)).find(Boolean);
  let outsideScope = false;
  const curriculumReview = reviewCourse(combined) || left.some(reviewCourse) || right.some(reviewCourse);
  const mismatchedSlots = new Map(core.mismatchedSlots.map(s => [s.slot, s]));
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const x = left[i], y = right[i], dx = dimensions(x), dy = dimensions(y);
    const issues = [];
    dx.forEach((v, k) => {
      if (k >= 5 && !v && !dy[k]) return;
      if (!v || !dy[k]) { absent.add(labels[k]); issues.push('missing_' + keys[k]); }
      else if (v !== dy[k]) { differences.add(labels[k]); issues.push(keys[k] + '_mismatch'); }
    });
    if (outside(x, combined) || outside(y, combined)) {
      outsideScope = true;
      differences.add('الصف أو المادة أو الفصل أو الطبعة');
      issues.push('scope_mismatch');
    }
    if (issues.length) {
      const item = mismatchedSlots.get(i + 1) || {slot:i + 1, mismatches:[]};
      mismatchedSlots.set(i + 1, {...item, mismatches:[...new Set([...item.mismatches, ...issues])]});
    }
  }
  const equivalent = core.equivalent && !mismatchedSlots.size && !curriculumReview && core.sectionSums.every(s => s.matched);
  const note = [
    equivalent ? 'تطابقت مواصفات البنود المصرّح بها فقط.' : 'لم يثبت تطابق مواصفات النموذجين.',
    differences.size && 'اختلاف في ' + [...differences].join('، ') + '.',
    absent.size && 'تنقص بيانات ' + [...absent].join('، ') + '.',
    core.overlapCount && 'يوجد تشابه بين الأسئلة.',
    curriculumReview && courseNote, caution,
  ].filter(Boolean).join(' ');
  return {...core, equivalent, outsideScope, curriculumReview, statisticalEquivalenceClaim:false, humanEquivalenceVerified:false,
    mismatchedSlots:[...mismatchedSlots.values()].sort((x, y) => x.slot - y.slot),
    ...(!equivalent && core.equivalent ? {verdict:'unverified_authored_blueprint', variantRelation:'not_equivalent'} : {}),
    equivalenceScopeAr:note};
}

// Prioritize distinct candidates with the same declared blueprint. Never copy
// the original lesson or Bloom onto a replacement to make a mismatch pass.
async function prioritize(draft, opts, env) {
  const src = rows(draft.forms?.[0] || draft);
  if (!src.length) return opts;
  const provided = Array.isArray(opts.candidatePool) ? opts.candidatePool : [];
  const bank = draft.gradeId && draft.subjectId && draft.semester
    ? collectCatalogBankResult({...draft, count:30, types:['mcq']}).questions : [];
  const alternatives=await pairedCandidates(env,draft,bank);
  const pool = [...provided, ...bank, ...alternatives].filter(q => q?.id && q.stem && !outside(q, draft)).slice(0, 250);
  if (!pool.length) return opts;
  const blocked = new Set(compareBase(src, pool).suspectedPairs.map(pair => pair.slotB - 1));
  const signatures = pool.map(q => JSON.stringify(dimensions(q)));
  const selected = [], taken = new Set();
  for (const q of src) {
    const signature = JSON.stringify(dimensions(q));
    const j = pool.findIndex((candidate, index) => !blocked.has(index) && !taken.has(candidate.id)
      && signatures[index] === signature && !outside(candidate, q)
      && validateQuestionItem(candidate, draft, {strict:false}).valid && !compareBase(selected, [candidate]).overlapCount);
    if (j >= 0) { selected.push(pool[j]); taken.add(pool[j].id); }
  }
  return {...opts, candidatePool:[...selected, ...pool.filter(q => !taken.has(q.id))]};
}

export async function applyNaturalLanguageEdit(draft, command, opts = {}, env) {
  const text = normAr(String(command || '').slice(0,600));
  if (!draft || draft.locked === true || draft.status === 'approved' || !/ب مختلف/.test(text) || /ترتيب مختلف|خلط|راجع|دقق|علاج|^(?:رجع|استرجع|تراجع|undo)/.test(text))
    return editDraft(draft, command, opts);
  const source = rows(draft.forms?.[0] || draft);
  if (!Array.isArray(source) || source.length > 200 || source.some(q => !q || typeof q !== 'object'))
    return {ok:false, error:'invalid_authored_form', messageAr:'راجع أسئلة النموذج أ. الحد الأقصى ٢٠٠ سؤال.', draft};
  // This bank-only route cannot attest to a replacement grounded in an
  // attached passage or an authorized source. Keep the source-bound draft.
  if (draft.sourceText || draft.sourceReference || source.some(q => q?.sourceReference || q?.sourceEvidence))
    return {ok:false, error:'source_bound_variant', messageAr:'لم يُنشأ ب من البنك. يلزم تأليف البدائل من المرجع المحدد ومراجعتها.', draft};
  const result = await editDraft(draft, command, await prioritize(draft, opts, env));
  if (!result.ok || !result.comparison) {
    if (!result.ok && (reviewCourse(draft) || source.some(reviewCourse))) result.messageAr += ' ' + courseNote;
    return result;
  }
  const first = result.draft.forms[0], second = result.draft.forms.find(f => f.formCode === 'ب');
  const comparison = compareExamVariants(first, second, draft);
  if (comparison.outsideScope) return {ok:false, error:'independent_scope_mismatch', draft, messageAr:comparison.equivalenceScopeAr};
  // The same restriction applies to text commands and the pair wizard.
  // Return the original draft unchanged, even if an alternative was found.
  if (comparison.curriculumReview) return {ok:false,error:'variant_requires_review',draft,messageAr:courseNote};
  second.equivalenceBasis = comparison.equivalent ? 'declared_item_blueprint_only' : 'teacher_authored_unverified';
  second.statisticalEquivalenceClaim = false;
  second.equivalenceNoteAr = comparison.equivalenceScopeAr;
  return {...result, comparison, messageAr:'أُنشئ ب بأسئلة مختلفة. ' + comparison.equivalenceScopeAr};
}

// Explicitly start a new pair. This route never edits an existing draft,
// relaxes the user's requested length, or promises a difficulty distribution.
export async function startIndependentForms(env,input={}) {
  const {gradeId,subjectId,semester,edition,examType,count,totalPoints}=input||{};
  const fail=(messageAr,available=0)=>({ok:false,error:'independent_pair_unavailable',messageAr,available});
  if(!input||Object.keys(input).some(k=>!['gradeId','subjectId','semester','edition','examType','count','totalPoints'].includes(k))
    ||typeof gradeId!=='string'||!/^(?:p[1-6]|[ms][1-3])$/.test(gradeId)
    ||typeof subjectId!=='string'||!/^[a-z_]{2,32}$/.test(subjectId)||![1,2].includes(semester)
    ||edition!=='1447'||examType!=='final'||!Number.isInteger(count)||count<1||count>10
    ||typeof totalPoints!=='number'||!Number.isInteger(2*totalPoints)||totalPoints<count/2||totalPoints>100)
    return fail('اختر نهائي ١٤٤٧هـ من ١ إلى ١٠ أسئلة اختيار متعدد، ونصف درجة على الأقل لكل سؤال، بمجموع لا يتجاوز ١٠٠.');
  const scope={gradeId,subjectId,semester,edition,examType,subject:subjectId};
  if(reviewCourse(scope))return fail(courseNote);
  const {questions}=await collectCatalogBankResultAsync(env,{...scope,count:30,types:['mcq']});
  const valid=q=>q.gradeId===gradeId&&q.subject===subjectId&&q.semester===semester&&q.edition===edition&&
    q.examType===examType&&q.semesterStatus==='proven'&&q.type==='mcq'&&
    validateQuestionItem(q,scope,{strict:false}).valid;
  const bank=questions.filter(valid);
  const left=bank.filter(q=>q.modelId?.endsWith('-a'));
  const options=[...bank.filter(q=>q.modelId?.endsWith('-b')),...(await pairedCandidates(env,scope,bank)).filter(valid)];
  const slots=[];
  for(const a of left) {
    const i=options.findIndex(b=>dimensions(a).every((x,k)=>x===dimensions(b)[k])&&
      compareExamVariants([a],{kind:'independent_variant',questions:[b]},scope).equivalent);
    if(i>=0)slots.push([a,...options.splice(i,1)]);
  }
  const available=slots.length;
  if(available<count)return fail(available?
    'لا تكفي بدائل البنك للعدد المطلوب. يمكنك اختيار عدد أقل صراحةً.':'لا تتوافر أسئلة مستقلة متطابقة المواصفات لهذا المقرر حاليًا.',available);
  // Stratify by position in A to avoid truncating every short test to unit one.
  const chosen=Array.from({length:count},(_,i)=>slots[Math.floor((i+0.5)*available/count)]);
  const forms=[0,1].map(k=>({formCode:k?'ب':'أ',kind:k?'independent_variant':'primary',totalPoints,
    questions:chosen.map((pair,i)=>({...pair[k],needsHumanReview:true,version:pair[k].sourceVersion,
      points:(Math.floor(2*totalPoints/count)+(i<2*totalPoints%count?1:0))/2}))}));
  const comparison=compareExamVariants(...forms,scope);
  if(!comparison.equivalent||forms.some(f=>compareBase(f.questions,f.questions).suspectedPairs.some(p=>p.slotA!==p.slotB)))
    return fail('تحتاج بدائل هذا النطاق إلى مراجعة التشابه قبل استخدامها.');
  return {ok:true,forms,comparison,available,exportReady:false};
}
