// Microsoft Forms Honest Bridge: Quick-Import .docx + Immutable Question-Map Interchange
// Manifest, Validated Duplicatable Template Registry, and Excel Results Header Drift Detector.
// Pure ESM (Cloudflare Workers + Node 22+, zero node: imports).
//
// HONESTY CONTRACT: This module provides file-based Microsoft Forms Quick Import (.docx) and
// browser-assisted transfer + template link storage ONLY. It does NOT claim or invoke any
// undocumented Microsoft Graph quiz-creation API.

import { WisaaError, newId, readJson } from './wisaa-http.mjs';
import { QUESTION_TYPES } from './content-engine.mjs';
import { buildArabicDocx, createDocxMediaRegistry, docxParagraph, printImageDrawing, parseLogoDataUrl, DOCX_MIME } from './docx-export.mjs';
import { projectPrintMedia, walkPrintItems } from './exam-media-contract.mjs';
import { normalizeArabicName, normalizeArabicDigits } from './analytics-engine.mjs';

export const FORMS_TRANSFER_DISCLAIMER_AR =
  'هذا التصدير يعتمد على الاستيراد السريع عبر ملف Word (Microsoft Forms Quick Import) أو النقل بمساعدة المتصفح فقط، وليس اتصالًا بواجهة Microsoft Graph غير الموثقة لإنشاء الاختبارات آليًا. هذه حزمة جاهزة للاستيراد وليست نموذجًا حيًا متحققًا منه.';

export const FORMS_EXTERNAL_PENDING_STATUS = 'EXTERNAL/PENDING (EXT-02)';

const W_ONLINE = 'استخدم اختبار وِساع الإلكتروني', W_A4 = `${W_ONLINE} أو ورقة A4 مكملة ل`, W_MAP = ' مع جدول ربط الدرجات.';
const EQUIVALENT_FALLBACK_AR = Object.freeze({
  matching: `${W_ONLINE} الكامل أو ورقة مكملة للتوصيل مع جدول ربط الدرجات، أو حوّله يدويًا إلى أسئلة اختيار من متعدد منفصلة.`,
  classification: `${W_ONLINE} الكامل أو ورقة مكملة للتصنيف مع جدول ربط الدرجات، أو قسّمه يدويًا إلى بنود اختيار منفصلة.`,
  listening: `${W_ONLINE} (يدعم الصوت بحد تشغيل محدد دون كشف النص) أو أرفق رابطًا صوتيًا مأذونًا مع ورقة مكملة.`,
  branching_story: `${W_ONLINE} الكامل (تفاعلي رقمي فقط) أو استبدله بسؤال فهم قرائي بأسئلة متدرجة بعد موافقة المعلم.`,
  word_image_match: `${W_ONLINE} أو ورقة مكملة مصورة مع جدول ربط الدرجات؛ أو أرفق الصور يدويًا داخل Forms.`,
  image_completion: `${W_ONLINE} أو ورقة مكملة مصورة؛ أو أرفق الصورة يدويًا كسؤال نص قصير داخل Forms.`,
  image_labeling: `${W_A4}تسمية الأجزاء${W_MAP}`,
  color_quantity: `${W_A4}تلوين المقدار${W_MAP}`,
  image_sequence: `${W_A4}ترتيب الصور${W_MAP}`,
  letter_tracing: `${W_A4}تتبع الحروف مع رصد المعلم.`,
  numeric: `تحقق من السماحية العددية ووحدة القياس داخل Forms أو ${W_ONLINE} للتصحيح الرقمي الدقيق.`,
  counting: 'أرفق صورة العدّ يدويًا داخل Forms بعد الاستيراد وتأكد من قبول الإجابة العددية.',
  reading_comprehension: 'تحقق من تجميع النص القرائي والأسئلة التابعة له داخل قسم واحد في Forms.',
  word_order: 'حوّل السؤال يدويًا إلى نوع Ranking (ترتيب) داخل Forms وتحقق من الترتيب المرجعي.',
  sentence_order: 'حوّل السؤال يدويًا إلى نوع Ranking (ترتيب) داخل Forms وتحقق من الترتيب المرجعي.',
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
// Application limits shared by export, stored snapshots and result matching.
// They are not a claim about a provider's current plan or product limits.
export const FORMS_INTERCHANGE_LIMITS = Object.freeze({items: 200, mapBytes: 512 * 1024, stemChars: 12000, optionChars: 6000, passageChars: 60000});
const ALLOWED_LINK_STATUSES = new Set(['verified', 'unverified', 'expired', 'auth_required']);
const ALLOWED_VISIBILITIES = new Set(['private', 'school', 'community']);
const OPTION_LETTERS_AR = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'];

const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const safeNow = now => (Number.isFinite(Number(now)) && Number(now) > 0 ? Math.trunc(Number(now)) : Date.now());
const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

function formsText(value, limit, label = 'النص') {
  const text = String(value ?? '').trim();
  if (text.length > limit) throw new WisaaError(422, 'forms_text_too_long', `${label} يتجاوز ${limit} محرفًا. اختصره أو قسّمه صراحةً؛ لم يُقتطع أي نص.`, {actualLength: text.length, limit});
  return text;
}

function enforceMapBytes(value) {
  if (new TextEncoder().encode(JSON.stringify(value)).byteLength > FORMS_INTERCHANGE_LIMITS.mapBytes) {
    throw new WisaaError(413, 'question_map_too_large', 'خريطة الأسئلة أكبر من 512KiB. قسّم الاختبار إلى قوالب أصغر؛ لم تُحذف أي بنود.');
  }
}

function questionSnapshotFingerprint(entry) {
  return 'fqs2_' + hashForms64(JSON.stringify([entry.questionId, entry.subQuestionId || null, entry.type, entry.formsHeader, entry.options ?? null, entry.answerKey ?? null, entry.answerKeyText ?? null, entry.points, entry.version, entry.acceptedAnswers ?? null, entry.unit ?? null, entry.tolerance ?? null, entry.rubric ?? null]));
}

function contentReviewReasons(question) {
  const options = Array.isArray(question.options) ? question.options : [];
  const texts = [question.stem, question.passage, ...options.map(o => typeof o === 'object' ? o?.text : o)].map(v => String(v ?? ''));
  const reasons = [];
  if (texts.some(t => /[∫∑∏∂∞]|\\(?:frac|sqrt|sum|prod|int|lim|begin)\b|\b(?:lim|matrix|integral|det)\b|[⁰¹²³⁴⁵⁶⁷⁸⁹]|\^\([^)]*\)|sqrt\(/i.test(t))) reasons.push('يحتوي السؤال على معادلة أو رموز مركبة؛ احتُفظ بالنص كاملًا، ويجب مراجعة عرضه وإجابته داخل Forms بعد الاستيراد.');
  if (texts.some(t => /\|[^\n]*\||\t/.test(t))) reasons.push('يتضمن النص ترتيبًا جدوليًا؛ راجع الصفوف والأعمدة داخل Forms ولا تعتمد تحويلها تلقائيًا.');
  if (String(question.stem || '').length > 800 || options.some(o => String(typeof o === 'object' ? o?.text ?? '' : o).length > 300)) reasons.push('السؤال أو خياراته طويلة؛ نُقلت كاملة إلى Word والخريطة، وتحتاج مراجعة اكتمالها داخل Forms.');
  return reasons;
}

// Never copy artwork, external URLs or teacher-only fields into the JSON map.
// A packet reconstructed from JSON must be regenerated with its real pictures.
const supplementArtwork = new WeakMap();
function attachSupplementArtwork(question, spec) {
  const images = [];
  let missing = false;
  walkPrintItems([question], (item, path) => {
    const part = path.split('.');
    const kind = part.at(-2), position = part.at(-1);
    const required = (kind === 'items' && ['image_sequence','word_image_match'].includes(question.type))
      || (item === question && ['image_labeling','image_completion','color_quantity'].includes(question.type));
    if (!required && !item.img && !item.svg && !item.media) return;
    try {
      const image = projectPrintMedia(item);
      if (!image) {
        if (required || item.media?.url) missing = true;
        return;
      }
      // No lookup or linked resources. SVG is already checked by the shared
      // print boundary; also limit this student handout to inert geometry.
      if ((image.src && !image.src.startsWith('data:image/'))
          || (image.svg && (/<(?!\/?(?:svg|g|line|circle|ellipse|rect|path|polygon|polyline|text|tspan)(?=[\s/>]))/i.test(image.svg)
          || /(?:\bstyle\s*=|url\s*\(|href\s*=|<!--|&#)/i.test(image.svg)))) {
        missing = true;
        return;
      }
      const label = ({items:'العنصر', targets:'المطابقة',categories:'الفئة', options:'الخيار'})[kind];
      const ref = part.length > 2 && /^\d+$/.test(part[1]) ? 'الفقرة ' + part[1] + ' · ' : '';
      image.alt = ref + (label ? label + ' ' + position : 'شكل السؤال');
      images.push(image);
    } catch (err) {
      if (!(err instanceof WisaaError)) throw err;
      missing = true;
    }
  });
  if (missing) spec.imageUnavailable = true;
  if (images.length) {
    spec.imageCount = images.length;
    supplementArtwork.set(spec, images);
  }
}

function hasFormsTransferMedia(question) {
  const pending = [question], seen = new Set();
  while (pending.length) {
    const node = pending.pop();
    if (!isPlainObject(node) || seen.has(node)) continue;
    seen.add(node);
    if (node.img || node.svg || (node.media && (node.media.src || node.media.url || node.media.svg))) return true;
    for (const field of ['options', 'items', 'targets', 'categories', 'subQuestions']) {
      if (Array.isArray(node[field])) for (const child of node[field]) pending.push(child);
    }
  }
  return false;
}

function safeJsonParse(str, fallback = null) {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function normalizeOptionsList(options, type) {
  if (Array.isArray(options) && options.length) {
    if (options.length > 100) throw new WisaaError(422, 'forms_options_too_many', 'السؤال يتجاوز 100 خيار. قسّمه قبل التصدير؛ لم تُحذف خيارات.');
    return options.map((o, idx) => (typeof o === 'string' || typeof o === 'number'
      ? { id: `opt_${idx + 1}`, text: formsText(o, FORMS_INTERCHANGE_LIMITS.optionChars, 'نص الخيار') }
      : { id: formsText(o?.id || `opt_${idx + 1}`, 120, 'معرّف الخيار'), text: formsText(o?.text, FORMS_INTERCHANGE_LIMITS.optionChars, 'نص الخيار') }));
  }
  if (type === 'true_false') {
    return [{ id: 'opt_1', text: 'صواب' }, { id: 'opt_2', text: 'خطأ' }];
  }
  return [];
}

function resolveAnswerKeyText(q, normalizedOptions) {
  const key = q?.answerKey;
  if (key === null || key === undefined || key === '') return null;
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

function extractQuestionsInput(assessmentOrQuestions, formCode) {
  if (Array.isArray(assessmentOrQuestions)) {
    return { questions: assessmentOrQuestions, assessmentId: null, formCode: /^(?:FORM-)?[أبجد]$/.test(formCode) ? formCode : null, title: '' };
  }
  if (isPlainObject(assessmentOrQuestions)) {
    if (Array.isArray(assessmentOrQuestions.forms) && assessmentOrQuestions.forms.length) {
      const targetForm = formCode
        ? assessmentOrQuestions.forms.find(f => f.formCode === formCode || f.formId === formCode)
        : assessmentOrQuestions.forms[0];
      if (!targetForm) {
        throw new WisaaError(404, 'form_not_found', `النموذج المطلوب (${formCode}) غير موجود في الاختبار.`);
      }
      return {
        questions: Array.isArray(targetForm.items) ? targetForm.items : [],
        assessmentId: assessmentOrQuestions.assessmentId || assessmentOrQuestions.id || null,
        formCode: targetForm.formCode || null,
        title: assessmentOrQuestions.title || '',
      };
    }
    if (Array.isArray(assessmentOrQuestions.items)) {
      return {
        questions: assessmentOrQuestions.items,
        assessmentId: assessmentOrQuestions.assessmentId || assessmentOrQuestions.id || null,
        formCode: assessmentOrQuestions.formCode || null,
        title: assessmentOrQuestions.title || assessmentOrQuestions.labelAr || '',
      };
    }
    if (Array.isArray(assessmentOrQuestions.questions)) {
      return {
        questions: assessmentOrQuestions.questions,
        assessmentId: assessmentOrQuestions.assessmentId || assessmentOrQuestions.id || null,
        formCode: assessmentOrQuestions.formCode || null,
        title: assessmentOrQuestions.title || '',
      };
    }
  }
  throw new WisaaError(400, 'invalid_questions_input', 'مرر قائمة أسئلة أو اختبارًا صالحًا لبناء حزمة Microsoft Forms.');
}

// Five 82,000-byte images occupy 546,680 base64 characters before metadata.
// Cap streamed bytes first. Only validated question/choice rasters receive
// extra space, leaving the old budget for text, keys and other fields.
export async function readFormsExportRequest(request,assignment=false) {
  const body = await readJson(request, 1024 * 1024);
  const {questions} = assignment ? {questions:Array.isArray(body.questions)?body.questions:[]} :
    extractQuestionsInput(body.assessment || body.questions || body, body.formCode || '');
  let bytes;
  try { bytes = new TextEncoder().encode(JSON.stringify(body)).byteLength; }
  catch { throw new WisaaError(400, 'invalid_json', 'تعذّر قراءة بنية طلب التصدير.'); }
  walkPrintItems(questions, (item, at) => {
    const src = item.media?.src || item.img;
    if (typeof src !== 'string' || !/^data:image\/(png|jpeg);base64,/i.test(src)) return;
    const raster = parseLogoDataUrl(src);
    if (!raster) throw new WisaaError(422, 'forms_image_invalid', 'تعذّرت قراءة صورة البند ' + at + '. أعد إرفاق صورة PNG أو JPEG.');
    bytes -= 4 * Math.ceil(raster.bytes.byteLength / 3);
  });
  if (bytes > 512 * 1024) throw new WisaaError(413, 'payload_too_large', 'حجم بيانات النموذج دون الصور يتجاوز ٥١٢ كيلوبايت.');
  return body;
}

function formatQuestionLinesForQuickImport(formsIndex, { stem, formsType, options, items, unit, rubric }) {
  const lines = [];
  const headerStem = formsText(stem, FORMS_INTERCHANGE_LIMITS.stemChars, 'نص السؤال');
  const hint = formsType === 'ChoiceMulti'
    ? ' (اختر جميع الإجابات الصحيحة)'
    : (formsType === 'Ranking' ? ' (رتّب العناصر التالية بالترتيب الصحيح)' : '');
  lines.push(`${formsIndex}. ${headerStem}${hint}`);

  if ((formsType === 'Choice' || formsType === 'ChoiceMulti') && options.length) {
    options.forEach((opt, oi) => {
      lines.push(`${OPTION_LETTERS_AR[oi] || (oi + 1)}. ${formsText(opt.text, FORMS_INTERCHANGE_LIMITS.optionChars, 'نص الخيار')}`);
    });
  } else if (formsType === 'Ranking' && Array.isArray(items) && items.length) {
    items.forEach((it, idx) => {
      const txt = typeof it === 'string' ? it : (it?.text || it?.id || '');
      if (txt) lines.push(`${OPTION_LETTERS_AR[idx] || (idx + 1)}. ${formsText(txt, FORMS_INTERCHANGE_LIMITS.optionChars, 'عنصر الترتيب')}`);
    });
  } else if (formsType === 'LongText') {
    if (Array.isArray(rubric) && rubric.length) {
      const criteriaSummary = rubric.map(r => `${r.criterion || r.name || 'معيار'} (${Number(r.max || 0)})`).join('، ');
      lines.push(`معايير التقييم: ${criteriaSummary}`);
    }
    lines.push('الإجابة المطوّلة: ____________________________________________________________');
  } else {
    lines.push(unit ? `الإجابة (بالوحدة: ${formsText(unit, 120, 'وحدة القياس')}): ____________________________` : 'الإجابة: ____________________________');
  }

  return lines;
}

/**
 * Converts a Wisa'a assessment or question list into an honest Microsoft Forms export bundle:
 *  - Categorizes every item using QUESTION_TYPES into `exportableDirect`, `convertedWithReview`,
 *    and `excludedWithNotice`.
 *  - Builds an immutable JSON interchange `manifest` + `questionMap` linking Forms question index
 *    to Wisa'a `questionId`, `skillId`, `version`, and `answerKey` for results matching + drift detection.
 *  - Builds a clean Microsoft Forms Quick-Import compatible Word `.docx` via `buildArabicDocx`.
 */
export function buildFormsInterchangePackage(assessmentOrQuestions, { title = '', subject = '', grade = '', formCode = '', issuedAt, teacherChoice = '', includeKey = true } = {}) {
  const wantKey = includeKey !== false;
  const extracted = extractQuestionsInput(assessmentOrQuestions, formCode);
  const questions = extracted.questions;
  if (!questions.length) {
    throw new WisaaError(422, 'questions_required', 'لا توجد أسئلة لتصديرها إلى Microsoft Forms.');
  }
  if (questions.length > FORMS_INTERCHANGE_LIMITS.items) {
    throw new WisaaError(422, 'forms_export_too_large', `عدد الأسئلة (${questions.length}) يتجاوز حد حزمة وساع (${FORMS_INTERCHANGE_LIMITS.items} بند).`);
  }

  const docTitle = clip(title || extracted.title, 180) || 'اختبار جاهز للاستيراد السريع في Microsoft Forms';
  const exportableDirect = [];
  const convertedWithReview = [];
  const excludedWithNotice = [];
  const questionMapEntries = [];
  const docxSections = [];
  let currentGeneralLines = [];
  let formsIndex = 0;
  let totalPoints = 0, directPoints = 0, convertedPoints = 0, excludedPoints = 0;
  const ptsOf = x => (Number.isFinite(Number(x?.points)) && Number(x.points) > 0 ? Number(x.points) : 1);
  const r2 = n => Math.round(n * 100) / 100;

  const flushGeneralLines = () => {
    if (currentGeneralLines.length) {
      // Let Word paginate paragraphs; an arbitrary 40-line chunk could insert
      // a section heading between a question and its remaining answer choices.
      docxSections.push({heading: docxSections.length === 0 ? 'الأسئلة القابلة للاستيراد السريع' : 'تابع الأسئلة', body: currentGeneralLines.join('\n'), literalText: true});
      currentGeneralLines = [];
    }
  };

  const pushMap = (idx, hdr, qid, subId, parentType, t, ft, sk, sks, ver, pts, srcQ, opts, rev, note) => {
    const record = {
      formsIndex: idx, formsHeader: hdr, questionId: qid, subQuestionId: subId, parentType,
      type: t, formsType: ft, skillId: sk, skills: Object.freeze([...sks]), version: ver, points: pts,
      answerKey: wantKey ? (srcQ.answerKey ?? null) : null,
      answerKeyText: wantKey ? resolveAnswerKeyText(srcQ, opts) : null,
      options: Object.freeze(opts.map(o => Object.freeze({ id: o.id, text: o.text }))),
      acceptedAnswers: wantKey && Array.isArray(srcQ.acceptedAnswers) ? [...srcQ.acceptedAnswers] : null,
      unit: srcQ.unit || null, tolerance: srcQ.tolerance ?? null,
      rubric: Array.isArray(srcQ.rubric) ? srcQ.rubric : null,
      reviewRequired: rev, conversionNoteAr: note,
      snapshotSchema: 'wisaa.forms-question-snapshot.v2',
    };
    const entry = Object.freeze({...record, snapshotFingerprint: questionSnapshotFingerprint(record)});
    questionMapEntries.push(entry);
    return entry;
  };

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (!isPlainObject(q)) continue;
    const qid = formsText(q.questionId || q.id || `q_${i + 1}`, 120, 'معرّف السؤال');
    const qtype = String(q.type || q.qtype || '');
    const version = formsText(q.questionVersion || q.version || '1.0', 80, 'إصدار السؤال');
    const skillId = q.skillId || (Array.isArray(q.skills) ? q.skills[0] : null) || null;
    const skills = Array.isArray(q.skills) && q.skills.length ? [...q.skills] : (skillId ? [skillId] : []);
    const typeMeta = TYPE_META_BY_ID.get(qtype);

    if (!typeMeta || typeMeta.supportsFormsExport !== true) {
      const exPts = ptsOf(q);
      totalPoints += exPts;
      excludedPoints += exPts;
      const studentSpec = {};
      attachSupplementArtwork(q,studentSpec);
      if (Array.isArray(q.items) && q.items.length) {
        studentSpec.items = q.items.map((it, idx) => (typeof it === 'string'
          ? { id: `i${idx + 1}`, text: formsText(it, FORMS_INTERCHANGE_LIMITS.optionChars, 'عنصر السؤال') }
          : { id: String(it?.id || `i${idx + 1}`), text: formsText(it?.text || (it?.media || it?.svg || it?.img ? 'الصورة ' + (idx + 1) : ''), FORMS_INTERCHANGE_LIMITS.optionChars, 'عنصر السؤال') }));
      }
      if (Array.isArray(q.targets) && q.targets.length) {
        studentSpec.targets = q.targets.map((tg, idx) => (typeof tg === 'string'
          ? { id: `t${idx + 1}`, text: formsText(tg, FORMS_INTERCHANGE_LIMITS.optionChars, 'عنصر المطابقة') }
          : { id: String(tg?.id || `t${idx + 1}`), text: formsText(tg?.text || (tg?.media || tg?.svg || tg?.img ? 'الصورة ' + (idx + 1) : ''), FORMS_INTERCHANGE_LIMITS.optionChars, 'عنصر المطابقة') }));
      }
      if (Array.isArray(q.labelBank) && q.labelBank.length) studentSpec.labelBank = q.labelBank.map(l => formsText(l, FORMS_INTERCHANGE_LIMITS.optionChars, 'التسمية')).filter(Boolean);
      if (Array.isArray(q.cells) && q.cells.length) studentSpec.cells = q.cells.map(c => formsText(c, FORMS_INTERCHANGE_LIMITS.optionChars, 'محتوى الخلية')).filter(Boolean);
      if (q.letter) studentSpec.letter = formsText(q.letter, 120, 'الحرف');
      if (q.strokeHint) studentSpec.strokeHint = formsText(q.strokeHint, FORMS_INTERCHANGE_LIMITS.stemChars, 'إرشاد التتبع');
      if (q.unit) studentSpec.unit = formsText(q.unit, 120, 'وحدة القياس');
      if (q.passage) studentSpec.passage = formsText(q.passage, FORMS_INTERCHANGE_LIMITS.passageChars, 'النص القرائي');
      if (q.audio && isPlainObject(q.audio)) {
        studentSpec.audio = { lang: clip(q.audio.lang, 24) || null, note: formsText(q.audio.note, FORMS_INTERCHANGE_LIMITS.stemChars, 'ملاحظة الصوت') || null };
      }
      if (Array.isArray(q.subQuestions) && q.subQuestions.length) {
        studentSpec.subQuestions = q.subQuestions.map((sq, sIdx) => ({
          id: String(sq?.id || `s${sIdx + 1}`),
          type: String(sq?.type || 'mcq'),
          stem: formsText(sq?.stem, FORMS_INTERCHANGE_LIMITS.stemChars, 'السؤال الفرعي'),
          points: ptsOf(sq),
          ...(Array.isArray(sq?.options) && sq.options.length ? {
            options: sq.options.map((o, oi) => ({ id: typeof o === 'object' ? (o.id || `opt_${oi + 1}`) : `opt_${oi + 1}`, text: formsText(typeof o === 'object' ? o.text : o, FORMS_INTERCHANGE_LIMITS.optionChars, 'نص الخيار') })),
          } : {}),
        }));
      }
      if (isPlainObject(q.nodes)) {
        const stKey = String(q.startNode || 'start');
        const stNode = q.nodes[stKey];
        if (stNode) {
          studentSpec.startScenario = formsText(stNode.text, FORMS_INTERCHANGE_LIMITS.stemChars, 'نص الموقف');
          if (Array.isArray(stNode.choices)) studentSpec.startChoices = stNode.choices.map(c => formsText(c?.label, FORMS_INTERCHANGE_LIMITS.optionChars, 'نص الخيار')).filter(Boolean);
        }
      }
      excludedWithNotice.push({
        sourceIndex: i + 1,
        questionId: qid,
        type: qtype || 'unknown',
        typeNameAr: typeMeta?.nameAr || 'نوع غير معروف',
        stem: formsText(q.stem, FORMS_INTERCHANGE_LIMITS.stemChars, 'نص السؤال'),
        points: exPts,
        skillId,
        version,
        reason: typeMeta ? 'unsupported_by_forms_quick_import' : 'unknown_question_type',
        conversionNoteAr: studentSpec.imageUnavailable ? 'لن تكتمل الورقة المكملة حتى ترفق صور السؤال مباشرة دون روابط.' : typeMeta?.formsConversionNote || 'نوع السؤال غير مدعوم في التصدير إلى Microsoft Forms ويُستبعد مع إشعار.',
        equivalentAlternativeAr: EQUIVALENT_FALLBACK_AR[qtype] || 'استخدم اختبار وِساع الإلكتروني الكامل أو ورقة مكملة مع جدول ربط وتصحيح.',
        ...(Object.keys(studentSpec).length ? { studentSpec } : {}),
      });
      continue;
    }

    // Quick Import does not embed these images; require the existing explicit
    // conversion review even when the image lives in SVG or a nested option.
    const hasUnembeddedMedia = hasFormsTransferMedia(q);
    const reviewReasons = contentReviewReasons(q);
    const needsReview = CONVERTED_WITH_REVIEW_TYPES.has(qtype) || hasUnembeddedMedia || reviewReasons.length > 0;
    if (qtype === 'numeric') reviewReasons.push('راجع السماحية العددية ووحدة القياس يدويًا في Forms لأن قيد الأرقام في Forms لا يتحقق من الوحدات العربية تلقائيًا.');
    if (qtype === 'counting') reviewReasons.push('أرفق صورة العدّ يدويًا داخل Forms وتحقق من قبول الإجابة العددية.');
    if (qtype === 'reading_comprehension') reviewReasons.push('فُكّك الفهم القرائي إلى نص مشترك وأسئلة مرقمة تابعة؛ تحقق من جمعها في قسم واحد داخل Forms.');
    if (qtype === 'word_order' || qtype === 'sentence_order') reviewReasons.push('تحقق من تحويل نوع السؤال إلى Ranking (ترتيب) داخل Forms بعد الاستيراد السريع.');
    if (hasUnembeddedMedia) reviewReasons.push('لا تُرفق صورة السؤال أو صور البدائل والعناصر في هذه الحزمة؛ أرفقها يدويًا داخل Forms ثم راجع السؤال قبل اعتماد الاختبار.');

    const reviewNoteAr = reviewReasons.length ? reviewReasons.join(' ') : typeMeta.formsConversionNote;

    if (qtype === 'reading_comprehension') {
      const unsupportedSub = (Array.isArray(q.subQuestions) ? q.subQuestions : []).find(sq => {
        const type = String(sq?.type || 'mcq');
        return TYPE_META_BY_ID.get(type)?.supportsFormsExport !== true || type === 'reading_comprehension';
      });
      if (unsupportedSub) {
        const type = String(unsupportedSub.type || 'mcq');
        throw new WisaaError(422, 'unsupported_forms_subquestion', `تعذر نقل الفقرة التابعة من نوع «${TYPE_META_BY_ID.get(type)?.nameAr || type}» إلى Forms دون فقد بنيتها. استخدم اختبار وِساع أو أعد صياغة الفقرة يدويًا؛ لم تُحوّل إلى سؤال نصي ولم تُنشأ حزمة التصدير.`, {questionId: qid, subQuestionId: String(unsupportedSub.id || ''), type});
      }
      flushGeneralLines();
      const subs = Array.isArray(q.subQuestions) && q.subQuestions.length
        ? q.subQuestions
        : [{ id: 'sub_1', type: 'short_answer', stem: q.stem, answerKey: q.answerKey, points: q.points ?? 1 }];
      const readingLines = [];
      if (q.stem) readingLines.push(formsText(q.stem, FORMS_INTERCHANGE_LIMITS.stemChars, 'نص السؤال'));
      if (q.passage) readingLines.push(`النص القرائي: ${formsText(q.passage, FORMS_INTERCHANGE_LIMITS.passageChars, 'النص القرائي')}`);

      const emittedIndices = [];
      let subPtsSum = 0;
      for (const sq of subs) {
        if (questionMapEntries.length >= FORMS_INTERCHANGE_LIMITS.items) {
          throw new WisaaError(422, 'forms_export_too_large', `إجمالي البنود بعد تفكيك الأسئلة يتجاوز ${FORMS_INTERCHANGE_LIMITS.items} بند. قسّم الاختبار قبل التصدير؛ لم تُحذف أي بنود.`);
        }
        const subType = String(sq.type || 'mcq');
        const subOpts = normalizeOptionsList(sq.options, subType);
        const subFormsType = inferFormsQuestionType(subType, subOpts);
        const sqPts = ptsOf(sq);
        subPtsSum += sqPts;
        formsIndex += 1;
        emittedIndices.push(formsIndex);

        const subStem = formsText(sq.stem, FORMS_INTERCHANGE_LIMITS.stemChars, 'السؤال الفرعي');
        readingLines.push(...formatQuestionLinesForQuickImport(formsIndex, {
          stem: subStem,
          formsType: subFormsType,
          options: subOpts,
          items: sq.items,
          unit: sq.unit,
          rubric: sq.rubric,
        }));

        const subSkillId = sq.skillId || skillId;
        const subSkills = Array.isArray(sq.skills) && sq.skills.length ? [...sq.skills] : (subSkillId ? [subSkillId] : skills);
        pushMap(formsIndex, subStem, qid, String(sq.id || `sub_${emittedIndices.length}`), 'reading_comprehension', subType, subFormsType, subSkillId, subSkills, version, sqPts, sq, subOpts, true, reviewNoteAr);
      }
      totalPoints += subPtsSum;
      convertedPoints += subPtsSum;

      docxSections.push({
        heading: `قسم الفهم القرائي (الأسئلة ${emittedIndices[0]}–${emittedIndices[emittedIndices.length - 1]})`,
        body: readingLines.join('\n'),
        literalText: true,
      });

      convertedWithReview.push({
        sourceIndex: i + 1,
        formsIndices: emittedIndices,
        questionId: qid,
        type: qtype,
        typeNameAr: typeMeta.nameAr,
        formsType: 'Section+SubQuestions',
        points: r2(subPtsSum),
        stem: formsText(q.stem, FORMS_INTERCHANGE_LIMITS.stemChars, 'نص السؤال'),
        skillId,
        version,
        conversionNoteAr: reviewNoteAr,
        equivalentAlternativeAr: EQUIVALENT_FALLBACK_AR[qtype] || reviewNoteAr,
      });
      continue;
    }

    if (questionMapEntries.length >= FORMS_INTERCHANGE_LIMITS.items) {
      throw new WisaaError(422, 'forms_export_too_large', `إجمالي البنود بعد تفكيك الأسئلة يتجاوز ${FORMS_INTERCHANGE_LIMITS.items} بند. قسّم الاختبار قبل التصدير؛ لم تُحذف أي بنود.`);
    }
    const normOpts = normalizeOptionsList(q.options, qtype);
    const formsType = inferFormsQuestionType(qtype, normOpts);
    formsIndex += 1;

    const cleanStem = formsText(q.stem, FORMS_INTERCHANGE_LIMITS.stemChars, 'نص السؤال');
    currentGeneralLines.push(...formatQuestionLinesForQuickImport(formsIndex, {
      stem: cleanStem,
      formsType,
      options: normOpts,
      items: q.items,
      unit: q.unit,
      rubric: q.rubric,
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
      stem: formsText(q.stem, FORMS_INTERCHANGE_LIMITS.stemChars, 'نص السؤال'),
      skillId,
      version,
      conversionNoteAr: reviewNoteAr,
      ...(needsReview ? { equivalentAlternativeAr: EQUIVALENT_FALLBACK_AR[qtype] || reviewNoteAr } : {}),
    };

    if (needsReview) convertedWithReview.push(bucketEntry);
    else exportableDirect.push(bucketEntry);
  }

  flushGeneralLines();

  if (!questionMapEntries.length) {
    docxSections.push({
      heading: 'تنبيه: لا توجد أسئلة قابلة للاستيراد السريع',
      body: 'جميع الأسئلة المحددة تنتمي لأنواع تفاعلية أو صوتية أو بصرية لا يدعمها Microsoft Forms Quick Import مباشرة. راجع قائمة الاستبعاد أدناه.',
    });
  }

  if (excludedWithNotice.length) {
    docxSections.push({
      heading: 'ملاحظة للمعلم — أسئلة مستبعدة من الاستيراد السريع (احذف هذا القسم قبل نشر النموذج)',
      body: excludedWithNotice
        .map((ex, idx) => `${idx + 1}. [${ex.typeNameAr}] ${ex.stem} — السبب: ${ex.conversionNoteAr}`)
        .join('\n'),
      literalText: true,
      pageBreakBefore: true,
    });
  }

  if (questionMapEntries.length > FORMS_INTERCHANGE_LIMITS.items) {
    throw new WisaaError(422, 'forms_export_too_large', `إجمالي البنود بعد تفكيك الأسئلة يتجاوز ${FORMS_INTERCHANGE_LIMITS.items} بند. قسّم الاختبار قبل التصدير؛ لم تُحذف أي بنود.`);
  }
  enforceMapBytes(questionMapEntries);
  const questionMap = Object.freeze(questionMapEntries);
  const isPartialExport = excludedWithNotice.length > 0;
  const hasConversions = convertedWithReview.length > 0;
  const exportedPtsR = r2(directPoints + convertedPoints);
  const totalPtsR = r2(totalPoints);
  const convertedPtsR = r2(convertedPoints);
  const excludedPtsR = r2(excludedPoints);
  const directPtsR = r2(directPoints);
  const pointsChanged = Math.abs(exportedPtsR - totalPtsR) > 1e-6 || excludedPtsR > 0;
  const teacherDecisionRequired = isPartialExport || hasConversions || pointsChanged;
  const normRawChoice = normChoiceId(teacherChoice);
  const cleanChoice = ALLOWED_TEACHER_CHOICES.has(normRawChoice)
    ? normRawChoice
    : (teacherDecisionRequired ? 'pending_teacher_choice' : 'not_required');
  const exportStatus = isPartialExport ? 'partial_export' : (hasConversions ? 'converted_with_review' : 'full_direct');
  const exportLabelAr = isPartialExport
    ? 'تصدير جزئي'
    : (hasConversions ? 'تصدير يحتاج مراجعة التحويلات والمرفقات' : 'تصدير كامل مباشر');
  const lossPercent = totalPtsR > 0 ? r2((excludedPtsR / totalPtsR) * 100) : 0;
  const questionsVersion = 'fv1_' + hashForms64(JSON.stringify(questions.map((q, i) => (isPlainObject(q) ? [q.questionId || q.id || i, q.type || q.qtype || '', q.questionVersion || q.version || '1', q.stem ?? q.q ?? '', ptsOf(q), q.options, q.answerKey, q.acceptedAnswers, q.passage, q.items, q.targets, q.labelBank, q.cells, q.unit, q.letter, q.media, q.img, q.svg, q.audio?.url, q.subQuestions, q.nodes] : 0))));
  const approvalHash = 'fap_' + hashForms64(JSON.stringify([questionsVersion, exportStatus, wantKey, exportableDirect.map(x => x.questionId), convertedWithReview.map(x => x.questionId), excludedWithNotice.map(x => x.questionId), totalPtsR, exportedPtsR, excludedPtsR]));
  const allowedChoices = Object.freeze(isPartialExport
    ? ['proceed_partial_with_supplementary_paper', 'partial_plus_supplementary_paper', 'proceed_partial_acknowledge_loss']
    : (teacherDecisionRequired ? ['converted_review_acknowledged'] : ['full_direct']));
  const containsAnswerKeys = wantKey && questionMapEntries.some(e => e.answerKey != null);

  const partialHeaderNote = isPartialExport
    ? `تنبيه: تصدير جزئي (${exportedPtsR} من ${totalPtsR} درجة — مستبعد: ${excludedWithNotice.length} سؤالًا بـ ${excludedPtsR} درجة؛ لم تُرفع أوزان الأسئلة المتبقية آليًا).`
    : null;

  const subtitleBits = [
    partialHeaderNote,
    subject ? `المادة: ${clip(subject, 60)}` : null,
    grade ? `الصف: ${clip(grade, 60)}` : null,
    extracted.formCode ? `النموذج: ${extracted.formCode}` : null,
  ].filter(Boolean);

  // showProvenance: false keeps the top of the Word file clean so Microsoft Forms Quick Import
  // does not misinterpret a metadata table as a quiz question.
  const docxBytes = buildArabicDocx({
    title: isPartialExport ? `${docTitle} — [تصدير جزئي]` : docTitle,
    subtitle: subtitleBits.join(' | '),
    showProvenance: false,
    issuedAt: issuedAt || new Date().toISOString().slice(0, 10),
    sections: docxSections,
    tables: [],
    footerNote: isPartialExport
      ? `تصدير جزئي للاستيراد السريع (${exportedPtsR}/${totalPtsR} درجة) — حزمة جاهزة للاستيراد وليست نموذجًا حيًا متحققًا منه`
      : docTitle,
  });
  if (docxBytes.byteLength > MAX_QUICK_IMPORT_BYTES) throw new WisaaError(413, 'forms_docx_too_large', 'حجم ملف Word يتجاوز 10MB.');

  const supplementaryMappingTable = Object.freeze([
    ...questionMapEntries.map(q => Object.freeze({
      channel: 'forms_quick_import',
      formsIndex: q.formsIndex,
      paperIndex: null,
      questionId: q.questionId,
      subQuestionId: q.subQuestionId,
      type: q.type,
      points: q.points,
      reviewRequired: q.reviewRequired,
      gradingNoteAr: q.reviewRequired ? 'يُراجع في Forms بعد الاستيراد' : 'منقول مباشرة إلى Forms',
    })),
    ...excludedWithNotice.map((ex, idx) => Object.freeze({
      channel: 'supplementary_paper',
      formsIndex: null,
      paperIndex: idx + 1,
      questionId: ex.questionId,
      subQuestionId: null,
      type: ex.type,
      points: ex.points,
      reviewRequired: true,
      gradingNoteAr: ex.equivalentAlternativeAr,
    })),
  ]);

  const fallbackOptions = Object.freeze([
    Object.freeze({
      id: 'use_wisaa_online_exam',
      labelAr: 'اختبار وِساع الإلكتروني الكامل (جميع الأنواع الـ٢٥ دون فقدان أي درجة)',
      preservesAllPoints: true,
      expectedPoints: totalPtsR,
    }),
    Object.freeze({
      id: 'proceed_partial_with_supplementary_paper',
      labelAr: 'تصدير جزئي إلى Forms مع ورقة مكملة وجدول ربط وتصحيح للبنود المستبعدة',
      preservesAllPoints: true,
      formsPoints: exportedPtsR,
      supplementaryPaperPoints: excludedPtsR,
      expectedPoints: totalPtsR,
    }),
    Object.freeze({
      id: 'proceed_partial_acknowledge_loss',
      labelAr: 'تصدير جزئي إلى Forms فقط مع الإقرار الصريح باستبعاد البنود غير المدعومة دون تضخيم أوزان الباقي',
      preservesAllPoints: !isPartialExport,
      expectedPoints: exportedPtsR,
      missingPoints: excludedPtsR,
    }),
  ]);

  const manifest = Object.freeze({
    schemaVersion: 'wisaa-forms-interchange-v1',
    title: docTitle,
    subject: clip(subject, 80) || null,
    grade: clip(grade, 80) || null,
    assessmentId: extracted.assessmentId,
    formCode: extracted.formCode,
    transferMode: 'file_quick_import_and_browser_assisted',
    artifactKind: 'import_ready_package',
    liveVerified: false,
    externalVerificationStatus: FORMS_EXTERNAL_PENDING_STATUS,
    honestStatusAr: 'حزمة جاهزة للاستيراد فقط وليست نموذجًا حيًا متحققًا منه — يتطلب التحقق الحي حساب معلم ثانٍ مصرحًا له (EXTERNAL/PENDING EXT-02).',
    usesUndocumentedGraphApi: false,
    disclaimerAr: FORMS_TRANSFER_DISCLAIMER_AR,
    partialExport: isPartialExport,
    exportStatus,
    exportLabelAr,
    includeKey: wantKey,
    containsAnswerKeys,
    audience: 'teacher_only',
    checkFractionalPoints: questions.some(q => !Number.isInteger(ptsOf(q))),
    // Quick Import may reinterpret Word equations, even when the question type itself is supported.
    numericLayoutReview:questions.flatMap((q,i)=>[q.stem,...(Array.isArray(q.options)?q.options:[])].some(x=>/[0-9٠-٩۰-۹]\s*[/⁄^]\s*[0-9٠-٩۰-۹]|[⁰¹²³⁴⁵⁶⁷⁸⁹]/u.test(String(x?.text??x)))?[i+1]:[]),
    questionsVersion,
    approvalHash,
    approvalToken: approvalHash,
    allowedChoices,
    teacherDecisionRequired,
    teacherDecision: cleanChoice,
    itemIds: Object.freeze({
      direct: Object.freeze(exportableDirect.map(x => x.questionId)),
      converted: Object.freeze(convertedWithReview.map(x => x.questionId)),
      excluded: Object.freeze(excludedWithNotice.map(x => x.questionId)),
    }),
    counts: Object.freeze({
      totalInput: questions.length,
      exportableDirect: exportableDirect.length,
      convertedWithReview: convertedWithReview.length,
      excludedWithNotice: excludedWithNotice.length,
      formsQuestionsEmitted: questionMap.length,
    }),
    pointsImpact: Object.freeze({
      totalPoints: totalPtsR,
      exportedPoints: exportedPtsR,
      convertedPoints: convertedPtsR,
      excludedPoints: excludedPtsR,
      directPoints: directPtsR,
      originalPoints: totalPtsR,
      remainingPoints: exportedPtsR,
      missingPoints: excludedPtsR,
      lossPercent,
      autoReweighted: false,
    }),
    capabilitySummary: Object.freeze({
      supported: exportableDirect.length,
      converted: convertedWithReview.length,
      excluded: excludedWithNotice.length,
      docxBytes: docxBytes.byteLength,
      maxQuickImportBytes: MAX_QUICK_IMPORT_BYTES,
      withinSizeLimit: true,
    }),
    fallbackOptions,
    supplementaryMappingTable,
    exportableDirect,
    convertedWithReview,
    excludedWithNotice,
    questionMap,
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
  const sp = isPlainObject(ex.studentSpec) ? ex.studentSpec : {};
  if (sp.passage) lines.push(`   النص: ${sp.passage}`);
  if (sp.audio) lines.push(`   [مقطع استماع يُشغّله المعلم في الفصل${sp.audio.lang ? ` · اللغة: ${sp.audio.lang}` : ''}]`);
  if (Array.isArray(sp.items) && sp.items.length) {
    lines.push(`   العناصر (العمود أ): ${sp.items.map((it, i) => `(${i + 1}) ${it.text || it.id}`).join('  |  ')}`);
  }
  if (ex.type !== 'image_labeling' && Array.isArray(sp.targets) && sp.targets.length) {
    lines.push(`   المطابقات / التصنيفات (العمود ب): ${sp.targets.map((tg, i) => `(${String.fromCharCode(65 + (i % 26))}) ${tg.text || tg.id}`).join('  |  ')}`);
  }
  if (Array.isArray(sp.labelBank) && sp.labelBank.length) {
    lines.push(`   بنك التسميات: ${sp.labelBank.join(' — ')}`);
  }
  if (Array.isArray(sp.cells) && sp.cells.length) {
    lines.push(`   الخلايا للتلوين: ${sp.cells.join(' | ')}`);
  }
  if (sp.letter) {
    lines.push(`   الحرف المستهدف للتتبع: «${sp.letter}»${sp.strokeHint ? ` — الإرشاد: ${sp.strokeHint}` : ''}`);
  }
  if (sp.startScenario) {
    lines.push(`   الموقف: ${sp.startScenario}`);
    if (Array.isArray(sp.startChoices) && sp.startChoices.length) {
      lines.push(`   الخيارات: ${sp.startChoices.map((c, i) => `(${i + 1}) ${c}`).join('  |  ')}`);
    }
  }
  if (Array.isArray(sp.subQuestions) && sp.subQuestions.length) {
    for (let s = 0; s < sp.subQuestions.length; s++) {
      const sq = sp.subQuestions[s];
      lines.push(`   ${idx + 1}.${s + 1}) [${sq.points} درجة] ${sq.stem}`);
      if (Array.isArray(sq.options) && sq.options.length) {
        lines.push(`      ${sq.options.map((o, oi) => `${String.fromCharCode(65 + (oi % 26))}. ${o.text}`).join('   ')}`);
      } else {
        lines.push('      الإجابة: ....................................................');
      }
    }
  } else {
    lines.push('   الإجابة: ....................................................................................');
  }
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
      body: excluded.length ? '' : 'لا توجد بنود مستبعدة؛ جميع أسئلة الاختبار نُقلت ضمن حزمة Forms.',
      literalText: true,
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
  const media = createDocxMediaRegistry(), blocks=[];
  const line=(text,more={})=>{if(text)blocks.push({text,size:22,spacingAfter:65,...more});};
  line(docTitle,{bold:true,size:30,align:'center',keepNext:true});
  line([clip(schoolName,80), 'تصدير جزئي مكمل ('+pi.excludedPoints+' من '+pi.totalPoints+' درجة)'].filter(Boolean).join(' | '),{align:'center',keepNext:true});
  for (const part of sections) {
    line(part.heading,{bold:true,size:24,keepNext:true});
    for(const text of part.body.split('\n')) line(text);
  }
  excluded.forEach((ex,index)=>{
    const sp = ex.studentSpec, images = supplementArtwork.get(sp) || [];
    const error = () => new WisaaError(422,'forms_supplementary_image_unavailable','تعذّر تضمين صور البند '+(index+1)+' في الورقة المكملة. أرفق الصور مباشرة بصيغة PNG أو JPEG أو رسم آمن ثم أعد التصدير. لم تصدر ورقة ناقصة.');
    if (sp?.imageUnavailable || (sp?.imageCount || 0) !== images.length
        || (['word_image_match','image_sequence','image_labeling','image_completion','color_quantity'].includes(ex.type) && !images.length)) throw error();
    const [stem,...rest] = formatSupplementaryItemBlock(ex,index).split('\n');
    line(stem,{bold:true,spacingBefore:120,keepNext:true});
    for(let start=0;start<images.length;start+=4){
      const set=images.slice(start,start+4);
      const cells=set.map((image,i)=>{
        let drawing;
        try {drawing=printImageDrawing({media:image},media,null,'supp-'+index+'-'+(start+i),{maxW:44,maxH:32,limitW:44,limitH:32}).drawing;}
        catch(err){if (!(err instanceof WisaaError))throw err;throw error();}
        if(!drawing)throw error();
        return {xml:docxParagraph('',{rawRunXml:drawing,align:'center',spacingAfter:20})+docxParagraph(image.alt,{align:'center',size:18,spacingAfter:20,rich:false})};
      });
      blocks.push({type:'table',rows:[cells],rtl:true,repeatHeader:false,zebra:false});
    }
    for(const text of rest)line(text);
  });
  for(const table of tables){
    line(table.caption,{bold:true,keepNext:true});
    blocks.push({type:'table',headers:table.headers,rows:table.rows,colWidths:[10,11,19,18,10,32],fontSize:19,headerFontSize:19,cellPadH:42});
  }
  return buildArabicDocx({
    title: docTitle,
    showProvenance: false,
    issuedAt: issuedAt || new Date().toISOString().slice(0, 10),
    media, pages:[{blocks}],
    footerNote: 'ورقة مكملة للتصدير الجزئي — خالية من مفاتيح الإجابة — أُعدّت عبر منصة وِساع',
  });
}

/**
 * Builds an honest Google Forms REST/Apps Script interchange payload (import-ready package ONLY;
 * flags fractional point limitations, unsupported types, and post-June 30, 2026 publish policy).
 */
export function buildGoogleFormsInterchangePayload(assessmentOrQuestions, opts = {}) {
  const basePkg = buildFormsInterchangePackage(assessmentOrQuestions, opts);
  const m = basePkg.manifest;
  const fractionalWarnings = [];
  const requests = [];
  const emittedMap = [];

  for (const entry of m.questionMap) {
    const pts = Number(entry.points ?? 1);
    const isFractional = Math.abs(pts - Math.round(pts)) > 1e-6;
    if (isFractional) {
      fractionalWarnings.push({
        questionId: entry.questionId,
        formsIndex: entry.formsIndex,
        originalPoints: pts,
        googleIntegerPointValue: Math.round(pts),
        messageAr: `Google Forms API يقبل درجات صحيحة فقط (pointValue integer)؛ السؤال ${entry.questionId} وزنه الكسري (${pts}) يحتاج مراجعة يدوية أو الاحتفاظ بالوزن الكسري داخل وِساع دون تقريب صامت.`,
      });
    }
    const isChoice = entry.formsType === 'Choice' || entry.formsType === 'ChoiceMulti';
    const itemSpec = isChoice && entry.options.length
      ? {
          choiceQuestion: {
            type: entry.formsType === 'ChoiceMulti' ? 'CHECKBOX' : 'RADIO',
            options: entry.options.map(o => ({ value: o.text })),
          },
        }
      : { textQuestion: { paragraph: entry.formsType === 'LongText' } };
    const reqObj = {
      createItem: {
        item: {
          title: entry.formsHeader,
          questionItem: {
            question: {
              required: true,
              ...itemSpec,
            },
          },
        },
        location: { index: emittedMap.length },
      },
    };
    requests.push(reqObj);
    emittedMap.push({
      googleItemIndex: emittedMap.length,
      formsIndex: entry.formsIndex,
      questionId: entry.questionId,
      subQuestionId: entry.subQuestionId,
      type: entry.type,
      originalPoints: pts,
      isFractionalPoints: isFractional,
    });
  }

  return Object.freeze({
    schemaVersion: 'wisaa-google-forms-interchange-v1',
    provider: 'google_forms',
    artifactKind: 'import_ready_package',
    liveVerified: false,
    externalVerificationStatus: FORMS_EXTERNAL_PENDING_STATUS,
    honestStatusAr: 'حزمة تهيئة لـ Google Forms / Apps Script فقط — لم يُنفَّذ OAuth حي أو إنشاء نموذج فعلي على Google Workspace (EXTERNAL/PENDING EXT-02).',
    postJune2026PublishNoticeAr: 'النماذج المُنشأة عبر Google Forms API / Apps Script بعد 30 يونيو 2026 تبدأ غير منشورة افتراضيًا؛ يلزم النشر اليدوي أو استدعاء setPublishSettings مع فصل رابط التحرير عن رابط المستجيب وعدم النشر العام.',
    editAndResponderUrlsSeparate: true,
    partialExport: m.partialExport,
    exportStatus: m.exportStatus,
    exportLabelAr: m.exportLabelAr,
    pointsImpact: m.pointsImpact,
    fractionalWarnings,
    hasFractionalPointLimitation: fractionalWarnings.length > 0,
    counts: m.counts,
    itemIds: m.itemIds,
    excludedWithNotice: m.excludedWithNotice,
    convertedWithReview: m.convertedWithReview,
    fallbackOptions: m.fallbackOptions,
    info: { title: m.title, documentTitle: m.title },
    settings: { quizSettings: { isQuiz: true } },
    requests,
    emittedMap,
  });
}

function validateFormsUrl(rawUrl, provider, purpose) {
  const s = String(rawUrl ?? '').trim(), mode = String(provider || 'auto').trim().toLowerCase();
  if (!['auto', 'microsoft_forms', 'google_forms'].includes(mode)) throw new WisaaError(400, 'invalid_forms_provider', 'مزود غير صالح.');
  if (!s || s.length > 2000) throw new WisaaError(400, 'invalid_forms_url', 'رابط Forms غير صالح.');
  let u;
  try { u = new URL(s); } catch { throw new WisaaError(400, 'invalid_forms_url', 'صيغة رابط Forms غير صالحة.'); }
  const host = u.hostname.toLowerCase(), path = u.pathname;
  const ms = ['forms.office.com', 'forms.microsoft.com', 'forms.cloud.microsoft'].includes(host);
  const gg = (host === 'docs.google.com' && /^\/forms\//.test(path)) || host === 'forms.gle';
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !(mode === 'microsoft_forms' ? ms : mode === 'google_forms' ? gg : ms || gg)) throw new WisaaError(400, 'invalid_forms_url', 'استخدم رابط HTTPS من Microsoft Forms أو Google Forms.');
  const params = Object.fromEntries([...u.searchParams].map(([k, v]) => [k.toLowerCase(), v]));
  const template = ms ? /^\/Pages\/ShareFormPage\.aspx$/i.test(path) && Boolean(params.id && params.sharetoken) : host === 'docs.google.com' && /^\/forms\/d\/[^/]+\/copy\/?$/.test(path);
  const respondent = ms ? /^\/r\/[^/]+\/?$/i.test(path) || /^\/Pages\/ResponsePage\.aspx$/i.test(path) && Boolean(params.id) : host === 'forms.gle' ? /^\/[^/]+\/?$/.test(path) : /^\/forms\/d\/(?:e\/)?[^/]+\/viewform\/?$/.test(path);
  const edit = ms ? /designpage/i.test(path) || /design|duplicate/i.test(params.subpage || '') : /\/(?:edit|copy)\/?$/.test(path);
  if (purpose === 'respondent' && (template || edit)) throw new WisaaError(400, 'respondent_url_is_edit_link', 'هذا رابط تحرير أو نسخ للمعلم. ضع رابط استجابة الطلاب: viewform أو ResponsePage أو الرابط المختصر للمستجيب.');
  if (purpose === 'template' && !template) throw new WisaaError(400, 'template_url_not_duplicate', 'رابط القالب يجب أن يكون رابط تكرار: في Microsoft اختر المشاركة كقالب ثم نسخ رابط التكرار؛ وفي Google استخدم رابط /copy. روابط الطلاب والتحرير لا تنسخ الاختبار.');
  if (purpose === 'respondent' && !respondent) throw new WisaaError(400, 'invalid_respondent_url', 'صيغة رابط الطلاب غير معروفة؛ انسخ رابط جمع الاستجابات من مزود النموذج.');
  return {url: u.toString(), provider: gg ? 'google_forms' : 'microsoft_forms', kind: purpose};
}
export const validateFormsTemplateUrl = (url, provider = 'auto') => validateFormsUrl(url, provider, 'template');
export const validateFormsRespondentUrl = (url, provider = 'auto') => validateFormsUrl(url, provider, 'respondent');
export const validateMicrosoftFormsUrl = rawUrl => validateFormsTemplateUrl(rawUrl, 'microsoft_forms').url;

function normalizeQuestionMapInput(raw) {
  const list = Array.isArray(raw)
    ? raw
    : (isPlainObject(raw) && Array.isArray(raw.questionMap) ? raw.questionMap : null);
  if (!list) {
    throw new WisaaError(400, 'question_map_required', 'خريطة الأسئلة والمهارات (questionMap) مطلوبة بصيغة مصفوفة.');
  }
  if (list.length > FORMS_INTERCHANGE_LIMITS.items) throw new WisaaError(413, 'question_map_too_large', `خريطة الأسئلة تتجاوز ${FORMS_INTERCHANGE_LIMITS.items} بند؛ قسّمها إلى قوالب أصغر. لم تُحذف أي أسئلة.`);
  return list.map((entry, idx) => {
    if (!isPlainObject(entry)) {
      throw new WisaaError(400, 'invalid_question_map_entry', `عنصر خريطة الأسئلة رقم ${idx + 1} غير صالح.`);
    }
    const formsHeader = formsText(entry.formsHeader ?? entry.header ?? entry.stem, FORMS_INTERCHANGE_LIMITS.stemChars, 'عنوان السؤال');
    if (!formsHeader) {
      throw new WisaaError(400, 'invalid_question_map_entry', `عنصر خريطة الأسئلة رقم ${idx + 1} يفتقد عنوان السؤال (formsHeader).`);
    }
    const normalized = {
      formsIndex: Number.isInteger(Number(entry.formsIndex)) && Number(entry.formsIndex) > 0 ? Number(entry.formsIndex) : (idx + 1),
      formsHeader,
      questionId: formsText(entry.questionId || entry.id || `q_${idx + 1}`, 120, 'معرّف السؤال'),
      subQuestionId: entry.subQuestionId ? formsText(entry.subQuestionId, 120, 'معرّف السؤال الفرعي') : null,
      type: clip(entry.type, 60) || 'mcq',
      formsType: clip(entry.formsType, 40) || null,
      parentType: clip(entry.parentType, 60) || null,
      skillId: entry.skillId ? clip(entry.skillId, 120) : null,
      skills: Array.isArray(entry.skills) ? entry.skills.map(s => clip(s, 120)).filter(Boolean).slice(0, 10) : (entry.skillId ? [clip(entry.skillId, 120)] : []),
      version: formsText(entry.version, 80, 'إصدار السؤال') || '1.0',
      points: Number.isFinite(Number(entry.points)) && Number(entry.points) > 0 ? Number(entry.points) : 1,
      answerKey: entry.answerKey ?? null,
      answerKeyText: entry.answerKeyText ?? null,
      options: Array.isArray(entry.options) ? normalizeOptionsList(entry.options, entry.type) : null,
      acceptedAnswers: Array.isArray(entry.acceptedAnswers) ? entry.acceptedAnswers : null,
      unit: entry.unit ? formsText(entry.unit, 120, 'وحدة القياس') : null,
      tolerance: entry.tolerance ?? null,
      rubric: Array.isArray(entry.rubric) ? entry.rubric : null,
      reviewRequired: entry.reviewRequired === true,
      conversionNoteAr: formsText(entry.conversionNoteAr || '', 3000, 'ملاحظة التحويل'),
      snapshotSchema: 'wisaa.forms-question-snapshot.v2',
    };
    return {...normalized, snapshotFingerprint: questionSnapshotFingerprint(normalized)};
  });
}

const FORMS_PII_FORBIDDEN_KEYS = new Set([
  'student', 'students', 'learner', 'learners', 'submission', 'submissions', 'grades', 'gradebook',
  'roster', 'rosters', 'studentname', 'studentnames', 'studentid', 'studentids', 'studentref',
  'studentemail', 'studentphone', 'nationalid', 'email', 'phone', 'attempts', 'responses', 'results', 'scores', 'marks',
]);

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
  const verifiedAt = Number(meta.lastVerifiedAt);
  const inferredProvider = /docs\.google\.com|forms\.gle/i.test(String(row.duplicate_url || '')) ? 'google_forms' : 'microsoft_forms';
  let templateLinkValid = false;
  try { validateFormsTemplateUrl(row.duplicate_url, meta.provider || inferredProvider); templateLinkValid = true; } catch {}
  const templateLinkIssue = templateLinkValid ? null : 'الرابط المحفوظ لا يطابق رابط تكرار صالحًا. يحتاج مالك القالب إلى تصحيحه قبل تجربة النسخ أو تأكيد الصلاحية.';
  const teacherVerified = templateLinkValid && meta.linkStatus === 'verified' && meta.verificationMethod === 'teacher_attestation' && Number.isFinite(verifiedAt) && verifiedAt > 0 && verifiedAt <= Date.now() + 60000;
  return {
    id: row.id,
    scopeId: row.scope_id,
    ownerId: row.owner_id,
    title: row.title,
    subject: row.subject ?? null,
    grade: row.grade ?? null,
    provider: meta.provider || inferredProvider,
    duplicateUrl: row.duplicate_url,
    templateLinkValid,
    templateLinkIssue,
    respondentUrl: meta.respondentUrl || null,
    lastVerifiedAt: teacherVerified ? verifiedAt : null,
    linkStatus: meta.linkStatus === 'verified' ? (teacherVerified ? 'verified' : 'unverified') : ALLOWED_LINK_STATUSES.has(meta.linkStatus) ? meta.linkStatus : 'unverified',
    teacherVerified,
    verificationMethod: teacherVerified ? 'teacher_attestation' : null,
    liveVerified: false,
    externalVerificationStatus: teacherVerified ? 'teacher_attested' : FORMS_EXTERNAL_PENDING_STATUS,
    visibility: row.visibility,
    reviewStatus: row.review_status || 'draft',
    questionMap: wrapped ? parsed.items : (Array.isArray(parsed) ? parsed : []),
    questionMapSnapshotVersion: 'fmap2_' + hashForms64(JSON.stringify(wrapped ? parsed.items : (Array.isArray(parsed) ? parsed : []))),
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
  if (!isPlainObject(body)) {
    throw new WisaaError(400, 'invalid_request', 'بيانات قالب Microsoft Forms غير صالحة.');
  }
  const ts = safeNow(now);
  const title = clip(body.title, 200);
  if (title.length < 3) {
    throw new WisaaError(400, 'template_title_required', 'اكتب عنوانًا واضحًا لقالب Microsoft Forms (3 أحرف على الأقل).');
  }
  const { url: duplicateUrl, provider } = validateFormsTemplateUrl(body.duplicateUrl ?? body.duplicate_url, body.provider || 'auto');
  const rawResp = String(body.respondentUrl ?? body.respondent_url ?? '').trim();
  const respondentUrl = rawResp ? validateFormsRespondentUrl(rawResp, provider).url : null;
  if (respondentUrl && respondentUrl === duplicateUrl) throw new WisaaError(400, 'respondent_url_same_as_duplicate', 'رابط الطلاب يجب أن يختلف عن رابط القالب.');
  const linkStatus = String(body.linkStatus ?? body.link_status ?? 'unverified').trim() || 'unverified';
  if (!ALLOWED_LINK_STATUSES.has(linkStatus)) throw new WisaaError(400, 'invalid_link_status', 'حالة الرابط غير صالحة.');
  if (linkStatus === 'verified' && body.verificationMethod !== 'teacher_attestation') throw new WisaaError(400, 'verification_attestation_required', 'تأكيد الصلاحية يتطلب إقرار المعلم بتجربة التكرار ومراجعة النسخة.');
  const verificationMethod = linkStatus === 'verified' ? 'teacher_attestation' : null;
  const lastVerifiedAt = verificationMethod ? ts : null;
  const rawVis = body.visibility ?? (actor.schoolId ? 'school' : 'private');
  if (!ALLOWED_VISIBILITIES.has(rawVis)) {
    throw new WisaaError(400, 'invalid_visibility', 'نطاق الظهور يجب أن يكون private أو school أو community.');
  }
  if (rawVis === 'school' && !actor.schoolId) {
    throw new WisaaError(403, 'school_scope_required', 'حفظ قالب على مستوى المدرسة يتطلب العمل ضمن مساحة مدرسة نشطة.');
  }
  const rawQuestionMap = body.questionMap ?? body.question_map ?? [];
  if (hasForbiddenPiiKeys(rawQuestionMap)) {
    throw new WisaaError(422, 'student_data_forbidden', 'لا يجوز تضمين بيانات طلاب أو درجات أو تسليمات داخل قالب Microsoft Forms.');
  }
  const subject = body.subject ? clip(body.subject, 80) : null;
  const grade = body.grade ? clip(body.grade, 80) : null;
  const questionMap = normalizeQuestionMapInput(rawQuestionMap);
  const hasMeta = provider !== 'microsoft_forms' || respondentUrl || lastVerifiedAt !== null || linkStatus !== 'unverified';
  const questionMapJson = JSON.stringify(hasMeta
    ? { __meta: { provider, respondentUrl, lastVerifiedAt, linkStatus, verificationMethod }, items: questionMap }
    : questionMap);
  enforceMapBytes(questionMap);

  let reviewStatus = 'draft';
  if (rawVis === 'school') {
    reviewStatus = 'published';
  } else if (rawVis === 'community') {
    reviewStatus = actor.admin ? (['published', 'pending_review', 'flagged'].includes(String(body.reviewStatus || '')) ? String(body.reviewStatus) : 'published') : 'pending_review';
  }

  let existing = null;
  if (typeof body.id === 'string' && body.id.trim()) {
    existing = await db.prepare('SELECT id, owner_id, visibility, version FROM wisaa_forms_templates WHERE id=? AND scope_id=?')
      .bind(body.id.trim(), actor.scopeId).first();
  }

  if (existing && (existing.visibility === 'private' ? existing.owner_id !== actor.teacherId : (existing.owner_id !== actor.teacherId && actor.role !== 'director'))) {
    throw new WisaaError(403, 'not_template_owner', 'لا تملك صلاحية تعديل قالب أنشأه معلم آخر.');
  }

  const id = existing ? existing.id : newId('ftpl');
  const version = existing ? (Number(existing.version) || 1) + 1 : 1;

  if (existing) {
    await db.prepare(
      `UPDATE wisaa_forms_templates
       SET title=?, subject=?, grade=?, duplicate_url=?, visibility=?, review_status=?, question_map_json=?, version=?, updated_at=?
       WHERE id=? AND scope_id=?`
    ).bind(title, subject, grade, duplicateUrl, rawVis, reviewStatus, questionMapJson, version, ts, id, actor.scopeId).run();
  } else {
    await db.prepare(
      `INSERT INTO wisaa_forms_templates
       (id, scope_id, owner_id, title, subject, grade, duplicate_url, visibility, review_status, question_map_json, version, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(id, actor.scopeId, actor.teacherId, title, subject, grade, duplicateUrl, rawVis, reviewStatus, questionMapJson, version, ts, ts).run();
  }

  const row = await db.prepare('SELECT * FROM wisaa_forms_templates WHERE id=? AND scope_id=?').bind(id, actor.scopeId).first();
  return {
    ...rowToFormsTemplate(row),
    updated: Boolean(existing),
    disclaimerAr: FORMS_TRANSFER_DISCLAIMER_AR,
  };
}

/**
 * Lists visible Microsoft Forms templates: actor's own scope (respecting private ownership)
 * plus admin-published community templates, with optional subject/grade/visibility filters.
 */
export async function listFormsTemplates(db, actor, { subject, grade, visibility, reviewStatus, provider, limit = 100 } = {}) {
  const visCond = actor.admin
    ? "((scope_id=? AND (visibility<>'private' OR owner_id=?)) OR (visibility='community' AND review_status IN ('published','pending_review','flagged')))"
    : "((scope_id=? AND (visibility<>'private' OR owner_id=?)) OR (visibility='community' AND review_status='published'))";
  const where = [visCond];
  const values = [actor.scopeId, actor.teacherId];

  const effSubject = clip(subject, 80);
  if (effSubject) {
    where.push('subject=?');
    values.push(effSubject);
  }
  const effGrade = clip(grade, 80);
  if (effGrade) {
    where.push('grade=?');
    values.push(effGrade);
  }
  if (visibility && ALLOWED_VISIBILITIES.has(visibility)) {
    where.push('visibility=?');
    values.push(visibility);
  }
  if (actor.admin && reviewStatus && ['draft', 'pending_review', 'published', 'flagged'].includes(String(reviewStatus))) {
    where.push('review_status=?');
    values.push(String(reviewStatus));
  }

  const cap = Math.max(1, Math.min(200, Number(limit) || 100));
  values.push(cap);

  const { results } = await db.prepare(
    `SELECT * FROM wisaa_forms_templates WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT ?`
  ).bind(...values).all();

  const list = (results || []).map(rowToFormsTemplate);
  return (provider === 'microsoft_forms' || provider === 'google_forms') ? list.filter(t => t.provider === provider) : list;
}

/**
 * Platform-admin moderation of community Microsoft Forms templates (`pending_review` / `flagged` -> `published` / `flagged`).
 * Strictly requires `actor.admin === true` and applies ONLY to `visibility='community'` templates.
 */
export async function moderateFormsTemplate(db, actor, templateId, { reviewStatus } = {}, now = Date.now()) {
  if (!actor?.admin) {
    throw new WisaaError(403, 'platform_admin_required', 'مراجعة قوالب المجتمع محصورة بمشرف المنصة فقط.');
  }
  const id = clip(templateId, 80);
  if (!id) throw new WisaaError(400, 'template_id_required', 'معرّف القالب مطلوب.');
  const target = String(reviewStatus || '').trim();
  if (!['published', 'pending_review', 'flagged'].includes(target)) {
    throw new WisaaError(400, 'invalid_review_status', 'حالة المراجعة يجب أن تكون published أو pending_review أو flagged.');
  }
  const row = await db.prepare("SELECT * FROM wisaa_forms_templates WHERE id=? AND visibility='community'").bind(id).first();
  if (!row) {
    throw new WisaaError(404, 'forms_template_not_found', 'قالب المجتمع غير موجود.');
  }
  const ts = safeNow(now);
  await db.prepare("UPDATE wisaa_forms_templates SET review_status=?, updated_at=? WHERE id=? AND visibility='community'")
    .bind(target, ts, id).run();
  const updated = await db.prepare('SELECT * FROM wisaa_forms_templates WHERE id=?').bind(id).first();
  return rowToFormsTemplate(updated);
}

// Standard Microsoft Forms metadata headers (English & Arabic) excluded from question drift comparison.
const FORMS_METADATA_HEADERS = new Set([
  'id', 'start time', 'completion time', 'email', 'email address', 'username', 'name', 'last modified time',
  'timestamp', 'score', 'response id',
  'total points', 'quiz feedback', 'language',
  'المعرف', 'معرف', 'معرف الاستجابة', 'الطابع الزمني', 'النتيجة', 'النتيجه',
  'وقت البدء', 'وقت الاكمال', 'وقت الإكمال',
  'البريد الالكتروني', 'البريد الإلكتروني', 'عنوان البريد الالكتروني', 'عنوان البريد الإلكتروني',
  'الاسم', 'اسم الطالب', 'اسم الطالبه', 'اسم الطالبة', 'اسم الطالب الكامل', 'اسم الطالبه الكامل', 'اسم الطالبة الكامل',
  'الصف والشعبه', 'الصف والشعبة', 'الصف والفصل', 'الشعبه', 'الشعبة', 'student full name', 'class and section',
  'وقت التعديل الاخير', 'وقت التعديل الأخير', 'اجمالي النقاط', 'إجمالي النقاط',
  'مجموع النقاط', 'الدرجه الكليه', 'الدرجة الكلية', 'ملاحظات الاختبار', 'اللغه', 'اللغة',
]);

const FORMS_AUXILIARY_PREFIX_RE = /^(?:points|feedback|grade|نقاط|النقاط|ملاحظات|تعليقات)\s*[-–—:]\s*/i;
const BIDI_MARKS_RE = /[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

function strictNormalizeHeader(h) {
  return normalizeArabicDigits(String(h ?? '').replace(BIDI_MARKS_RE, ''))
    .trim()
    .replace(/^\d+[\.\)\-:]\s*/, '')
    .replace(/\s+/g, ' ');
}

// Option/key text is content, not a numbered question heading. In particular,
// do not erase the "1." in an option such as "1.5" or mathematical punctuation.
function normalizeFormsContent(value) {
  return normalizeArabicDigits(String(value ?? '').normalize('NFC').replace(BIDI_MARKS_RE, '')).trim().replace(/\s+/g, ' ');
}

function snapshotKey(item) {
  return String(item.questionId) + (item.subQuestionId ? '::' + item.subQuestionId : '');
}

function observationValue(map, item, match) {
  if (!isPlainObject(map)) return {present: false, value: null};
  const keys = [snapshotKey(item), match.importedHeader, match.expectedHeader, String(match.columnIndex)];
  for (const key of keys) if (Object.hasOwn(map, key)) return {present: true, value: map[key]};
  return {present: false, value: null};
}

function answerTokens(value, options = []) {
  const byId = new Map(options.filter(o => isPlainObject(o) && o.id != null).map(o => [String(o.id), o.text]));
  return [...new Set((Array.isArray(value) ? value : [value]).map(v => normalizeFormsContent(byId.has(String(v)) ? byId.get(String(v)) : v)))].sort();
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

const MAX_DRIFT_ITEMS = FORMS_INTERCHANGE_LIMITS.items;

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
  if (rawMap.length > MAX_DRIFT_ITEMS || rawHeaders.length > MAX_DRIFT_ITEMS * 3 + 50) {
    throw new WisaaError(422, 'forms_drift_input_too_large', `الحد الأقصى لفحص انجراف الأعمدة هو ${MAX_DRIFT_ITEMS} عنصرًا في كل قائمة.`);
  }
  enforceMapBytes(rawMap);
  const opts = isPlainObject(options) ? options : {};
  const expectedVersion = opts.expectedVersion ? String(opts.expectedVersion).trim() : null;
  const importedVersion = opts.importedVersion ? String(opts.importedVersion).trim() : null;
  const versionDrift = Boolean(expectedVersion && importedVersion && expectedVersion !== importedVersion);

  const expected = rawMap.map((item, idx) => {
    const expectedHeader = String(item?.formsHeader ?? item?.header ?? item?.stem ?? '').trim();
    const fuzzy = fuzzyNormalizeHeader(expectedHeader);
    return {
      expectedPosition: idx,
      formsIndex: Number(item?.formsIndex) || (idx + 1),
      expectedHeader,
      strictKey: strictNormalizeHeader(expectedHeader),
      fuzzy,
      tokens: new Set(fuzzy ? fuzzy.split(' ').filter(Boolean) : []),
      questionId: item?.questionId || item?.id || `q_${idx + 1}`,
      subQuestionId: item?.subQuestionId || null,
      skillId: item?.skillId || null,
      version: String(item?.version || '1.0'),
      type: String(item?.type || ''),
      formsType: String(item?.formsType || ''),
      points: item?.points,
      answerKey: item?.answerKey,
      answerKeyText: item?.answerKeyText,
      acceptedAnswers: Array.isArray(item?.acceptedAnswers) ? item.acceptedAnswers : [],
      optionSnapshot: Array.isArray(item?.options) ? item.options : null,
      options: Array.isArray(item?.options) ? item.options.map(o => (typeof o === 'string' ? o.trim() : String(o?.text ?? '').trim())).filter(Boolean) : [],
    };
  }).filter(e => e.strictKey);

  const ignoredMetadataHeaders = [];
  const importedCols = [];

  rawHeaders.forEach((raw, columnIndex) => {
    const header = String(raw ?? '').replace(BIDI_MARKS_RE, '').trim();
    if (!header) return;
    if (isMetadataOrAuxHeader(header)) {
      ignoredMetadataHeaders.push({ columnIndex, header });
      return;
    }
    const fuzzy = fuzzyNormalizeHeader(header);
    importedCols.push({
      columnIndex,
      questionPosition: importedCols.length,
      importedHeader: header,
      strictKey: strictNormalizeHeader(header),
      fuzzy,
      tokens: new Set(fuzzy ? fuzzy.split(' ').filter(Boolean) : []),
    });
  });

  if (importedCols.length > MAX_DRIFT_ITEMS) throw new WisaaError(422, 'forms_drift_input_too_large', `الحد الأقصى هو ${MAX_DRIFT_ITEMS} عمود سؤال بعد استبعاد أعمدة الاستجابة والدرجات المساعدة.`);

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

  // Pass 1: Strict normalized exact header match (1:1 consumption so duplicates don't double-bind)
  for (const exp of expected) {
    const candidates = (importedByStrict.get(exp.strictKey) || []).filter(c => !usedImportedPositions.has(c.questionPosition));
    if (candidates.length === 1) {
      const hit = candidates[0];
      usedImportedPositions.add(hit.questionPosition);
      const isReordered = hit.questionPosition !== exp.expectedPosition;
      const entry = {
        formsIndex: exp.formsIndex,
        expectedPosition: exp.expectedPosition,
        actualPosition: hit.questionPosition,
        columnIndex: hit.columnIndex,
        expectedHeader: exp.expectedHeader,
        importedHeader: hit.importedHeader,
        questionId: exp.questionId,
        subQuestionId: exp.subQuestionId,
        skillId: exp.skillId,
        version: exp.version,
        reordered: isReordered,
      };
      matched.push(entry);
      if (isReordered) {
        reordered.push({
          ...entry,
          messageAr: `تغيّر ترتيب السؤال #${exp.formsIndex} «${exp.expectedHeader}» (من الموضع ${exp.expectedPosition + 1} إلى ${hit.questionPosition + 1}).`,
        });
      }
    } else if (candidates.length > 1) {
      // Ambiguous duplicate in Excel -> do not guess!
      unmatchedExpected.push(exp);
    } else {
      unmatchedExpected.push(exp);
    }
  }

  const unmatchedImported = importedCols.filter(c => !usedImportedPositions.has(c.questionPosition));

  // Pass 2: Greedy best-match pairing for renamed questions (wording/punctuation edits)
  const pairCandidates = [];
  for (const exp of unmatchedExpected) {
    for (const imp of unmatchedImported) {
      const sim = precomputedTokenSimilarity(exp, imp);
      const samePosBonus = exp.expectedPosition === imp.questionPosition ? 0.08 : 0;
      if (sim >= 0.45 || (exp.expectedPosition === imp.questionPosition && sim >= 0.35)) {
        pairCandidates.push({ exp, imp, similarity: sim, rank: sim + samePosBonus });
      }
    }
  }
  pairCandidates.sort((a, b) => b.rank - a.rank);

  const renamed = [];
  const pairedExpPos = new Set();
  const pairedImpPos = new Set();

  for (const cand of pairCandidates) {
    if (pairedExpPos.has(cand.exp.expectedPosition) || pairedImpPos.has(cand.imp.questionPosition)) continue;
    pairedExpPos.add(cand.exp.expectedPosition);
    pairedImpPos.add(cand.imp.questionPosition);
    renamed.push({
      formsIndex: cand.exp.formsIndex,
      columnIndex: cand.imp.columnIndex,
      expectedHeader: cand.exp.expectedHeader,
      importedHeader: cand.imp.importedHeader,
      questionId: cand.exp.questionId,
      subQuestionId: cand.exp.subQuestionId,
      skillId: cand.exp.skillId,
      version: cand.exp.version,
      similarity: cand.similarity,
      messageAr: `تعدّلت صياغة السؤال #${cand.exp.formsIndex} من «${cand.exp.expectedHeader}» إلى «${cand.imp.importedHeader}»؛ تحقق من بقاء المهارة ومفتاح الإجابة صالحين قبل التحليل.`,
    });
  }

  const removed = unmatchedExpected
    .filter(exp => !pairedExpPos.has(exp.expectedPosition))
    .map(exp => ({
      formsIndex: exp.formsIndex,
      expectedHeader: exp.expectedHeader,
      questionId: exp.questionId,
      subQuestionId: exp.subQuestionId,
      skillId: exp.skillId,
      version: exp.version,
      messageAr: `السؤال #${exp.formsIndex} «${exp.expectedHeader}» محذوف أو غير موجود في ملف نتائج Forms المستورد.`,
    }));

  const added = unmatchedImported
    .filter(imp => !pairedImpPos.has(imp.questionPosition))
    .map(imp => ({
      columnIndex: imp.columnIndex,
      importedHeader: imp.importedHeader,
      messageAr: `عمود سؤال جديد غير مسجل في خريطة القالب: «${imp.importedHeader}»؛ اربطه بمهارة ومفتاح إجابة قبل التحليل.`,
    }));

  // Header alignment alone cannot prove that options, answers and marks in
  // the live form still match this snapshot. Missing evidence stays explicit.
  const idDrift = [], optionOrderChanged = [], optionTextDrifted = [], optionIdDrifted = [];
  const answerKeyDrifted = [], pointsDrifted = [], missingEvidence = [];
  const impIds = isPlainObject(opts.importedQuestionIds) ? opts.importedQuestionIds : null;
  const impOpts = isPlainObject(opts.importedOptions) ? opts.importedOptions : null;
  const impKeys = isPlainObject(opts.importedAnswerKeys) ? opts.importedAnswerKeys : null;
  const impPoints = isPlainObject(opts.importedPoints) ? opts.importedPoints : null;
  enforceMapBytes({importedOptions: impOpts, importedAnswerKeys: impKeys, importedPoints: impPoints});
  const expByPosition = new Map(expected.map(e => [e.expectedPosition, e]));
  const evidence = {headersMatched: matched.length, optionsVerified: 0, answerKeysVerified: 0, pointsVerified: 0, manualQuestions: 0};
  const missing = (item, code, messageAr) => missingEvidence.push({formsIndex: item?.formsIndex ?? null, questionId: item?.questionId ?? null, subQuestionId: item?.subQuestionId ?? null, code, messageAr});
  if (expected.length !== rawMap.length) missing(null, 'incomplete_template_headers', 'تحتوي الخريطة بنودًا بلا عنوان صالح؛ لم يكتمل دليل الربط.');
  if (expectedVersion && !importedVersion) missing(null, 'imported_version_missing', 'إصدار ملف النتائج غير محدد، فلا يمكن إثبات مطابقته لإصدار القالب.');

  for (const m of matched) {
    const expItem = expByPosition.get(m.expectedPosition);
    if (!expItem) continue;
    const ids = observationValue(impIds, expItem, m);
    if (ids.present && ids.value != null && String(ids.value).trim() !== String(m.questionId)) {
      idDrift.push({formsIndex: m.formsIndex, expectedQuestionId: m.questionId, importedQuestionId: String(ids.value).trim(), header: m.importedHeader,
        messageAr: `انحراف معرّف السؤال #${m.formsIndex}؛ يلزم مراجعة الربط قبل التحليل.`});
    }
    const choiceType = CHOICE_SINGLE_TYPES.has(expItem.type) || expItem.type === 'multi_select' || /^Choice/.test(expItem.formsType) || expItem.options.length > 0;
    const optionObservation = observationValue(impOpts, expItem, m);
    let observedOptions = [];
    if (choiceType) {
      if (!expItem.optionSnapshot?.length) missing(expItem, 'template_options_missing', 'القالب القديم لا يحفظ خيارات السؤال. أعد حفظ خريطة كاملة قبل اعتماد التحليل.');
      if (!optionObservation.present || !Array.isArray(optionObservation.value)) missing(expItem, 'current_options_missing', 'لم تُراجع خيارات النموذج الحالي؛ تطابق العنوان وحده لا يثبت سلامة المفتاح.');
      else {
        observedOptions = normalizeOptionsList(optionObservation.value, '');
        const expNorm = expItem.options.map(normalizeFormsContent), obsNorm = observedOptions.map(o => normalizeFormsContent(o.text));
        if (new Set(expNorm).size !== expNorm.length || new Set(obsNorm).size !== obsNorm.length) missing(expItem, 'ambiguous_option_text', 'توجد خيارات متطابقة نصيًا؛ يلزم فض الالتباس قبل ربط المفتاح.');
        const sameOrder = expNorm.length === obsNorm.length && expNorm.every((v, idx) => v === obsNorm[idx]);
        const expSorted = [...expNorm].sort(), obsSorted = [...obsNorm].sort();
        const sameSet = expSorted.length === obsSorted.length && expSorted.every((v, idx) => v === obsSorted[idx]);
        if (!sameOrder && sameSet) optionOrderChanged.push({formsIndex: m.formsIndex, questionId: m.questionId, subQuestionId: m.subQuestionId, expectedOptions: expItem.options, importedOptions: observedOptions.map(o => o.text), messageAr: `تغيّر ترتيب خيارات السؤال #${m.formsIndex}؛ لا يعتمد الربط على موضع الخيار.`});
        else if (!sameSet) optionTextDrifted.push({formsIndex: m.formsIndex, questionId: m.questionId, subQuestionId: m.subQuestionId, expectedOptions: expItem.options, importedOptions: observedOptions.map(o => o.text), messageAr: `تغيّرت نصوص أو عدد خيارات السؤال #${m.formsIndex}؛ أُوقف الربط حتى المراجعة.`});
        if (sameSet) evidence.optionsVerified++;
        const explicitIds = optionObservation.value.length > 0 && optionObservation.value.every(o => isPlainObject(o) && o.id != null);
        if (explicitIds && expItem.optionSnapshot?.every(o => isPlainObject(o) && o.id != null)) {
          const expectedById = new Map(expItem.optionSnapshot.map(o => [String(o.id), normalizeFormsContent(o.text)]));
          if (observedOptions.length !== expectedById.size || observedOptions.some(o => !expectedById.has(o.id) || expectedById.get(o.id) !== normalizeFormsContent(o.text))) optionIdDrifted.push({formsIndex: m.formsIndex, questionId: m.questionId, subQuestionId: m.subQuestionId, messageAr: `تغيّر ربط معرّفات الخيارات بنصوصها في السؤال #${m.formsIndex}.`});
        }
      }
    }
    const manual = LONG_TEXT_TYPES.has(expItem.type) || expItem.formsType === 'LongText';
    const keyObservation = observationValue(impKeys, expItem, m);
    if (manual) evidence.manualQuestions++;
    else {
      const hasBaselineKey = expItem.answerKey !== undefined && expItem.answerKey !== null && expItem.answerKey !== '' && (!Array.isArray(expItem.answerKey) || expItem.answerKey.length > 0);
      if (!hasBaselineKey) missing(expItem, 'template_answer_key_missing', 'خريطة القالب لا تتضمن مفتاحًا صالحًا؛ لا يمكن إثبات تطابق التصحيح.');
      if (!keyObservation.present || keyObservation.value === null || keyObservation.value === '') missing(expItem, 'current_answer_key_missing', 'لم يُتحقق من مفتاح الإجابة الحالي داخل النموذج.');
      else if (hasBaselineKey) {
        const baseline = Array.isArray(expItem.answerKey) ? expItem.answerKey : [expItem.answerKey];
        const expectedKeys = answerTokens([...baseline, ...expItem.acceptedAnswers], expItem.optionSnapshot || []);
        const observedKeys = answerTokens(keyObservation.value, observedOptions);
        if (JSON.stringify(expectedKeys) !== JSON.stringify(observedKeys)) answerKeyDrifted.push({formsIndex: m.formsIndex, questionId: m.questionId, subQuestionId: m.subQuestionId, messageAr: `تغيّر مفتاح الإجابة في السؤال #${m.formsIndex}؛ يلزم اعتماد الخريطة بعد المراجعة.`});
        else evidence.answerKeysVerified++;
      }
    }
    const pointObservation = observationValue(impPoints, expItem, m);
    const expectedPoints = Number(expItem.points), currentPoints = Number(normalizeArabicDigits(String(pointObservation.value ?? '')).replace(/٫/g, '.'));
    if (!Number.isFinite(expectedPoints) || expectedPoints <= 0) missing(expItem, 'template_points_missing', 'درجة السؤال غير محددة في خريطة القالب.');
    if (!pointObservation.present || pointObservation.value === '' || pointObservation.value === null || !Number.isFinite(currentPoints) || currentPoints <= 0) missing(expItem, 'current_points_missing', 'لم تُراجع الدرجة الحالية للسؤال داخل النموذج.');
    else if (Math.abs(expectedPoints - currentPoints) > 1e-8) pointsDrifted.push({formsIndex: m.formsIndex, questionId: m.questionId, subQuestionId: m.subQuestionId, expectedPoints, importedPoints: currentPoints, messageAr: `تغيّرت درجة السؤال #${m.formsIndex} من ${expectedPoints} إلى ${currentPoints}.`});
    else evidence.pointsVerified++;
  }

  const hasDrift = removed.length > 0 || added.length > 0 || renamed.length > 0 || duplicateHeaders.length > 0 || idDrift.length > 0 || optionTextDrifted.length > 0 || optionIdDrifted.length > 0 || answerKeyDrifted.length > 0 || pointsDrifted.length > 0 || versionDrift;
  const evidenceComplete = missingEvidence.length === 0 && expected.length > 0 && matched.length === expected.length;
  const safeForAutoSkillAnalysis = !hasDrift && evidenceComplete;
  let status = 'aligned';
  let summaryAr = `تطابقت العناوين والخيارات والمفاتيح والدرجات التي أدخلت للمراجعة (${matched.length} سؤالًا). هذا فحص اللقطة المقدمة، وليس اتصالًا حيًا بـ Microsoft Forms.`;
  if (!expected.length) {
    status = 'empty_template_map'; summaryAr = 'خريطة القالب فارغة؛ لا يمكن التحقق من تطابق الأعمدة لتحليل المهارات.';
  } else if (versionDrift) {
    status = 'version_mismatch_blocked'; summaryAr = `تعارض إصدار الاختبار بين خريطة القالب (${expectedVersion}) وملف النتائج (${importedVersion}) — مُنع ربط الإصدارين.`;
  } else if (hasDrift) {
    status = 'drift_detected_review_required'; summaryAr = `رُصد اختلاف في Forms: محذوف ${removed.length}، مضاف ${added.length}، صياغة ${renamed.length}، خيارات ${optionTextDrifted.length + optionIdDrifted.length}، مفاتيح ${answerKeyDrifted.length}، درجات ${pointsDrifted.length}. أُوقف الربط الآلي حتى المراجعة.`;
  } else if (!evidenceComplete) {
    status = 'verification_incomplete'; summaryAr = `تطابقت ${matched.length} من ${expected.length} عناوين، لكن دليل الخيارات أو المفاتيح أو الدرجات غير مكتمل. لا يعتمد تحليل المهارات على العناوين وحدها.`;
  } else if (reordered.length || optionOrderChanged.length) {
    status = 'matched_with_reorder'; summaryAr = `تطابقت اللقطة المقدمة مع تغيّر ترتيب ${reordered.length} سؤالًا و${optionOrderChanged.length} قائمة خيارات. رُبطت الإجابات بالنص والمعرّف، وليس بالموضع.`;
  }

  return {
    hasDrift,
    safeForAutoSkillAnalysis,
    evidenceComplete, missingEvidence, evidence,
    verificationScope: 'provided_snapshot_not_live_provider',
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
    optionTextDrifted, optionIdDrifted, answerKeyDrifted, pointsDrifted,
  };
}

export { DOCX_MIME };

export function validateThreeLinkSeparation({ ownerEditUrl = '', teacherDuplicateUrl = '', studentResponseUrl = '' } = {}) {
  const cleanUrl = v => {
    const s = String(v || '').trim();
    if (!s) return '';
    try { const u = new URL(s); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; }
  };
  const edit = cleanUrl(ownerEditUrl), dup = cleanUrl(teacherDuplicateUrl), resp = cleanUrl(studentResponseUrl);
  const issues = [];
  if (edit && dup && edit === dup) issues.push('duplicate_matches_edit_url');
  if (edit && resp && edit === resp) issues.push('respondent_matches_edit_url');
  if (dup && resp && dup === resp) issues.push('respondent_matches_duplicate_url');
  if (resp && /(?:designpage|duplicate|\/edit\b|\/copy\b|SharedTemplateId)/i.test(resp)) issues.push('respondent_url_exposes_edit_or_template');
  if (dup && /\/edit\b/i.test(dup) && !/\/copy\b|duplicate|SharedTemplateId/i.test(dup)) issues.push('duplicate_url_exposes_owner_edit');
  return { valid: issues.length === 0, distinctCount: new Set([edit, dup, resp].filter(Boolean)).size, issues, links: { ownerEditUrl: edit || null, teacherDuplicateUrl: dup || null, studentResponseUrl: resp || null } };
}

export function validateEnglishVariantIntegrity(variantA, variantB, expected = { questions: 40, images: 22, points: 40 }) {
  const checkOne = (v, label) => {
    const qs = Array.isArray(v?.questions) ? v.questions : [];
    let pts = 0, imgs = 0;
    const issues = [];
    for (let i = 0; i < qs.length; i++) {
      const q = qs[i];
      const p = Number(q?.points ?? 0);
      if (!Number.isInteger(p) || p <= 0) issues.push(`${label}:q${i + 1}:invalid_points`);
      pts += p;
      if (q?.png || q?.media?.src || q?.image) imgs += 1;
      if (Array.isArray(q?.optionImages)) imgs += q.optionImages.filter(Boolean).length;
      if (Array.isArray(q?.options) && q.options.length) {
        const keyIdx = Number.isInteger(q.key) ? q.key : q.options.findIndex(o => (typeof o === 'object' ? o.id === q.answerKey || o.text === q.answerKey : o === q.answerKey));
        if (keyIdx < 0 || keyIdx >= q.options.length) issues.push(`${label}:q${i + 1}:invalid_key`);
        if (q.expectedCorrectText && String(typeof q.options[keyIdx] === 'object' ? q.options[keyIdx]?.text : q.options[keyIdx]) !== String(q.expectedCorrectText)) {
          issues.push(`${label}:q${i + 1}:swapped_key`);
        }
      }
    }
    if (expected.questions && qs.length !== expected.questions) issues.push(`${label}:count_mismatch:${qs.length}!=${expected.questions}`);
    if (expected.images != null && imgs !== expected.images) issues.push(`${label}:images_mismatch:${imgs}!=${expected.images}`);
    if (expected.points && pts !== expected.points) issues.push(`${label}:points_mismatch:${pts}!=${expected.points}`);
    return { count: qs.length, images: imgs, points: pts, issues };
  };
  const a = checkOne(variantA, 'A'), b = checkOne(variantB, 'B');
  const issues = [...a.issues, ...b.issues];
  if (Array.isArray(variantA?.questions) && Array.isArray(variantB?.questions) && variantA.questions.length === variantB.questions.length) {
    let swapped = 0;
    for (let i = 0; i < variantA.questions.length; i++) {
      const qa = variantA.questions[i], qb = variantB.questions[i];
      const textOf = (q) => {
        if (!Array.isArray(q?.options)) return String(q?.answerKey ?? '');
        const idx = Number.isInteger(q.key) ? q.key : q.options.findIndex(o => (typeof o === 'object' ? o.id === q.answerKey || o.text === q.answerKey : o === q.answerKey));
        const opt = q.options[idx];
        return String(typeof opt === 'object' ? opt?.text ?? '' : opt ?? '');
      };
      if (qa?.stem && qb?.stem && qa.stem === qb.stem && qa.variantKeyText && qb.variantKeyText && textOf(qa) === qb.variantKeyText && textOf(qb) === qa.variantKeyText) {
        swapped += 1;
        issues.push(`swapped_keys_between_variants:q${i + 1}`);
      }
    }
    if (swapped > 0) issues.push(`total_swapped_keys:${swapped}`);
  }
  return { valid: issues.length === 0, variantA: a, variantB: b, issues };
}
