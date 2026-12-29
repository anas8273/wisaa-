// Microsoft Forms Honest Bridge: Quick-Import .docx + Immutable Question-Map Interchange
// Manifest, Validated Duplicatable Template Registry, and Excel Results Header Drift Detector.
// Pure ESM (Cloudflare Workers + Node 22+, zero node: imports).
//
// HONESTY CONTRACT: This module provides file-based Microsoft Forms Quick Import (.docx) and
// browser-assisted transfer + template link storage ONLY. It does NOT claim or invoke any
// undocumented Microsoft Graph quiz-creation API.

import { WisaaError, newId } from './wisaa-http.mjs';
import { QUESTION_TYPES } from './content-engine.mjs';
import { buildArabicDocx, DOCX_MIME } from './docx-export.mjs';
import { normalizeArabicName, normalizeArabicDigits } from './analytics-engine.mjs';

export const FORMS_TRANSFER_DISCLAIMER_AR =
  'هذا التصدير يعتمد على الاستيراد السريع عبر ملف Word (Microsoft Forms Quick Import) أو النقل بمساعدة المتصفح فقط، وليس اتصالًا بواجهة Microsoft Graph غير الموثقة لإنشاء الاختبارات آليًا. هذه حزمة جاهزة للاستيراد وليست نموذجًا حيًا متحققًا منه.';

export const FORMS_EXTERNAL_PENDING_STATUS = 'EXTERNAL/PENDING (EXT-02)';

const fz = Object.freeze;
const W_ONLINE = 'استخدم اختبار وِساع الإلكتروني', W_A4 = `${W_ONLINE} أو ورقة A4 مكملة ل`, W_MAP = ' مع جدول ربط الدرجات.', W_RANK = 'حوّل السؤال يدويًا إلى نوع Ranking (ترتيب) داخل Forms وتحقق من الترتيب المرجعي.';
const EQUIVALENT_FALLBACK_AR = fz({
  matching: `${W_ONLINE} الكامل أو ورقة مكملة للتوصيل${W_MAP.slice(0, -1)}، أو حوّله يدويًا إلى أسئلة اختيار من متعدد منفصلة.`,
  classification: `${W_ONLINE} الكامل أو ورقة مكملة للتصنيف${W_MAP.slice(0, -1)}، أو قسّمه يدويًا إلى بنود اختيار منفصلة.`,
  listening: `${W_ONLINE} (يدعم الصوت بحد تشغيل محدد دون كشف النص) أو أرفق رابطًا صوتيًا مأذونًا مع ورقة مكملة.`,
  branching_story: `${W_ONLINE} الكامل (تفاعلي رقمي فقط) أو استبدله بسؤال فهم قرائي بأسئلة متدرجة بعد موافقة المعلم.`,
  word_image_match: `${W_ONLINE} أو ورقة مكملة مصورة${W_MAP.slice(0, -1)}؛ أو أرفق الصور يدويًا داخل Forms.`,
  image_completion: `${W_ONLINE} أو ورقة مكملة مصورة؛ أو أرفق الصورة يدويًا كسؤال نص قصير داخل Forms.`,
  image_labeling: `${W_A4}تسمية الأجزاء${W_MAP}`,
  color_quantity: `${W_A4}تلوين المقدار${W_MAP}`,
  image_sequence: `${W_A4}ترتيب الصور${W_MAP}`,
  letter_tracing: `${W_A4}تتبع الحروف مع رصد المعلم.`,
  numeric: `تحقق من السماحية العددية ووحدة القياس داخل Forms أو ${W_ONLINE} للتصحيح الرقمي الدقيق.`,
  counting: 'أرفق صورة العدّ يدويًا داخل Forms بعد الاستيراد وتأكد من قبول الإجابة العددية.',
  reading_comprehension: 'تحقق من تجميع النص القرائي والأسئلة التابعة له داخل قسم واحد في Forms.',
  word_order: W_RANK,
  sentence_order: W_RANK,
});

const ALLOWED_TEACHER_CHOICES = new Set(['pending_teacher_choice', 'proceed_partial_with_supplementary_paper', 'proceed_partial_acknowledge_loss', 'use_wisaa_online_exam', 'converted_review_acknowledged']);
const KNOWN_FORMS_CHOICE_INPUTS = new Set(['', 'full_direct', 'partial_plus_supplementary_paper', ...ALLOWED_TEACHER_CHOICES]);
const normChoiceId = v => { const s = String(v ?? '').trim(); return s === 'partial_plus_supplementary_paper' ? 'proceed_partial_with_supplementary_paper' : s; };

function hashForms64(s) {
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ (c + ((i + 1) * 31)), 0x85ebca6b) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

const TYPE_META_BY_ID = new Map(QUESTION_TYPES.map(t => [t.id, t]));

// Among types with supportsFormsExport === true, these require quick teacher verification
// in Microsoft Forms after Quick Import (units/tolerance, attached image, shared passage, or Ranking type).
const CONVERTED_WITH_REVIEW_TYPES = new Set([
  'numeric',
  'counting',
  'reading_comprehension',
  'word_order',
  'sentence_order',
]);

const LONG_TEXT_TYPES = new Set(['essay', 'guided_writing', 'rewrite']);
const CHOICE_SINGLE_TYPES = new Set(['mcq', 'true_false', 'harakat_practice']);
const RANKING_TYPES = new Set(['word_order', 'sentence_order']);
export const MAX_QUICK_IMPORT_BYTES = 10 * 1024 * 1024;
const ALLOWED_LINK_STATUSES = new Set(['verified', 'unverified', 'expired', 'auth_required']);
const ALLOWED_VISIBILITIES = new Set(['private', 'school', 'community']);
const OPTION_LETTERS_AR = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'];

const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const err = (s, c, m) => { throw new WisaaError(s, c, m); };
const safeNow = now => (Number.isFinite(Number(now)) && Number(now) > 0 ? Math.trunc(Number(now)) : Date.now());
const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

function safeJsonParse(str, fallback = null) {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function normalizeOptionsList(options, type, isEn = false) {
  if (Array.isArray(options) && options.length) {
    return options.map((o, idx) => (typeof o === 'string' || typeof o === 'number'
      ? { id: `opt_${idx + 1}`, text: String(o).trim() }
      : { id: String(o?.id || `opt_${idx + 1}`), text: String(o?.text ?? '').trim() }));
  }
  if (type === 'true_false') {
    return isEn ? [{ id: 'opt_1', text: 'True' }, { id: 'opt_2', text: 'False' }] : [{ id: 'opt_1', text: 'صواب' }, { id: 'opt_2', text: 'خطأ' }];
  }
  return [];
}

function resolveAnswerKeyText(q, normalizedOptions) {
  const key = q?.answerKey;
  if (key === null || key === undefined || key === '') return null;
  if (q?.type === 'true_false' && normalizedOptions.length >= 2) {
    const ks = String(key).trim().toLowerCase();
    if (key === true || ks === 'true' || ks === '1' || ks === 't' || ks === 'صواب' || ks === 'صح') return normalizedOptions[0].text;
    if (key === false || ks === 'false' || ks === '0' || ks === 'f' || ks === 'خطأ') return normalizedOptions[1].text;
  }
  if (normalizedOptions.length) {
    const byId = new Map(normalizedOptions.map(o => [o.id, o.text]));
    if (Array.isArray(key)) {
      return key.map(k => byId.get(String(k)) ?? String(k));
    }
    return byId.get(String(key)) ?? String(key);
  }
  if (Array.isArray(key) && Array.isArray(q.items)) {
    const itemMap = new Map(
      q.items.map(it => (typeof it === 'string' ? [it, it] : [String(it?.id ?? ''), String(it?.text ?? it?.id ?? '')]))
    );
    return key.map(k => itemMap.get(String(k)) ?? String(k));
  }
  return key;
}

function inferFormsQuestionType(type, options) {
  if (type === 'multi_select') return 'ChoiceMulti';
  if (CHOICE_SINGLE_TYPES.has(type)) return 'Choice';
  if (type === 'missing_letter') return options.length >= 2 ? 'Choice' : 'Text';
  if (RANKING_TYPES.has(type)) return 'Ranking';
  if (LONG_TEXT_TYPES.has(type)) return 'LongText';
  return 'Text';
}

function extractQuestionsInput(src, formCode) {
  if (Array.isArray(src)) return { questions: src, assessmentId: null, formCode: null, title: '' };
  if (isPlainObject(src)) {
    const id = src.assessmentId || src.id || null, title = src.title || src.labelAr || '';
    if (Array.isArray(src.forms) && src.forms.length) {
      const f = formCode ? src.forms.find(x => x.formCode === formCode || x.formId === formCode) : src.forms[0];
      if (!f) throw new WisaaError(404, 'form_not_found', `النموذج المطلوب (${formCode}) غير موجود في الاختبار.`);
      return { questions: Array.isArray(f.items) ? f.items : [], assessmentId: id, formCode: f.formCode || null, title: src.title || '' };
    }
    const qs = Array.isArray(src.items) ? src.items : (Array.isArray(src.questions) ? src.questions : null);
    if (qs) return { questions: qs, assessmentId: id, formCode: src.formCode || null, title };
  }
  throw new WisaaError(400, 'invalid_questions_input', 'مرر قائمة أسئلة أو اختبارًا صالحًا لبناء حزمة Microsoft Forms.');
}

function formatQuestionLinesForQuickImport(formsIndex, { stem, formsType, options, items, unit, rubric, isEn = false }) {
  const ul = '_'.repeat(28);
  const optLbl = oi => (isEn ? (oi < 26 ? String.fromCharCode(65 + oi) : oi + 1) : (OPTION_LETTERS_AR[oi] || oi + 1));
  const hint = formsType === 'ChoiceMulti'
    ? (isEn ? ' (Select all)' : ' (اختر جميع الإجابات الصحيحة)')
    : (formsType === 'Ranking' ? (isEn ? ' (Order)' : ' (رتّب العناصر التالية بالترتيب الصحيح)') : '');
  const lines = [`${formsIndex}. ${clip(stem, 800)}${hint}`];
  if ((formsType === 'Choice' || formsType === 'ChoiceMulti') && options.length) {
    options.forEach((o, i) => lines.push(`${optLbl(i)}. ${clip(o.text, 300)}`));
  } else if (formsType === 'Ranking' && Array.isArray(items) && items.length) {
    items.forEach((it, i) => { const t = typeof it === 'string' ? it : (it?.text || it?.id || ''); if (t) lines.push(`${optLbl(i)}. ${clip(t, 300)}`); });
  } else if (formsType === 'LongText') {
    if (Array.isArray(rubric) && rubric.length) {
      lines.push((isEn ? 'Rubric: ' : 'معايير التقييم: ') + rubric.map(r => `${r.criterion || r.name || (isEn ? 'Criterion' : 'معيار')} (${Number(r.max || 0)})`).join(isEn ? ', ' : '، '));
    }
    lines.push((isEn ? 'Answer: ' : 'الإجابة المطوّلة: ') + ul + ul);
  } else {
    lines.push((isEn ? (unit ? `Answer (${clip(unit, 30)}): ` : 'Answer: ') : (unit ? `الإجابة (بالوحدة: ${clip(unit, 30)}): ` : 'الإجابة: ')) + ul);
  }
  return lines;
}

export function buildFormsInterchangePackage(assessmentOrQuestions, { title = '', subject = '', grade = '', lang = '', formCode = '', issuedAt, teacherChoice = '', includeKey = true } = {}) {
  const wantKey = includeKey !== false;
  const extracted = extractQuestionsInput(assessmentOrQuestions, formCode);
  const questions = extracted.questions;
  if (!questions.length) throw new WisaaError(422, 'questions_required', 'لا توجد أسئلة لتصديرها إلى Microsoft Forms.');
  if (questions.length > 200) throw new WisaaError(422, 'forms_export_too_large', `عدد الأسئلة (${questions.length}) يتجاوز الحد الأقصى للتصدير إلى Forms (200 سؤال).`);

  const docTitle = clip(title || extracted.title, 180) || 'اختبار جاهز للاستيراد السريع في Microsoft Forms';
  const sampleStems = questions.slice(0, 6).map(q => String(q?.stem || '')).join(' ');
  const isEn = /^en/i.test(String(lang || '').trim()) || /english|step|إنجليز|انجليز/i.test(`${subject} ${docTitle}`) || (!/[\u0600-\u06FF]/.test(sampleStems) && /[A-Za-z]{4}/.test(sampleStems));
  const exportableDirect = [], convertedWithReview = [], excludedWithNotice = [], questionMapEntries = [];
  const qiRtl = { rtl: !isEn, forceLtr: isEn, enableOmml: false };
  const qiBlocks = [];
  let hasGenHdr = false, formsIndex = 0, totalPoints = 0, directPoints = 0, convertedPoints = 0, excludedPoints = 0;
  const ptsOf = x => (Number.isFinite(Number(x?.points)) && Number(x.points) > 0 ? Number(x.points) : 1);
  const r2 = n => Math.round(n * 100) / 100;
  const addHdr = (arr, t, rtlO = qiRtl) => arr.push({ text: t, size: 26, color: '1D4ED8', bold: 1, keepNext: 1, spacingBefore: 120, spacingAfter: 80, ...rtlO });
  const addLines = (arr, lns, rtlO = qiRtl) => { for (const ln of lns) if (ln && ln.trim()) { const isQ = /^\d+\.\s/.test(ln); arr.push({ text: ln, size: 22, spacingBefore: isQ ? 120 : 0, spacingAfter: 40, keepNext: isQ, ...rtlO }); } };
  const mapPairs = (arr, pfx) => arr.map((it, idx) => (typeof it === 'string' ? { id: pfx + (idx + 1), text: clip(it, 200) } : { id: String(it?.id || pfx + (idx + 1)), text: clip(it?.text || it?.media?.alt || '', 200) }));

  const chk300 = () => { if (questionMapEntries.length >= 300) throw new WisaaError(422, 'forms_export_too_large', 'إجمالي البنود المولدة يتجاوز الحد الأقصى المسموح (300 بند).'); };
  const pushMap = (idx, hdr, qid, subId, parentType, t, ft, sk, sks, ver, pts, srcQ, opts, rev, note) => {
    const entry = fz({
      formsIndex: idx, formsHeader: hdr, questionId: qid, subQuestionId: subId, parentType,
      type: t, formsType: ft, skillId: sk, skills: fz([...sks]), version: ver, points: pts,
      answerKey: wantKey ? (srcQ.answerKey ?? null) : null,
      answerKeyText: wantKey ? resolveAnswerKeyText(srcQ, opts) : null,
      options: fz(opts.map(o => fz({ id: o.id, text: o.text }))),
      reviewRequired: rev, conversionNoteAr: note,
    });
    questionMapEntries.push(entry);
    return entry;
  };

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (!isPlainObject(q)) continue;
    const qid = String(q.questionId || q.id || `q_${i + 1}`);
    const qtype = String(q.type || q.qtype || '');
    const version = String(q.questionVersion || q.version || '1.0');
    const skillId = q.skillId || (Array.isArray(q.skills) ? q.skills[0] : null) || null;
    const skills = Array.isArray(q.skills) && q.skills.length ? [...q.skills] : (skillId ? [skillId] : []);
    const typeMeta = TYPE_META_BY_ID.get(qtype);

    if (!typeMeta || typeMeta.supportsFormsExport !== true) {
      const exPts = ptsOf(q);
      totalPoints += exPts;
      excludedPoints += exPts;
      const studentSpec = {};
      if (Array.isArray(q.items) && q.items.length) studentSpec.items = mapPairs(q.items, 'i');
      if (Array.isArray(q.targets) && q.targets.length) studentSpec.targets = mapPairs(q.targets, 't');
      if (Array.isArray(q.labelBank) && q.labelBank.length) studentSpec.labelBank = q.labelBank.map(l => clip(l, 120)).filter(Boolean);
      if (Array.isArray(q.cells) && q.cells.length) studentSpec.cells = q.cells.map(c => clip(c, 80)).filter(Boolean);
      if (q.letter) studentSpec.letter = clip(q.letter, 20);
      if (q.strokeHint) studentSpec.strokeHint = clip(q.strokeHint, 240);
      if (q.unit) studentSpec.unit = clip(q.unit, 40);
      if (q.passage) studentSpec.passage = clip(q.passage, 1500);
      if (q.audio && isPlainObject(q.audio)) {
        studentSpec.audio = { lang: clip(q.audio.lang, 24) || null, note: clip(q.audio.note, 200) || null };
      }
      if (Array.isArray(q.subQuestions) && q.subQuestions.length) {
        studentSpec.subQuestions = q.subQuestions.map((sq, sIdx) => ({
          id: String(sq?.id || `s${sIdx + 1}`),
          type: String(sq?.type || 'mcq'),
          stem: clip(sq?.stem, 400),
          points: ptsOf(sq),
          ...(Array.isArray(sq?.options) && sq.options.length ? {
            options: sq.options.map((o, oi) => ({ id: typeof o === 'object' ? (o.id || `opt_${oi + 1}`) : `opt_${oi + 1}`, text: clip(typeof o === 'object' ? o.text : o, 200) })),
          } : {}),
        }));
      }
      if (isPlainObject(q.nodes)) {
        const stKey = String(q.startNode || 'start');
        const stNode = q.nodes[stKey];
        if (stNode) {
          studentSpec.startScenario = clip(stNode.text, 400);
          if (Array.isArray(stNode.choices)) studentSpec.startChoices = stNode.choices.map(c => clip(c?.label, 200)).filter(Boolean);
        }
      }
      excludedWithNotice.push({
        sourceIndex: i + 1,
        questionId: qid,
        type: qtype || 'unknown',
        typeNameAr: typeMeta?.nameAr || 'نوع غير معروف',
        stem: clip(q.stem, 600),
        points: exPts,
        skillId,
        version,
        reason: typeMeta ? 'unsupported_by_forms_quick_import' : 'unknown_question_type',
        conversionNoteAr: typeMeta?.formsConversionNote || 'نوع السؤال غير مدعوم في التصدير إلى Microsoft Forms ويُستبعد مع إشعار.',
        equivalentAlternativeAr: EQUIVALENT_FALLBACK_AR[qtype] || 'استخدم اختبار وِساع الإلكتروني الكامل أو ورقة مكملة مع جدول ربط وتصحيح.',
        ...(Object.keys(studentSpec).length ? { studentSpec } : {}),
      });
      continue;
    }

    const hasUnembeddedMedia = Boolean(q.media && (q.media.src || q.media.url));
    const needsReview = CONVERTED_WITH_REVIEW_TYPES.has(qtype) || hasUnembeddedMedia;
    const revRank = 'تحقق من تحويل نوع السؤال إلى Ranking (ترتيب) داخل Forms بعد الاستيراد السريع.';
    const revByType = {
      numeric: 'راجع السماحية العددية ووحدة القياس يدويًا في Forms لأن قيد الأرقام في Forms لا يتحقق من الوحدات العربية تلقائيًا.',
      counting: 'أرفق صورة العدّ يدويًا داخل Forms وتحقق من قبول الإجابة العددية.',
      reading_comprehension: 'فُكّك الفهم القرائي إلى نص مشترك وأسئلة مرقمة تابعة؛ تحقق من جمعها في قسم واحد داخل Forms.',
      word_order: revRank,
      sentence_order: revRank,
    };
    const reviewNoteAr = [revByType[qtype], hasUnembeddedMedia ? 'يحتوي السؤال على صورة؛ أرفق الصورة يدويًا داخل Microsoft Forms بعد الاستيراد.' : ''].filter(Boolean).join(' ') || typeMeta.formsConversionNote;

    if (qtype === 'reading_comprehension') {
      const subs = Array.isArray(q.subQuestions) && q.subQuestions.length
        ? q.subQuestions
        : [{ id: 'sub_1', type: 'short_answer', stem: q.stem, answerKey: q.answerKey, points: q.points ?? 1 }];
      const readingLines = [];
      if (q.stem) readingLines.push(clip(q.stem, 400));
      if (q.passage) readingLines.push(`النص القرائي: ${clip(q.passage, 6000)}`);

      const emittedIndices = [];
      let subPtsSum = 0;
      for (const sq of subs) {
        chk300();
        const subType = String(sq.type || 'mcq');
        const subOpts = normalizeOptionsList(sq.options, subType, isEn);
        const subFormsType = inferFormsQuestionType(subType, subOpts);
        const sqPts = ptsOf(sq);
        subPtsSum += sqPts;
        formsIndex += 1;
        emittedIndices.push(formsIndex);

        const subStem = clip(sq.stem, 800);
        readingLines.push(...formatQuestionLinesForQuickImport(formsIndex, {
          stem: subStem, formsType: subFormsType, options: subOpts, items: sq.items, unit: sq.unit, rubric: sq.rubric, isEn,
        }));

        const subSkillId = sq.skillId || skillId;
        const subSkills = Array.isArray(sq.skills) && sq.skills.length ? [...sq.skills] : (subSkillId ? [subSkillId] : skills);
        pushMap(formsIndex, subStem, qid, String(sq.id || `sub_${emittedIndices.length}`), 'reading_comprehension', subType, subFormsType, subSkillId, subSkills, version, sqPts, sq, subOpts, true, reviewNoteAr);
      }
      totalPoints += subPtsSum;
      convertedPoints += subPtsSum;

      addHdr(qiBlocks, `قسم الفهم القرائي (الأسئلة ${emittedIndices[0]}–${emittedIndices[emittedIndices.length - 1]})`);
      addLines(qiBlocks, readingLines);

      convertedWithReview.push({
        sourceIndex: i + 1, formsIndices: emittedIndices, questionId: qid, type: qtype, typeNameAr: typeMeta.nameAr,
        formsType: 'Section+SubQuestions', points: r2(subPtsSum), stem: clip(q.stem, 200), skillId, version,
        conversionNoteAr: reviewNoteAr, equivalentAlternativeAr: EQUIVALENT_FALLBACK_AR[qtype] || reviewNoteAr,
      });
      continue;
    }

    chk300();
    const normOpts = normalizeOptionsList(q.options, qtype, isEn);
    const formsType = inferFormsQuestionType(qtype, normOpts);
    formsIndex += 1;

    const cleanStem = clip(q.stem, 800);
    if (!hasGenHdr) { hasGenHdr = true; addHdr(qiBlocks, isEn ? 'Quick-Import Questions' : 'الأسئلة القابلة للاستيراد السريع'); }
    addLines(qiBlocks, formatQuestionLinesForQuickImport(formsIndex, {
      stem: cleanStem, formsType, options: normOpts, items: q.items, unit: q.unit, rubric: q.rubric, isEn,
    }));

    const qPts = ptsOf(q);
    totalPoints += qPts;
    if (needsReview) convertedPoints += qPts;
    else directPoints += qPts;
    pushMap(formsIndex, cleanStem, qid, null, null, qtype, formsType, skillId, skills, version, qPts, q, normOpts, needsReview, reviewNoteAr);

    const bucketEntry = {
      sourceIndex: i + 1,
      formsIndex,
      questionId: qid,
      type: qtype,
      typeNameAr: typeMeta.nameAr,
      formsType,
      points: r2(qPts),
      stem: clip(q.stem, 200),
      skillId,
      version,
      conversionNoteAr: reviewNoteAr,
      ...(needsReview ? { equivalentAlternativeAr: EQUIVALENT_FALLBACK_AR[qtype] || reviewNoteAr } : {}),
    };

    if (needsReview) convertedWithReview.push(bucketEntry);
    else exportableDirect.push(bucketEntry);
  }

  if (!questionMapEntries.length) {
    addHdr(qiBlocks, 'تنبيه: لا توجد أسئلة قابلة للاستيراد السريع');
    addLines(qiBlocks, ['جميع الأسئلة المحددة تنتمي لأنواع تفاعلية أو صوتية أو بصرية لا يدعمها Microsoft Forms Quick Import مباشرة. راجع قائمة الاستبعاد أدناه.']);
  }

  const exclBlocks = [];
  if (excludedWithNotice.length) {
    const arRtl = { rtl: true, forceLtr: false, enableOmml: false };
    addHdr(exclBlocks, 'ملاحظة للمعلم — أسئلة مستبعدة من الاستيراد السريع (احذف هذا القسم قبل نشر النموذج)', arRtl);
    addLines(exclBlocks, excludedWithNotice.map(ex => `• [${ex.typeNameAr}] ${ex.stem} — السبب: ${ex.conversionNoteAr}`), arRtl);
  }

  const questionMap = fz(questionMapEntries);
  const isPartialExport = excludedWithNotice.length > 0;
  const hasConversions = convertedWithReview.length > 0;
  const exportedPtsR = r2(directPoints + convertedPoints), totalPtsR = r2(totalPoints), convertedPtsR = r2(convertedPoints), excludedPtsR = r2(excludedPoints), directPtsR = r2(directPoints);
  const pointsChanged = Math.abs(exportedPtsR - totalPtsR) > 1e-6 || excludedPtsR > 0;
  const teacherDecisionRequired = isPartialExport || hasConversions || pointsChanged;
  const normRawChoice = normChoiceId(teacherChoice);
  const cleanChoice = ALLOWED_TEACHER_CHOICES.has(normRawChoice) ? normRawChoice : (teacherDecisionRequired ? 'pending_teacher_choice' : 'not_required');
  const exportStatus = isPartialExport ? 'partial_export' : (hasConversions ? 'converted_with_review' : 'full_direct');
  const exportLabelAr = isPartialExport ? 'تصدير جزئي' : (hasConversions ? 'تصدير كامل مع مراجعة تحويلات' : 'تصدير كامل مباشر');
  const lossPercent = totalPtsR > 0 ? r2((excludedPtsR / totalPtsR) * 100) : 0;
  const questionsVersion = 'fv1_' + hashForms64(JSON.stringify(questions.map((q, i) => (isPlainObject(q) ? [q.questionId || q.id || i, q.type || q.qtype || '', q.questionVersion || q.version || '1', q.stem ?? q.q ?? '', ptsOf(q), q.options, q.answerKey, q.acceptedAnswers, q.passage, q.items, q.targets, q.labelBank, q.cells, q.unit, q.letter, q.media?.src || q.media?.url, q.audio?.url, q.subQuestions, q.nodes] : 0))));
  const approvalHash = 'fap_' + hashForms64(JSON.stringify([questionsVersion, exportStatus, wantKey, exportableDirect.map(x => x.questionId), convertedWithReview.map(x => x.questionId), excludedWithNotice.map(x => x.questionId), totalPtsR, exportedPtsR, excludedPtsR]));
  const allowedChoices = fz(isPartialExport ? ['proceed_partial_with_supplementary_paper', 'partial_plus_supplementary_paper', 'proceed_partial_acknowledge_loss'] : (teacherDecisionRequired ? ['converted_review_acknowledged'] : ['full_direct']));
  const containsAnswerKeys = wantKey && questionMapEntries.some(e => e.answerKey != null);

  const partialHeaderNote = isPartialExport ? `تنبيه: تصدير جزئي (${exportedPtsR} من ${totalPtsR} درجة — مستبعد: ${excludedWithNotice.length} سؤالًا بـ ${excludedPtsR} درجة؛ لم تُرفع أوزان الأسئلة المتبقية آليًا).` : null;
  const subtitleBits = [partialHeaderNote, subject ? `المادة: ${clip(subject, 60)}` : null, grade ? `الصف: ${clip(grade, 60)}` : null, extracted.formCode ? `النموذج: ${extracted.formCode}` : null, FORMS_TRANSFER_DISCLAIMER_AR].filter(Boolean);
  const qiTitle = isPartialExport ? `${docTitle} — [تصدير جزئي]` : docTitle, qiSub = subtitleBits.join(' | ');
  const headBlocks = [
    { text: qiTitle, size: 34, color: '0A1628', bold: 1, keepNext: 1, spacingAfter: 80, ...qiRtl },
    ...(qiSub ? [{ text: qiSub, size: 22, color: '475569', spacingAfter: 120, enableOmml: false, rtl: true }] : []),
  ];
  const docxBytes = buildArabicDocx({
    title: qiTitle, subtitle: qiSub, showProvenance: false, headerFooter: false,
    issuedAt: issuedAt || new Date().toISOString().slice(0, 10),
    pages: [{ blocks: [...headBlocks, ...qiBlocks] }, ...(exclBlocks.length ? [{ blocks: exclBlocks }] : [])],
  });
  if (docxBytes.byteLength > MAX_QUICK_IMPORT_BYTES) throw new WisaaError(413, 'forms_docx_too_large', 'حجم ملف Word يتجاوز 10MB.');

  const mkMapRow = (ch, fi, pi2, r, rev, note) => fz({ channel: ch, formsIndex: fi, paperIndex: pi2, questionId: r.questionId, subQuestionId: r.subQuestionId || null, type: r.type, points: r.points, reviewRequired: rev, gradingNoteAr: note });
  const supplementaryMappingTable = fz([
    ...questionMapEntries.map(q => mkMapRow('forms_quick_import', q.formsIndex, null, q, q.reviewRequired, q.reviewRequired ? 'يُراجع في Forms بعد الاستيراد' : 'منقول مباشرة إلى Forms')),
    ...excludedWithNotice.map((ex, idx) => mkMapRow('supplementary_paper', null, idx + 1, ex, true, ex.equivalentAlternativeAr)),
  ]);

  const fallbackOptions = fz([
    fz({ id: 'use_wisaa_online_exam', labelAr: 'اختبار وِساع الإلكتروني الكامل (جميع الأنواع الـ٢٥ دون فقدان أي درجة)', preservesAllPoints: true, expectedPoints: totalPtsR }),
    fz({ id: 'proceed_partial_with_supplementary_paper', labelAr: 'تصدير جزئي إلى Forms مع ورقة مكملة وجدول ربط وتصحيح للبنود المستبعدة', preservesAllPoints: true, formsPoints: exportedPtsR, supplementaryPaperPoints: excludedPtsR, expectedPoints: totalPtsR }),
    fz({ id: 'proceed_partial_acknowledge_loss', labelAr: 'تصدير جزئي إلى Forms فقط مع الإقرار الصريح باستبعاد البنود غير المدعومة دون تضخيم أوزان الباقي', preservesAllPoints: !isPartialExport, expectedPoints: exportedPtsR, missingPoints: excludedPtsR }),
  ]);

  const manifest = fz({
    schemaVersion: 'wisaa-forms-interchange-v1', title: docTitle, subject: clip(subject, 80) || null, grade: clip(grade, 80) || null,
    assessmentId: extracted.assessmentId, formCode: extracted.formCode, transferMode: 'file_quick_import_and_browser_assisted',
    artifactKind: 'import_ready_package', liveVerified: false, externalVerificationStatus: FORMS_EXTERNAL_PENDING_STATUS,
    honestStatusAr: 'حزمة جاهزة للاستيراد فقط وليست نموذجًا حيًا متحققًا منه — يتطلب التحقق الحي حساب معلم ثانٍ مصرحًا له (EXTERNAL/PENDING EXT-02).',
    usesUndocumentedGraphApi: false, disclaimerAr: FORMS_TRANSFER_DISCLAIMER_AR, partialExport: isPartialExport, exportStatus, exportLabelAr,
    includeKey: wantKey, containsAnswerKeys, questionsVersion, approvalHash, approvalToken: approvalHash, allowedChoices, teacherDecisionRequired, teacherDecision: cleanChoice,
    itemIds: fz({ direct: fz(exportableDirect.map(x => x.questionId)), converted: fz(convertedWithReview.map(x => x.questionId)), excluded: fz(excludedWithNotice.map(x => x.questionId)) }),
    counts: fz({ totalInput: questions.length, exportableDirect: exportableDirect.length, convertedWithReview: convertedWithReview.length, excludedWithNotice: excludedWithNotice.length, formsQuestionsEmitted: questionMap.length }),
    pointsImpact: fz({ totalPoints: totalPtsR, exportedPoints: exportedPtsR, convertedPoints: convertedPtsR, excludedPoints: excludedPtsR, directPoints: directPtsR, originalPoints: totalPtsR, remainingPoints: exportedPtsR, missingPoints: excludedPtsR, lossPercent, autoReweighted: false }),
    capabilitySummary: fz({ supported: exportableDirect.length, converted: convertedWithReview.length, excluded: excludedWithNotice.length, docxBytes: docxBytes.byteLength, maxQuickImportBytes: MAX_QUICK_IMPORT_BYTES, withinSizeLimit: true }),
    fallbackOptions, supplementaryMappingTable, exportableDirect, convertedWithReview, excludedWithNotice, questionMap,
  });

  return {
    manifest,
    questionMap,
    exportableDirect,
    convertedWithReview,
    excludedWithNotice,
    questionsVersion,
    approvalHash,
    docxBytes,
    docxFilename: 'wisaa-forms-quick-import.docx',
    mimeType: DOCX_MIME,
    disclaimerAr: FORMS_TRANSFER_DISCLAIMER_AR,
  };
}

export function validateFormsExportApproval(pkg, { teacherChoice = '', approvalHash = '', questionsVersion = '', targetLabel = 'التصدير', isSupplementaryOnly = false, explicitChoiceProvided = false } = {}) {
  const man = pkg?.manifest || pkg || {}, raw = String(teacherChoice ?? '').trim(), normChoice = normChoiceId(raw);
  const isPartial = Boolean(man.partialExport || man.counts?.excludedWithNotice > 0), pi = man.pointsImpact || {};
  const needsChoice = Boolean(man.teacherDecisionRequired || isPartial || man.counts?.convertedWithReview > 0 || pi.excludedPoints > 0 || Math.abs((pi.exportedPoints ?? 0) - (pi.totalPoints ?? 0)) > 1e-6);
  const details = { teacherDecisionRequired: needsChoice, partialExport: isPartial, allowedChoices: man.allowedChoices, questionsVersion: man.questionsVersion || pkg?.questionsVersion || null, approvalHash: man.approvalHash || pkg?.approvalHash || null, counts: man.counts, pointsImpact: pi };
  const fail = (status, code, messageAr) => ({ ok: false, status, code, needsChoice, choiceSatisfied: false, normChoice, messageAr, details });
  if (raw && !KNOWN_FORMS_CHOICE_INPUTS.has(raw)) return fail(400, 'invalid_teacher_choice', 'قيمة اختيار المعلم غير صالحة.');
  const hIn = String(approvalHash ?? '').trim(), vIn = String(questionsVersion ?? '').trim();
  if ((hIn && hIn !== details.approvalHash) || (vIn && vIn !== details.questionsVersion)) return fail(409, 'stale_forms_approval', 'تغيّرت الأسئلة أو أثر الاستبعاد؛ أعد المعاينة وأكّد الاختيار.');
  if (isSupplementaryOnly) {
    if (explicitChoiceProvided && normChoice !== 'proceed_partial_with_supplementary_paper') return fail(422, 'teacher_choice_required', `يلزم اختيار الورقة المكملة لـ${targetLabel}.`);
    return { ok: true, needsChoice, choiceSatisfied: true, normChoice: 'proceed_partial_with_supplementary_paper', details };
  }
  if (!needsChoice) return { ok: true, needsChoice: false, choiceSatisfied: true, normChoice: normChoice || 'full_direct', details };
  const okSet = isPartial ? ['proceed_partial_with_supplementary_paper', 'proceed_partial_acknowledge_loss'] : ['converted_review_acknowledged', 'proceed_partial_with_supplementary_paper', 'proceed_partial_acknowledge_loss'];
  return okSet.includes(normChoice) ? { ok: true, needsChoice: true, choiceSatisfied: true, normChoice, details } : fail(422, 'teacher_choice_required', `يلزم اختيار المعلم قبل تنزيل ${targetLabel}.`);
}

/**
 * Builds a printable supplementary paper sheet (.docx) for items excluded from Forms Quick Import
 * plus a unified mapping & grading reconciliation table (student copy has ZERO answer keys).
 */
function formatSupplementaryItemBlock(ex, idx) {
  const lines = [`${idx + 1}. [${ex.typeNameAr} — ${ex.points} درجة] ${ex.stem}`];
  const sp = isPlainObject(ex.studentSpec) ? ex.studentSpec : {}, dots = '.'.repeat(52);
  if (sp.passage) lines.push(`   النص: ${sp.passage}`);
  if (sp.audio) lines.push(`   [مقطع استماع يُشغّله المعلم في الفصل${sp.audio.lang ? ` · اللغة: ${sp.audio.lang}` : ''}]`);
  if (Array.isArray(sp.items) && sp.items.length) lines.push(`   العناصر (العمود أ): ${sp.items.map((it, i) => `(${i + 1}) ${it.text || it.id}`).join('  |  ')}`);
  if (Array.isArray(sp.targets) && sp.targets.length) lines.push(`   المطابقات / التصنيفات (العمود ب): ${sp.targets.map((tg, i) => `(${String.fromCharCode(65 + (i % 26))}) ${tg.text || tg.id}`).join('  |  ')}`);
  if (Array.isArray(sp.labelBank) && sp.labelBank.length) lines.push(`   بنك التسميات: ${sp.labelBank.join(' — ')}`);
  if (Array.isArray(sp.cells) && sp.cells.length) lines.push(`   الخلايا للتلوين: ${sp.cells.join(' | ')}`);
  if (sp.letter) lines.push(`   الحرف المستهدف للتتبع: «${sp.letter}»${sp.strokeHint ? ` — الإرشاد: ${sp.strokeHint}` : ''}`);
  if (sp.startScenario) {
    lines.push(`   الموقف: ${sp.startScenario}`);
    if (Array.isArray(sp.startChoices) && sp.startChoices.length) lines.push(`   الخيارات: ${sp.startChoices.map((c, i) => `(${i + 1}) ${c}`).join('  |  ')}`);
  }
  if (Array.isArray(sp.subQuestions) && sp.subQuestions.length) {
    sp.subQuestions.forEach((sq, s) => {
      lines.push(`   ${idx + 1}.${s + 1}) [${sq.points} درجة] ${sq.stem}`);
      lines.push(Array.isArray(sq.options) && sq.options.length
        ? `      ${sq.options.map((o, oi) => `${String.fromCharCode(65 + (oi % 26))}. ${o.text}`).join('   ')}`
        : `      الإجابة: ${dots}`);
    });
  } else lines.push(`   الإجابة: ${dots}${dots.slice(0, 32)}`);
  return lines.join('\n');
}

export function buildSupplementaryPaperDocx(pkg, { title = '', schoolName = '', issuedAt, includeMappingTable = true } = {}) {
  const m = pkg?.manifest || pkg;
  if (!isPlainObject(m)) throw new WisaaError(400, 'invalid_forms_package', 'حزمة Forms غير صالحة لبناء الورقة المكملة.');
  const excluded = Array.isArray(m.excludedWithNotice) ? m.excludedWithNotice : [];
  const mapping = Array.isArray(m.supplementaryMappingTable) ? m.supplementaryMappingTable : [];
  const pi = m.pointsImpact || {};
  const docTitle = clip(title || `ورقة مكملة للبنود المستبعدة من Forms — ${m.title || 'اختبار وِساع'}`, 200);
  const sections = [
    {
      heading: 'تعليمات الورقة المكملة (نسخة الطالب — بدون مفاتيح إجابة)',
      body: [
        'اسم الطالب: .................................................   الفصل: ...................   التاريخ: .... / .... / ........',
        `تُكمل هذه الورقة البنود غير المدعومة في التصدير الجزئي لـ Forms (${excluded.length} بندًا بـ ${pi.excludedPoints ?? 0} درجة) ليبلغ المجموع الكلي ${pi.totalPoints ?? 0} درجة دون تضخيم أوزان الأسئلة الإلكترونية.`,
      ].join('\n'),
    },
    {
      heading: 'الأسئلة المكملة',
      body: excluded.length
        ? excluded.map((ex, idx) => formatSupplementaryItemBlock(ex, idx)).join('\n\n')
        : 'لا توجد بنود مستبعدة؛ جميع أسئلة الاختبار نُقلت ضمن حزمة Forms.',
    },
  ];
  const tables = includeMappingTable && mapping.length ? [{
    caption: `جدول الربط والتصحيح الموحّد (Forms: ${pi.exportedPoints ?? 0} + الورقة المكملة: ${pi.excludedPoints ?? 0} = ${pi.totalPoints ?? 0} درجة)`,
    headers: ['القناة', 'الموضع', 'معرّف السؤال', 'النوع', 'الدرجة', 'ملاحظة الربط'],
    rows: mapping.map(r => [
      r.channel === 'supplementary_paper' ? 'ورقة مكملة' : 'Forms',
      r.channel === 'supplementary_paper' ? `ورقي #${r.paperIndex}` : `Forms #${r.formsIndex}`,
      String(r.questionId || ''),
      String(r.type || ''),
      String(r.points ?? ''),
      clip(r.gradingNoteAr || '', 120),
    ]),
  }] : [];
  return buildArabicDocx({
    title: docTitle,
    subtitle: [clip(schoolName, 80) || null, `تصدير جزئي مكمل (${pi.excludedPoints ?? 0} من ${pi.totalPoints ?? 0} درجة)`].filter(Boolean).join(' | '),
    showProvenance: false,
    issuedAt: issuedAt || new Date().toISOString().slice(0, 10),
    sections,
    tables,
    footerNote: 'ورقة مكملة للتصدير الجزئي — خالية من مفاتيح الإجابة — أُعدّت عبر منصة وِساع',
  });
}

/**
 * Builds an honest Google Forms REST/Apps Script interchange payload (import-ready package ONLY;
 * flags fractional point limitations, unsupported types, and post-June 30, 2026 publish policy).
 */
export function buildGoogleFormsInterchangePayload(assessmentOrQuestions, opts = {}) {
  const m = buildFormsInterchangePackage(assessmentOrQuestions, opts).manifest;
  const srcById = new Map(extractQuestionsInput(assessmentOrQuestions, opts.formCode).questions.filter(isPlainObject).map((q, i) => [String(q.questionId || q.id || `q_${i + 1}`), q]));
  const fractionalWarnings = [], emittedMap = [], seenP = new Set();
  const requests = [{ updateSettings: { settings: { quizSettings: { isQuiz: true } }, updateMask: 'quizSettings.isQuiz' } }];
  let idx = 0;

  for (const e of m.questionMap) {
    const sq = srcById.get(e.questionId);
    if (e.parentType === 'reading_comprehension' && sq?.passage && !seenP.has(e.questionId)) {
      seenP.add(e.questionId);
      requests.push({ createItem: { item: { title: clip(sq.stem, 400) || 'النص القرائي', description: clip(sq.passage, 6000), textItem: {} }, location: { index: idx++ } } });
    }
    const pts = Number(e.points ?? 1), ptInt = Math.max(0, Math.round(pts)), isFrac = Math.abs(pts - ptInt) > 1e-6;
    if (isFrac) fractionalWarnings.push({ questionId: e.questionId, formsIndex: e.formsIndex, originalPoints: pts, googleIntegerPointValue: ptInt, messageAr: `Google Forms API يقبل درجات صحيحة فقط (pointValue integer)؛ السؤال ${e.questionId} وزنه الكسري (${pts}) يحتاج مراجعة يدوية أو الاحتفاظ بالوزن الكسري داخل وِساع دون تقريب صامت.` });
    const isCh = (e.formsType === 'Choice' || e.formsType === 'ChoiceMulti') && e.options.length > 0;
    const itemSpec = isCh ? { choiceQuestion: { type: e.formsType === 'ChoiceMulti' ? 'CHECKBOX' : 'RADIO', options: e.options.map(o => ({ value: o.text })) } } : { textQuestion: { paragraph: e.formsType === 'LongText' } };
    const optSet = isCh ? new Set(e.options.map(o => o.text)) : null;
    const rawAns = e.answerKeyText == null ? [] : (Array.isArray(e.answerKeyText) ? e.answerKeyText : [e.answerKeyText]).map(v => String(v).trim()).filter(Boolean);
    const ansVals = isCh ? rawAns.filter(v => optSet.has(v)) : (e.formsType === 'Text' ? rawAns : []);
    const grading = { pointValue: ptInt, ...(ansVals.length ? { correctAnswers: { answers: ansVals.map(value => ({ value })) } } : {}) };
    const desc = e.formsType === 'Ranking' && Array.isArray(sq?.items) && sq.items.length ? sq.items.map((it, i) => `${i + 1}. ${typeof it === 'string' ? it : (it?.text || it?.id || '')}`).join(' | ') : '';
    const googleItemIndex = idx++;
    requests.push({ createItem: { item: { title: e.formsHeader, ...(desc ? { description: desc } : {}), questionItem: { question: { required: true, grading, ...itemSpec } } }, location: { index: googleItemIndex } } });
    emittedMap.push({ googleItemIndex, formsIndex: e.formsIndex, questionId: e.questionId, subQuestionId: e.subQuestionId, type: e.type, originalPoints: pts, isFractionalPoints: isFrac });
  }

  return fz({
    schemaVersion: 'wisaa-google-forms-interchange-v1', provider: 'google_forms', artifactKind: 'import_ready_package', liveVerified: false,
    externalVerificationStatus: FORMS_EXTERNAL_PENDING_STATUS,
    honestStatusAr: 'حزمة تهيئة لـ Google Forms / Apps Script فقط — لم يُنفَّذ OAuth حي أو إنشاء نموذج فعلي على Google Workspace (EXTERNAL/PENDING EXT-02).',
    postJune2026PublishNoticeAr: 'النماذج المُنشأة عبر Google Forms API / Apps Script بعد 30 يونيو 2026 تبدأ غير منشورة افتراضيًا؛ يلزم النشر اليدوي أو استدعاء setPublishSettings مع فصل رابط التحرير عن رابط المستجيب وعدم النشر العام.',
    editAndResponderUrlsSeparate: true, partialExport: m.partialExport, exportStatus: m.exportStatus, exportLabelAr: m.exportLabelAr,
    pointsImpact: m.pointsImpact, fractionalWarnings, hasFractionalPointLimitation: fractionalWarnings.length > 0,
    counts: m.counts, itemIds: m.itemIds, excludedWithNotice: m.excludedWithNotice, convertedWithReview: m.convertedWithReview, fallbackOptions: m.fallbackOptions,
    info: { title: m.title, documentTitle: m.title }, settings: { quizSettings: { isQuiz: true } },
    setPublishSettingsRequest: { publishSettings: { publishState: { isPublished: true, isAcceptingResponses: true } } },
    requests, emittedMap,
  });
}

export function validateFormsTemplateUrl(rawUrl, provider = 'auto') {
  const s = String(rawUrl ?? '').trim(), mode = String(provider || 'auto').trim().toLowerCase();
  if (mode !== 'auto' && mode !== 'microsoft_forms' && mode !== 'google_forms') err(400, 'invalid_forms_provider', 'مزود غير صالح.');
  if (!s || s.length > 2000 || /^\s*(?:javascript|data|vbscript|file|blob):/i.test(s)) err(400, 'invalid_forms_url', 'رابط Forms غير صالح.');
  let u;
  try { u = new URL(s); } catch { err(400, 'invalid_forms_url', 'صيغة رابط Forms غير صالحة.'); }
  const host = u.hostname.toLowerCase();
  const isMs = (host === 'forms.office.com' || host === 'forms.microsoft.com' || host === 'forms.cloud.microsoft') && (u.pathname.length > 1 || Boolean(u.search));
  const isGg = (host === 'docs.google.com' && /^\/forms\/[^/]+/.test(u.pathname)) || (host === 'forms.gle' && u.pathname.length > 1);
  if (u.protocol !== 'https:' || u.username || u.password || (mode === 'microsoft_forms' ? !isMs : mode === 'google_forms' ? !isGg : (!isMs && !isGg))) err(400, 'invalid_forms_url', 'يُسمح فقط بروابط HTTPS الكاملة لـ Microsoft Forms أو Google Forms.');
  return { url: u.toString(), provider: isGg ? 'google_forms' : 'microsoft_forms' };
}
export const validateMicrosoftFormsUrl = rawUrl => validateFormsTemplateUrl(rawUrl, 'microsoft_forms').url;

function normalizeQuestionMapInput(raw) {
  const list = Array.isArray(raw)
    ? raw
    : (isPlainObject(raw) && Array.isArray(raw.questionMap) ? raw.questionMap : null);
  if (!list) {
    throw new WisaaError(400, 'question_map_required', 'خريطة الأسئلة والمهارات (questionMap) مطلوبة بصيغة مصفوفة.');
  }
  return list.slice(0, 300).map((entry, idx) => {
    if (!isPlainObject(entry)) {
      throw new WisaaError(400, 'invalid_question_map_entry', `عنصر خريطة الأسئلة رقم ${idx + 1} غير صالح.`);
    }
    const formsHeader = clip(entry.formsHeader ?? entry.header ?? entry.stem, 800);
    if (!formsHeader) {
      throw new WisaaError(400, 'invalid_question_map_entry', `عنصر خريطة الأسئلة رقم ${idx + 1} يفتقد عنوان السؤال (formsHeader).`);
    }
    return {
      formsIndex: Number.isInteger(Number(entry.formsIndex)) && Number(entry.formsIndex) > 0 ? Number(entry.formsIndex) : (idx + 1),
      formsHeader,
      questionId: clip(entry.questionId || entry.id || `q_${idx + 1}`, 120),
      subQuestionId: entry.subQuestionId ? clip(entry.subQuestionId, 80) : null,
      type: clip(entry.type, 60) || 'mcq',
      skillId: entry.skillId ? clip(entry.skillId, 120) : null,
      skills: Array.isArray(entry.skills) ? entry.skills.map(s => clip(s, 120)).filter(Boolean).slice(0, 10) : (entry.skillId ? [clip(entry.skillId, 120)] : []),
      version: clip(entry.version, 40) || '1.0',
      points: Number.isFinite(Number(entry.points)) && Number(entry.points) > 0 ? Number(entry.points) : 1,
      answerKey: entry.answerKey ?? null,
      answerKeyText: entry.answerKeyText ?? null,
    };
  });
}

const FORMS_PII_FORBIDDEN_KEYS = new Set('student|students|learner|learners|submission|submissions|grades|gradebook|roster|rosters|studentname|studentnames|studentid|studentids|studentref|studentemail|studentphone|nationalid|email|phone|attempts|responses|results|scores|marks'.split('|'));

function hasForbiddenPiiKeys(value, depth = 0) {
  if (depth > 8 || !value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some(v => hasForbiddenPiiKeys(v, depth + 1));
  for (const [k, v] of Object.entries(value)) {
    const norm = String(k).toLowerCase().replace(/[_-]/g, '');
    if (FORMS_PII_FORBIDDEN_KEYS.has(norm)) return true;
    if (hasForbiddenPiiKeys(v, depth + 1)) return true;
  }
  return false;
}

function rowToFormsTemplate(row) {
  if (!row) return null;
  const parsed = safeJsonParse(row.question_map_json, []);
  const wrapped = isPlainObject(parsed) && Array.isArray(parsed.items);
  const meta = wrapped && isPlainObject(parsed.__meta) ? parsed.__meta : {};
  const inferredProvider = /docs\.google\.com|forms\.gle/i.test(String(row.duplicate_url || '')) ? 'google_forms' : 'microsoft_forms';
  return {
    id: row.id,
    scopeId: row.scope_id,
    ownerId: row.owner_id,
    title: row.title,
    subject: row.subject ?? null,
    grade: row.grade ?? null,
    provider: meta.provider || inferredProvider,
    duplicateUrl: row.duplicate_url,
    respondentUrl: meta.respondentUrl || null,
    lastVerifiedAt: Number.isFinite(Number(meta.lastVerifiedAt)) ? Number(meta.lastVerifiedAt) : null,
    linkStatus: ALLOWED_LINK_STATUSES.has(meta.linkStatus) ? meta.linkStatus : 'unverified',
    liveVerified: meta.linkStatus === 'verified' && Number.isFinite(Number(meta.lastVerifiedAt)),
    externalVerificationStatus: (meta.linkStatus === 'verified' && Number.isFinite(Number(meta.lastVerifiedAt))) ? 'teacher_verified' : FORMS_EXTERNAL_PENDING_STATUS,
    visibility: row.visibility,
    reviewStatus: row.review_status || 'draft',
    questionMap: wrapped ? parsed.items : (Array.isArray(parsed) ? parsed : []),
    version: Number(row.version) || 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Persists a duplicatable Microsoft Forms template link (strictly https://forms.office.com/...
 * or https://forms.microsoft.com/...) alongside its question/skill/key map in `wisaa_forms_templates`.
 * Enforces school membership for `school` visibility, admin moderation (`pending_review` vs `published`)
 * for `community` visibility, and blocks student PII in question maps.
 */
export async function saveFormsTemplate(db, actor, body, now = Date.now()) {
  if (!isPlainObject(body)) err(400, 'invalid_request', 'بيانات قالب Microsoft Forms غير صالحة.');
  const ts = safeNow(now), title = clip(body.title, 200);
  if (title.length < 3) err(400, 'template_title_required', 'اكتب عنوانًا واضحًا لقالب Microsoft Forms (3 أحرف على الأقل).');
  const { url: duplicateUrl, provider } = validateFormsTemplateUrl(body.duplicateUrl ?? body.duplicate_url, body.provider || 'auto');
  const rawResp = String(body.respondentUrl ?? body.respondent_url ?? '').trim();
  const respondentUrl = rawResp ? validateFormsTemplateUrl(rawResp, provider).url : null;
  if (respondentUrl && respondentUrl === duplicateUrl) err(400, 'respondent_url_same_as_duplicate', 'رابط الطلاب يجب أن يختلف عن رابط القالب.');
  if (respondentUrl) {
    const ru = new URL(respondentUrl);
    if ((ru.hostname.toLowerCase() === 'docs.google.com' && /(?:\/edit(?:[/?#]|$)|\/copy(?:[/?#]|$))/i.test(ru.pathname))
      || /(?:designpage|subpage=design|origin=neoportalpage|duplicatetemplate)/i.test(respondentUrl)) {
      err(400, 'respondent_url_is_edit_link', 'رابط استجابة الطلاب لا يجوز أن يكون رابط تحرير أو تصميم أو نسخ للمعلم؛ استخدم رابط المستجيب فقط (viewform أو ResponsePage).');
    }
  }
  const linkStatus = String(body.linkStatus ?? body.link_status ?? 'unverified').trim() || 'unverified';
  if (!ALLOWED_LINK_STATUSES.has(linkStatus)) err(400, 'invalid_link_status', 'حالة الرابط غير صالحة.');
  const rawVer = Number(body.lastVerifiedAt ?? body.last_verified_at);
  const lastVerifiedAt = Number.isFinite(rawVer) && rawVer > 0 ? Math.trunc(rawVer) : (linkStatus === 'verified' ? ts : null);
  const rawVis = body.visibility ?? (actor.schoolId ? 'school' : 'private');
  if (!ALLOWED_VISIBILITIES.has(rawVis)) err(400, 'invalid_visibility', 'نطاق الظهور يجب أن يكون private أو school أو community.');
  if (rawVis === 'school' && !actor.schoolId) err(403, 'school_scope_required', 'حفظ قالب على مستوى المدرسة يتطلب العمل ضمن مساحة مدرسة نشطة.');
  const rawQuestionMap = body.questionMap ?? body.question_map ?? [];
  if (hasForbiddenPiiKeys(rawQuestionMap)) err(422, 'student_data_forbidden', 'لا يجوز تضمين بيانات طلاب أو درجات أو تسليمات داخل قالب Microsoft Forms.');
  const subject = body.subject ? clip(body.subject, 80) : null, grade = body.grade ? clip(body.grade, 80) : null;
  const questionMap = normalizeQuestionMapInput(rawQuestionMap);
  const hasMeta = provider !== 'microsoft_forms' || respondentUrl || lastVerifiedAt !== null || linkStatus !== 'unverified';
  const questionMapJson = JSON.stringify(hasMeta ? { __meta: { provider, respondentUrl, lastVerifiedAt, linkStatus }, items: questionMap } : questionMap);
  if (questionMapJson.length > 120000) err(413, 'question_map_too_large', 'حجم خريطة الأسئلة يتجاوز الحد المسموح (120 كيلوبايت).');

  const reviewStatus = rawVis === 'school' ? 'published' : (rawVis === 'community' ? (actor.admin ? (['published', 'pending_review', 'flagged'].includes(String(body.reviewStatus || '')) ? String(body.reviewStatus) : 'published') : 'pending_review') : 'draft');
  const existing = typeof body.id === 'string' && body.id.trim()
    ? await db.prepare('SELECT id, owner_id, visibility, version FROM wisaa_forms_templates WHERE id=? AND scope_id=?').bind(body.id.trim(), actor.scopeId).first()
    : null;
  if (existing && (existing.visibility === 'private' ? existing.owner_id !== actor.teacherId : (existing.owner_id !== actor.teacherId && actor.role !== 'director'))) {
    err(403, 'not_template_owner', 'لا تملك صلاحية تعديل قالب أنشأه معلم آخر.');
  }
  const id = existing ? existing.id : newId('ftpl'), version = existing ? (Number(existing.version) || 1) + 1 : 1;
  if (existing) {
    await db.prepare('UPDATE wisaa_forms_templates SET title=?, subject=?, grade=?, duplicate_url=?, visibility=?, review_status=?, question_map_json=?, version=?, updated_at=? WHERE id=? AND scope_id=?')
      .bind(title, subject, grade, duplicateUrl, rawVis, reviewStatus, questionMapJson, version, ts, id, actor.scopeId).run();
  } else {
    await db.prepare('INSERT INTO wisaa_forms_templates (id, scope_id, owner_id, title, subject, grade, duplicate_url, visibility, review_status, question_map_json, version, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id, actor.scopeId, actor.teacherId, title, subject, grade, duplicateUrl, rawVis, reviewStatus, questionMapJson, version, ts, ts).run();
  }
  const row = await db.prepare('SELECT * FROM wisaa_forms_templates WHERE id=? AND scope_id=?').bind(id, actor.scopeId).first();
  return { ...rowToFormsTemplate(row), updated: Boolean(existing), disclaimerAr: FORMS_TRANSFER_DISCLAIMER_AR };
}

export async function listFormsTemplates(db, actor, { subject, grade, visibility, reviewStatus, provider, limit = 100 } = {}) {
  const where = [`((scope_id=? AND (visibility<>'private' OR owner_id=?)) OR (visibility='community' AND review_status ${actor.admin ? "IN ('published','pending_review','flagged')" : "='published'"}))`];
  const values = [actor.scopeId, actor.teacherId];
  const effSubject = clip(subject, 80), effGrade = clip(grade, 80);
  if (effSubject) { where.push('subject=?'); values.push(effSubject); }
  if (effGrade) { where.push('grade=?'); values.push(effGrade); }
  if (visibility && ALLOWED_VISIBILITIES.has(visibility)) { where.push('visibility=?'); values.push(visibility); }
  if (actor.admin && reviewStatus && ['draft', 'pending_review', 'published', 'flagged'].includes(String(reviewStatus))) { where.push('review_status=?'); values.push(String(reviewStatus)); }
  values.push(Math.max(1, Math.min(200, Number(limit) || 100)));
  const { results } = await db.prepare(`SELECT * FROM wisaa_forms_templates WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT ?`).bind(...values).all();
  const list = (results || []).map(rowToFormsTemplate);
  return (provider === 'microsoft_forms' || provider === 'google_forms') ? list.filter(t => t.provider === provider) : list;
}

export async function moderateFormsTemplate(db, actor, templateId, { reviewStatus } = {}, now = Date.now()) {
  if (!actor?.admin) err(403, 'platform_admin_required', 'مراجعة قوالب المجتمع محصورة بمشرف المنصة فقط.');
  const id = clip(templateId, 80), target = String(reviewStatus || '').trim();
  if (!id) err(400, 'template_id_required', 'معرّف القالب مطلوب.');
  if (!['published', 'pending_review', 'flagged'].includes(target)) err(400, 'invalid_review_status', 'حالة المراجعة يجب أن تكون published أو pending_review أو flagged.');
  const row = await db.prepare("SELECT * FROM wisaa_forms_templates WHERE id=? AND visibility='community'").bind(id).first();
  if (!row) err(404, 'forms_template_not_found', 'قالب المجتمع غير موجود.');
  await db.prepare("UPDATE wisaa_forms_templates SET review_status=?, updated_at=? WHERE id=? AND visibility='community'").bind(target, safeNow(now), id).run();
  return rowToFormsTemplate(await db.prepare('SELECT * FROM wisaa_forms_templates WHERE id=?').bind(id).first());
}

// Standard Microsoft Forms metadata headers (English & Arabic) excluded from question drift comparison.
const FORMS_METADATA_HEADERS = new Set('id|start time|completion time|email|email address|username|name|last modified time|timestamp|score|response id|total points|quiz feedback|language|المعرف|معرف|معرف الاستجابه|الطابع الزمني|النتيجه|وقت البدء|وقت الاكمال|البريد الالكتروني|عنوان البريد الالكتروني|الاسم|اسم الطالب|اسم الطالبه|وقت التعديل الاخير|اجمالي النقاط|مجموع النقاط|الدرجه الكليه|ملاحظات الاختبار|اللغه'.split('|'));

const FORMS_AUXILIARY_PREFIX_RE = /^(?:points|feedback|grade|نقاط|النقاط|ملاحظات|تعليقات)\s*[-–—:]\s*/i;
const BIDI_MARKS_RE = /[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

function strictNormalizeHeader(h) {
  return normalizeArabicDigits(String(h ?? '').replace(BIDI_MARKS_RE, ''))
    .trim()
    .replace(/^\d+[\.\)\-:]\s*/, '')
    .replace(/\s+/g, ' ');
}

function fuzzyNormalizeHeader(h) {
  return normalizeArabicName(strictNormalizeHeader(h))
    .replace(/[؟?!.,،؛:()\[\]«»"'\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isMetadataOrAuxHeader(rawHeader) {
  const cleaned = String(rawHeader ?? '').replace(BIDI_MARKS_RE, '').trim();
  if (!cleaned) return true;
  if (FORMS_AUXILIARY_PREFIX_RE.test(cleaned)) return true;
  const lower = cleaned.toLowerCase().replace(/\s+/g, ' ');
  if (FORMS_METADATA_HEADERS.has(lower)) return true;
  if (FORMS_METADATA_HEADERS.has(normalizeArabicName(cleaned))) return true;
  return false;
}

function precomputedTokenSimilarity(a, b) {
  if (!a.fuzzy || !b.fuzzy) return 0;
  if (a.fuzzy === b.fuzzy) return 0.99;
  if (!a.tokens.size || !b.tokens.size) return 0;
  let intersect = 0;
  const [smaller, larger] = a.tokens.size <= b.tokens.size ? [a.tokens, b.tokens] : [b.tokens, a.tokens];
  for (const tok of smaller) if (larger.has(tok)) intersect += 1;
  const union = a.tokens.size + b.tokens.size - intersect;
  const jaccard = union > 0 ? intersect / union : 0;
  const containment = (a.fuzzy.includes(b.fuzzy) || b.fuzzy.includes(a.fuzzy))
    ? Math.min(a.fuzzy.length, b.fuzzy.length) / Math.max(a.fuzzy.length, b.fuzzy.length)
    : 0;
  return Math.round(Math.max(jaccard, containment) * 100) / 100;
}

const MAX_DRIFT_ITEMS = 200;

/**
 * Compares a saved Microsoft Forms template's `questionMap` against the headers of an imported
 * Microsoft Forms Excel results sheet. Explicitly flags added, removed, renamed, reordered, and
 * duplicate question headers so skills analysis is NEVER misaligned silently.
 */
export function detectFormsMapDrift(templateQuestionMap, importedFormsHeaders, options = {}) {
  const rawMap = Array.isArray(templateQuestionMap)
    ? templateQuestionMap
    : (isPlainObject(templateQuestionMap) && Array.isArray(templateQuestionMap.questionMap) ? templateQuestionMap.questionMap : []);
  const rawHeaders = Array.isArray(importedFormsHeaders) ? importedFormsHeaders : [];
  if (rawMap.length > MAX_DRIFT_ITEMS || rawHeaders.length > MAX_DRIFT_ITEMS) {
    throw new WisaaError(422, 'forms_drift_input_too_large', `الحد الأقصى لفحص انجراف الأعمدة هو ${MAX_DRIFT_ITEMS} عنصرًا في كل قائمة.`);
  }
  const opts = isPlainObject(options) ? options : {};
  const expectedVersion = opts.expectedVersion ? String(opts.expectedVersion).trim() : null;
  const importedVersion = opts.importedVersion ? String(opts.importedVersion).trim() : null;
  const versionDrift = Boolean(expectedVersion && importedVersion && expectedVersion !== importedVersion);

  const mkToks = h => { const fuzzy = fuzzyNormalizeHeader(h); return { strictKey: strictNormalizeHeader(h), fuzzy, tokens: new Set(fuzzy ? fuzzy.split(' ').filter(Boolean) : []) }; };
  const expected = rawMap.map((item, idx) => {
    const expectedHeader = String(item?.formsHeader ?? item?.header ?? item?.stem ?? '').trim();
    return {
      expectedPosition: idx, formsIndex: Number(item?.formsIndex) || (idx + 1), expectedHeader, ...mkToks(expectedHeader),
      questionId: item?.questionId || item?.id || `q_${idx + 1}`, subQuestionId: item?.subQuestionId || null,
      skillId: item?.skillId || null, version: String(item?.version || '1.0'),
      options: Array.isArray(item?.options) ? item.options.map(o => (typeof o === 'string' ? o.trim() : String(o?.text ?? '').trim())).filter(Boolean) : [],
    };
  }).filter(e => e.strictKey);

  const ignoredMetadataHeaders = [], importedCols = [];
  rawHeaders.forEach((raw, columnIndex) => {
    const header = String(raw ?? '').replace(BIDI_MARKS_RE, '').trim();
    if (!header) return;
    if (isMetadataOrAuxHeader(header)) return void ignoredMetadataHeaders.push({ columnIndex, header });
    importedCols.push({ columnIndex, questionPosition: importedCols.length, importedHeader: header, ...mkToks(header) });
  });

  // Detect duplicate imported question headers (prevents ambiguous column binding)
  const importedByStrict = new Map();
  for (const col of importedCols) {
    if (!importedByStrict.has(col.strictKey)) importedByStrict.set(col.strictKey, []);
    importedByStrict.get(col.strictKey).push(col);
  }
  const duplicateHeaders = [];
  for (const [key, cols] of importedByStrict.entries()) {
    if (cols.length > 1) {
      duplicateHeaders.push({
        header: cols[0].importedHeader,
        strictKey: key,
        columnIndices: cols.map(c => c.columnIndex),
        messageAr: `عنوان السؤال «${cols[0].importedHeader}» مكرر في ${cols.length} أعمدة؛ يلزم فض الالتباس يدويًا قبل تحليل المهارات.`,
      });
    }
  }

  const matched = [];
  const reordered = [];
  const usedImportedPositions = new Set();
  const unmatchedExpected = [];

  const expBase = e => ({ formsIndex: e.formsIndex, expectedHeader: e.expectedHeader, questionId: e.questionId, subQuestionId: e.subQuestionId, skillId: e.skillId, version: e.version });
  // Pass 1: Strict normalized exact header match (1:1 consumption so duplicates don't double-bind)
  for (const exp of expected) {
    const candidates = (importedByStrict.get(exp.strictKey) || []).filter(c => !usedImportedPositions.has(c.questionPosition));
    if (candidates.length === 1) {
      const hit = candidates[0], isReordered = hit.questionPosition !== exp.expectedPosition;
      usedImportedPositions.add(hit.questionPosition);
      const entry = { ...expBase(exp), expectedPosition: exp.expectedPosition, actualPosition: hit.questionPosition, columnIndex: hit.columnIndex, importedHeader: hit.importedHeader, reordered: isReordered };
      matched.push(entry);
      if (isReordered) reordered.push({ ...entry, messageAr: `تغيّر ترتيب السؤال #${exp.formsIndex} «${exp.expectedHeader}» (من الموضع ${exp.expectedPosition + 1} إلى ${hit.questionPosition + 1}).` });
    } else unmatchedExpected.push(exp);
  }

  const unmatchedImported = importedCols.filter(c => !usedImportedPositions.has(c.questionPosition));
  const pairCandidates = [];
  for (const exp of unmatchedExpected) {
    for (const imp of unmatchedImported) {
      const sim = precomputedTokenSimilarity(exp, imp), samePosBonus = exp.expectedPosition === imp.questionPosition ? 0.08 : 0;
      if (sim >= 0.45 || (exp.expectedPosition === imp.questionPosition && sim >= 0.35)) pairCandidates.push({ exp, imp, similarity: sim, rank: sim + samePosBonus });
    }
  }
  pairCandidates.sort((a, b) => b.rank - a.rank);

  const renamed = [], pairedExpPos = new Set(), pairedImpPos = new Set();
  for (const c of pairCandidates) {
    if (pairedExpPos.has(c.exp.expectedPosition) || pairedImpPos.has(c.imp.questionPosition)) continue;
    pairedExpPos.add(c.exp.expectedPosition); pairedImpPos.add(c.imp.questionPosition);
    renamed.push({ ...expBase(c.exp), columnIndex: c.imp.columnIndex, importedHeader: c.imp.importedHeader, similarity: c.similarity, messageAr: `تعدّلت صياغة السؤال #${c.exp.formsIndex} من «${c.exp.expectedHeader}» إلى «${c.imp.importedHeader}»؛ تحقق من بقاء المهارة ومفتاح الإجابة صالحين قبل التحليل.` });
  }

  const removed = unmatchedExpected.filter(e => !pairedExpPos.has(e.expectedPosition)).map(e => ({ ...expBase(e), messageAr: `السؤال #${e.formsIndex} «${e.expectedHeader}» محذوف أو غير موجود في ملف نتائج Forms المستورد.` }));
  const added = unmatchedImported.filter(im => !pairedImpPos.has(im.questionPosition)).map(im => ({ columnIndex: im.columnIndex, importedHeader: im.importedHeader, messageAr: `عمود سؤال جديد غير مسجل في خريطة القالب: «${im.importedHeader}»؛ اربطه بمهارة ومفتاح إجابة قبل التحليل.` }));

  // Optional ID drift & option-order/option-text change checks
  const idDrift = [];
  const optionOrderChanged = [];
  const optionTextDrifted = [];
  const impIds = isPlainObject(opts.importedQuestionIds) ? opts.importedQuestionIds : null;
  const impOpts = isPlainObject(opts.importedOptions) ? opts.importedOptions : null;
  const expByQid = new Map(expected.map(e => [e.questionId, e]));

  for (const m of matched) {
    if (impIds) {
      const seenId = impIds[m.importedHeader] ?? impIds[m.expectedHeader] ?? impIds[String(m.columnIndex)] ?? null;
      if (seenId && String(seenId).trim() !== String(m.questionId)) {
        idDrift.push({
          formsIndex: m.formsIndex,
          expectedQuestionId: m.questionId,
          importedQuestionId: String(seenId).trim(),
          header: m.importedHeader,
          messageAr: `انحراف معرّف السؤال #${m.formsIndex}: المتوقع (${m.questionId}) والمستورد (${String(seenId).trim()}) — يلزم مراجعة الربط قبل التحليل.`,
        });
      }
    }
    if (impOpts) {
      const expItem = expByQid.get(m.questionId);
      const rawObs = impOpts[m.questionId] ?? impOpts[m.importedHeader] ?? impOpts[m.expectedHeader] ?? null;
      if (expItem?.options?.length && Array.isArray(rawObs)) {
        const expNorm = expItem.options.map(strictNormalizeHeader);
        const obsNorm = rawObs.map(o => strictNormalizeHeader(typeof o === 'string' ? o : (o?.text ?? '')));
        const sameOrder = expNorm.length === obsNorm.length && expNorm.every((v, idx) => v === obsNorm[idx]);
        if (!sameOrder) {
          const sameSet = expNorm.length === obsNorm.length && [...expNorm].sort().every((v, idx) => v === [...obsNorm].sort()[idx]);
          const oBase = { formsIndex: m.formsIndex, questionId: m.questionId, expectedOptions: expItem.options, importedOptions: rawObs.map(o => (typeof o === 'string' ? o : String(o?.text ?? ''))) };
          if (sameSet) optionOrderChanged.push({ ...oBase, messageAr: `تغيّر ترتيب خيارات السؤال #${m.formsIndex} (${m.questionId})؛ يُطابَق الحل بنص/معرّف الخيار لا بترتيبه الموضعي.` });
          else optionTextDrifted.push({ ...oBase, messageAr: `تعدّلت نصوص أو عدد خيارات السؤال #${m.formsIndex} (${m.questionId})؛ أُوقف الربط الآلي للمفتاح والمهارة حتى المراجعة.` });
        }
      }
    }
  }

  const hasDrift = removed.length > 0 || added.length > 0 || renamed.length > 0 || duplicateHeaders.length > 0 || idDrift.length > 0 || optionTextDrifted.length > 0 || versionDrift;
  const safeForAutoSkillAnalysis = !hasDrift && expected.length > 0 && matched.length === expected.length;

  let status = 'aligned';
  let summaryAr = `تطابقت جميع الأسئلة (${matched.length}) بين خريطة القالب وملف نتائج Microsoft Forms دون انحراف.`;
  if (!expected.length) {
    status = 'empty_template_map';
    summaryAr = 'خريطة القالب فارغة؛ لا يمكن التحقق من تطابق الأعمدة لتحليل المهارات.';
  } else if (versionDrift) {
    status = 'version_mismatch_blocked';
    summaryAr = `تعارض إصدار الاختبار بين خريطة القالب (${expectedVersion}) وملف النتائج (${importedVersion}) — مُنع إسناد ردود إصدار قديم إلى الإصدار الجديد.`;
  } else if (hasDrift) {
    status = 'drift_detected_review_required';
    summaryAr = `تم رصد انحراف في خريطة أسئلة Forms (محذوف: ${removed.length}، مضاف: ${added.length}، معدّل الصياغة: ${renamed.length}، مكرر: ${duplicateHeaders.length}${idDrift.length ? `، انحراف معرّف: ${idDrift.length}` : ''}${optionTextDrifted.length ? `، تعديل خيارات: ${optionTextDrifted.length}` : ''}) — أُوقف الربط الآلي للمهارات حتى مراجعة المعلم.`;
  } else if (reordered.length || optionOrderChanged.length) {
    status = 'matched_with_reorder';
    summaryAr = `تطابقت جميع الأسئلة (${matched.length}) مع تغيّر ترتيب ${reordered.length} سؤالًا و${optionOrderChanged.length} قائمة خيارات؛ يُربط كل عمود وخيار بمعرّفه ونصه دون انحراف.`;
  }

  return {
    hasDrift,
    safeForAutoSkillAnalysis,
    status,
    summaryAr,
    versionDrift,
    expectedVersion,
    importedVersion,
    expectedCount: expected.length,
    importedQuestionHeaderCount: importedCols.length,
    ignoredMetadataHeaders,
    matched,
    renamed,
    removed,
    added,
    reordered,
    duplicateHeaders,
    idDrift,
    optionOrderChanged,
    optionTextDrifted,
  };
}

export { DOCX_MIME };
