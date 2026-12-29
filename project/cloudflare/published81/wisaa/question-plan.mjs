// Shared, dependency-free contract for the browser and server. These editable
// starting mixes are product defaults, never a ministry specification.
export const QUESTION_PLAN_VERSION = 'wisaa.question-plan.v1';
export const REFERENCE_TEXT_LIMIT = 6000;
// The allowlist is shared by authoring, validation and the browser. Copy only
// authored question data, never arbitrary request/session/account properties.
export const QUESTION_RECORD_FIELDS = Object.freeze(('id type stem options answerKey correctIndex correctOptionId explanation points pointsExplicit subject grade trackId skillId skills difficulty sourceType authorSource examFamily secondaryTrack semester semesterStatus semesterTag period edition round sourceRef sourceReference sourceEvidence catalogItemId modelId gradeId curriculumRef humanExpertVerified rightsStatus license version reviewStatus media passage passageId audio subQuestions nodes startNode items targets categories labelBank cells acceptedAnswers rubric tolerance unit unitId lessonId sectionId sectionTitle sectionInstructions sectionWordBank bloom bloomLevel learningOutcomeId letter strokeHint scoringMode shuffleOptions answerLines modelAnswer pinned locked reviewWarnings needsHumanReview matchLeft matchRight mathVerification').split(' '));
// An input reference records what was supplied. It does not assert that a
// generated question was verified against that passage or that reuse is licensed.
export function normalizeInputReference(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const text = (key, limit) => typeof raw[key] === 'string' ? raw[key].trim().slice(0, limit) : '';
  const sha256 = /^[a-f0-9]{64}$/i.test(text('sha256', 65)) ? text('sha256', 64).toLowerCase() : null;
  const positive = v => Number.isSafeInteger(Number(v)) && Number(v) > 0 && Number(v) < 100000 ? Number(v) : null;
  const from = positive(raw.selectedPages?.from), to = positive(raw.selectedPages?.to);
  const start = Number(raw.selectedRange?.start), end = Number(raw.selectedRange?.end);
  const range = Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && end > start && end <= 1000000 ? {start, end} : null;
  const selection=raw.registrySelection;
  const registrySelection=selection && /^[A-Za-z0-9_]{1,120}$/.test(String(selection.sourceId||'')) && positive(selection.version) && Array.isArray(selection.chunkIds) && selection.chunkIds.length>0 && selection.chunkIds.length<=20 && selection.chunkIds.every(id=>/^c[1-9][0-9]{0,3}$/.test(String(id)))
    ? {sourceId:selection.sourceId,version:positive(selection.version),chunkIds:[...new Set(selection.chunkIds)]} : null;
  const segments=registrySelection && Array.isArray(raw.segments) ? raw.segments.filter(s=>s&&registrySelection.chunkIds.includes(s.id)&&Number.isSafeInteger(s.start)&&Number.isSafeInteger(s.end)&&s.start>=0&&s.end>s.start&&s.end<=40000&&/^[a-f0-9]{64}$/.test(String(s.sha256||''))).map(s=>({id:s.id,start:s.start,end:s.end,sha256:s.sha256,pages:Array.isArray(s.pages)?[...new Set(s.pages.map(positive).filter(Boolean))].slice(0,120):[]})).slice(0,20) : [];
  let url='';
  try { if(typeof raw.url==='string'&&raw.url.length<=2048){const u=new URL(raw.url);if(u.protocol==='https:'&&!u.username&&!u.password)url=u.href;} } catch {}
  if (!text('name', 240) && !sha256) return null;
  return {name: text('name', 240), type: ['pdf','docx','txt'].includes(raw.type) ? raw.type : 'text', sha256,
    selectedPages: from && to && to >= from ? {from, to} : null,
    selectedPageNumbers: Array.isArray(raw.selectedPageNumbers) ? [...new Set(raw.selectedPageNumbers.map(positive).filter(Boolean))].slice(0, 120) : [],
    selectedRange: range, selectedChars: positive(raw.selectedChars),
    selectionScope: registrySelection && raw.selectionScope === 'registry_chunks' ? 'registry_chunks' : raw.selectionScope === 'verbatim_excerpt' ? 'verbatim_excerpt' : 'edited_excerpt',
    coverage: text('coverage', 40), extractionReviewed: raw.extractionReviewed === true,
    visualContentExtracted: false, attributionStatus: 'input_reference_needs_verification',
    ...(url?{url}:{}),...(registrySelection?{registrySelection,segments}:{}),
    ...(/^[a-f0-9]{64}$/.test(String(raw.selectedTextSha256||''))?{selectedTextSha256:raw.selectedTextSha256}:{})};
}
export function copyQuestionRecord(raw = {}) {
  const state = {nodes: 0, chars: 0};
  const plain = value => { const proto = Object.getPrototypeOf(value); return proto === null || Object.getPrototypeOf(proto) === null; };
  const clone = (value, depth = 0) => {
    if (++state.nodes > 20000 || depth > 12) throw new TypeError('question_data_too_deep_or_large');
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      state.chars += value.length;
      if (state.chars > 4 * 1024 * 1024) throw new TypeError('question_data_too_large');
      return value;
    }
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (Array.isArray(value)) {
      if (value.length > 1000) throw new TypeError('question_data_too_large');
      return value.map(v => clone(v, depth + 1));
    }
    if (value && typeof value === 'object' && plain(value)) {
      const result = {};
      for (const key of Object.keys(value)) {
        if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new TypeError('question_data_unsafe_key');
        if (value[key] !== undefined) result[key] = clone(value[key], depth + 1);
      }
      return result;
    }
    throw new TypeError('question_data_not_json');
  };
  const record = (value, depth = 0) => {
    if (++state.nodes > 20000 || depth > 12) throw new TypeError('question_data_too_deep_or_large');
    const out = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
    for (const field of QUESTION_RECORD_FIELDS) if (Object.hasOwn(value, field) && value[field] !== undefined) {
      if (field === 'subQuestions' && Array.isArray(value[field])) {
        if (value[field].length > 1000) throw new TypeError('question_data_too_large');
        out[field] = value[field].map(child => record(child, depth + 1));
      } else out[field] = clone(value[field], depth + 1);
    }
    if (!Object.hasOwn(out, 'points') && Object.hasOwn(value, 'marks')) out.points = clone(value.marks, depth + 1);
    return out;
  };
  return record(raw);
}

export const normalizeQuestionDigits = value => String(value ?? '')
  .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632))
  .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776))
  .replace(/٫/g, '.').replace(/[−–—]/g, '-');

export const QUESTION_DIFFICULTIES = Object.freeze(['easy', 'medium', 'hard']);
// Legacy library records can contain named criteria without weights. Keep them
// for editing but never guess the missing marks or count them as deliverable.
export function inspectQuestionRubric(q) {
  const manual = ['essay', 'guided_writing', 'rewrite'].includes(q.type);
  const missing = {error:'manual_rubric_required'};
  const invalid = {error:'invalid_rubric'};
  if (q.rubric == null) return manual ? missing : {};
  if (!Array.isArray(q.rubric) || !q.rubric.length) return invalid;
  const rows = [], names = new Set();
  let total = 0, incomplete = false;
  for (const row of q.rubric) {
    const text = typeof row === 'string';
    const name = text ? row : row?.criterion ?? row?.name ?? row?.title ?? row?.descriptor ?? row?.label;
    if (typeof name !== 'string' || !name.trim() || names.has(name.trim())) return invalid;
    names.add(name.trim());
    if (text && manual) { incomplete = true; continue; }
    if (text || Object.hasOwn(row, 'score')) return invalid;
    const max = parseQuestionNumber(row.max ?? row.points);
    if (max == null || max <= 0 || max > 1000 || Math.abs(max*100-Math.round(max*100)) > 1e-7) return invalid;
    rows.push({...row, criterion:name.trim(), max});
    total += max;
  }
  total = Math.round(total*100)/100;
  const points = q.points == null ? null : parseQuestionNumber(q.points);
  if (total > 1000 || (q.points != null && (points == null || (incomplete ? total >= points : Math.abs(total-points) > 1e-7)))) return {error:'rubric_points_mismatch'};
  return incomplete ? missing : {rows,total};
}
// Isolate a per-question weight before scanning for the whole exam's total.
// Both callers supply normalized Arabic text. Conflicting weights must not
// collapse into a single exam total.
export function questionMarksDirective(input) {
  const unit = '(?:درجه|درجات|نقطه|نقاط)';
  const amount = '(?:درجت[يا]ن|نقطت[يا]ن|(?:\\d+(?:\\.\\d+)?|نصف?|ربع|ثلاثه?|اربعه?|خمسه?|سته?|سبعه?|ثماني?ه?|تسعه?|عشره?)(?:\\s*' + unit + ')?|' + unit + '(?:\\s+واحده?)?)(?:\\s+و\\s*نصف?)?';
  const each = '(?:ل?كل\\s+(?:سوال|فقره|بند)|لل(?:سوال|فقره|بند)(?:\\s+الواحده?)?)';
  const fwd = new RegExp('(^|\\s)و?' + each + '\\s+(?:(?:عليه|له|قيمته|درجته|يساوي)\\s+)?(?:ب\\s*)?(' + amount + ')(?=\\s|$)', 'g');
  const bwd = new RegExp('(^|\\s)و?ب?(' + amount + ')\\s+' + each + '(?=\\s|$)', 'g');
  const weights = new Set();
  const record = (raw, space) => {
    const s = raw.replace(/\s+و\s*نصف?$/, '');
    const n = /^\d/.test(s) ? parseFloat(s) : /^(?:درجت|نقطت)/.test(s) ? 2 :
      /^(?:درج|نقط)/.test(s) ? 1 : /^نص/.test(s) ? 0.5 : /^ربع/.test(s) ? 0.25 :
      ['ثلاث','اربع','خمس','ست','سبع','ثمان','تسع','عشر'].findIndex(w => s.startsWith(w)) + 3;
    weights.add(n + (s === raw ? 0 : 0.5));
    return space;
  };
  const text = String(input).replace(/ؤ/g,'و').replace(/[،,:؛]/g, ' ')
    .replace(fwd, (_, space, a) => record(a, space))
    .replace(bwd, (m, space, b, offset, str) => /(?:^|\s)من\s*$/.test(str.slice(0, offset + space.length)) ? m : record(b, space));
  const value = [...weights][0] ?? null;
  const invalid = weights.size > 1 || (value !== null && cents(value) === null);
  return {text, value, invalid};
}
export function normalizeQuestionDifficulty(value, fallback = 'medium') {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw) return fallback;
  return ({سهل:'easy', سهلة:'easy', بسيط:'easy', متوسط:'medium', متوسطة:'medium', صعب:'hard', صعبة:'hard', مختلط:'mixed', متنوع:'mixed'})[raw] || raw;
}
// Preserve arithmetic signs and vocalization: different formulae/harakat must
// not collapse into one answer. This is a text identity, not semantic equivalence.
export function questionTextKey(value, preserveCase=false) {
  const clean = normalizeQuestionDigits(value).normalize('NFKC').replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
  return preserveCase===true ? clean : clean.toLowerCase();
}
export function resolveQuestionOptionKey(raw, options) {
  const opts = Array.isArray(options) ? options : [];
  const values = opts.map((o, i) => ({id: o && typeof o === 'object' ? String(o.id ?? `opt_${i + 1}`) : `opt_${i + 1}`, text: String(o && typeof o === 'object' ? (o.text ?? o.label ?? '') : (o ?? '')).trim()}));
  if (typeof raw === 'number' && Number.isInteger(raw)) return raw >= 0 && raw < values.length ? raw : -1;
  const key = String(raw ?? '').trim();
  if (!key) return -1;
  const exact=values.map((o,i)=>o.id===key || questionTextKey(o.text,true)===questionTextKey(key,true)?i:-1).filter(i=>i>=0);
  if (exact.length) return exact.length===1?exact[0]:-1;
  const hits = values.map((o, i) => o.id === key || questionTextKey(o.text) === questionTextKey(key) ? i : -1).filter(i => i >= 0);
  if (hits.length) return hits.length === 1 ? hits[0] : -1;
  const letters = {'أ':0,'ا':0,'إ':0,'آ':0,a:0,'ب':1,b:1,'ج':2,c:2,'د':3,d:3,'هـ':4,'ه':4,e:4,'و':5,f:5,'ز':6,g:6,'ح':7,h:7,'ط':8,i:8,'ي':9,j:9,'ك':10,k:10,'ل':11,l:11};
  const letter = key.replace(/^[\(\[\s]+|[\)\]\.\-:\s]+$/g, '').toLowerCase();
  if (Object.hasOwn(letters, letter) && letters[letter] < values.length) return letters[letter];
  return -1;
}

// Exact supported numeric grammar; no expression evaluation or prefix parsing.
// This same parser validates keys and scores numeric responses.
export function parseQuestionNumber(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const s = normalizeQuestionDigits(raw).trim();
  if (!s || s.length > 120) return null;
  const mixed = /^([+-]?\d+)\s*(?:و\s*|\s+)(\d+)\s*\/\s*(\d+)$/.exec(s);
  if (mixed) {
    const w = Number(mixed[1]), n = Number(mixed[2]), d = Number(mixed[3]);
    const result = d ? w + (mixed[1][0] === '-' ? -1 : 1) * n / d : NaN;
    return Number.isFinite(result) ? result : null;
  }
  const fraction = /^([+-]?\d+(?:\.\d+)?)\s*\/\s*([+-]?\d+(?:\.\d+)?)$/.exec(s);
  if (fraction) {
    const n = Number(fraction[1]), d = Number(fraction[2]), result = d ? n / d : NaN;
    return Number.isFinite(result) ? result : null;
  }
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
// One print projection for both student exports and Word. Explicit target
// order is authored data. Only a legacy map without a target list is shuffled;
// its seed and non-identity fallback match the standalone paper renderer.
export function resolveMatchingColumns(question = {}) {
  const key = question.answerKey && typeof question.answerKey === 'object' && !Array.isArray(question.answerKey) ? question.answerKey : null;
  const label = value => value && typeof value === 'object' ? String(value.text ?? value.label ?? value.value ?? '') : String(value);
  const named = list => (Array.isArray(list) ? list : []).map((value, index) => ({
    id: value && typeof value === 'object' ? String(value.id ?? index) : String(value), text: label(value),
  }));
  const left = named(Array.isArray(question.items) && question.items.length ? question.items
    : Array.isArray(question.matchLeft) ? question.matchLeft : key ? Object.keys(key)
      : (Array.isArray(question.options) ? question.options : []).map(label));
  const fixedTargets = Array.isArray(question.targets) ? question.targets : Array.isArray(question.categories) ? question.categories : question.matchRight;
  const right = named(Array.isArray(fixedTargets) ? fixedTargets : key ? Object.keys(key).map(id => String(key[id])) : []);
  if (!Array.isArray(fixedTargets) && right.length > 1) {
    const original = right.slice();
    let seed = 2166136261 >>> 0;
    const text = `${question.id || ''}|${question.stem || ''}`;
    for (let i = 0; i < text.length; i++) seed = Math.imul(seed ^ text.charCodeAt(i), 16777619) >>> 0;
    for (let i = right.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = seed % (i + 1); [right[i], right[j]] = [right[j], right[i]];
    }
    if (right.every((item, index) => item === original[index])) right.push(right.shift());
  }
  return {left, right};
}

export const DIRECT_GENERATION_TYPES = Object.freeze(['mcq', 'true_false', 'fill_blank', 'short_answer', 'numeric', 'matching', 'essay', 'reading_comprehension']);
// Types offered by the structured authoring editor. A schema entry alone does
// not imply that direct generation, an editor, or every export channel exists.
export const AUTHORING_EDITOR_TYPES = Object.freeze(['mcq', 'true_false', 'fill_blank', 'short_answer', 'numeric', 'matching', 'essay', 'reading_comprehension']);
export const QUESTION_PLAN_PRESETS = Object.freeze({
  balanced: {labelAr: 'متوازن', weights: {mcq: 40, true_false: 20, fill_blank: 20, short_answer: 20}},
  diagnostic: {labelAr: 'تشخيصي', weights: {mcq: 30, true_false: 10, fill_blank: 20, short_answer: 40}},
  worksheet: {labelAr: 'تدريبي', weights: {mcq: 20, true_false: 10, fill_blank: 30, short_answer: 40}},
});
const KNOWN = new Set([...DIRECT_GENERATION_TYPES, 'matching', 'classification', 'word_order', 'reading_comprehension', 'listening', 'essay', 'guided_writing', 'branching_story', 'word_image_match', 'image_completion', 'missing_letter', 'image_labeling', 'counting', 'color_quantity', 'image_sequence', 'letter_tracing', 'harakat_practice', 'sentence_order', 'rewrite', 'multi_select', 'numeric']);
const object = v => v && typeof v === 'object' && !Array.isArray(v);
const number = v => typeof v === 'number' ? v : Number(String(v ?? '').trim().replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/٫/g, '.'));
const provided = v => v !== undefined && v !== null && v !== '';
const typesOf = v => [...new Set((Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []).map(t => String(t).trim()).filter(Boolean))];
const cents = v => {
  const n = number(v), u = Math.round(n * 100);
  return Number.isFinite(n) && n > 0 && n <= 1000 && Math.abs(n * 100 - u) < 1e-7 ? u : null;
};

// Largest remainders, with bounded capacity for provider batches. A plan's
// selected types get at least one item; a partial provider batch need not.
function allocate(total, keys, weights, minimum = false, caps = null) {
  const sum = keys.reduce((n, k) => n + weights[k], 0);
  const ideal = keys.map(k => total * weights[k] / sum);
  const vals = ideal.map((n, i) => Math.min(caps ? caps[keys[i]] : total, Math.floor(n)));
  let left = total - vals.reduce((a, b) => a + b, 0);
  const order = keys.map((k, i) => i).sort((a, b) => (ideal[b] - vals[b]) - (ideal[a] - vals[a]) || a - b);
  while (left > 0) {
    let moved = false;
    for (const i of order) if (left && vals[i] < (caps ? caps[keys[i]] : total)) { vals[i]++; left--; moved = true; }
    if (!moved) break;
  }
  if (minimum) for (let i = 0; i < vals.length; i++) if (!vals[i]) {
    let donor = -1;
    for (let j = 0; j < vals.length; j++) if (vals[j] > 1 && (donor < 0 || vals[j] - ideal[j] > vals[donor] - ideal[donor])) donor = j;
    if (donor >= 0) { vals[donor]--; vals[i]++; }
  }
  return Object.fromEntries(keys.map((k, i) => [k, vals[i]]).filter(([, n]) => n > 0));
}

export function buildQuestionPlan(input = {}) {
  const errors = [], warnings = [];
  const fail = (code, messageAr, extra = {}) => errors.push({code, messageAr, ...extra});
  const quotaInput = object(input.typeQuotas) ? input.typeQuotas : null;
  const explicitTypes = typesOf(input.types);
  const excluded = new Set(typesOf(input.excludedTypes));
  const conflict = () => fail('excluded_question_type', 'تعارض نوع الأسئلة مع الاستبعاد في طلبك. عدّل الوصف أو اختر أنواعًا أخرى.');
  const rawCount = provided(input.count) ? input.count : input.requestedCount;
  const count = provided(rawCount) ? number(rawCount) : quotaInput ? Object.values(quotaInput).reduce((n, v) => n + number(v), 0) : 5;
  const mode = input.mode || (quotaInput ? 'custom' : explicitTypes.length === 1 ? 'single' : 'mixed');
  const purpose = String(input.examType || '').toLowerCase();
  const preset = input.preset || (/^(?:diagnostic|pre|post|placement|loss_detection)$/.test(purpose) ? 'diagnostic' : /^(?:worksheet|practice|homework|formative|exit_ticket|self_practice)$/.test(purpose) ? 'worksheet' : 'balanced');
  const presetSpec = QUESTION_PLAN_PRESETS[preset];
  const supported = new Set(typesOf(input.supportedTypes === undefined ? DIRECT_GENERATION_TYPES : input.supportedTypes));
  const pointUnits = provided(input.totalPoints) ? cents(input.totalPoints) : null;
  if (!Number.isInteger(count) || count < 1 || count > 200) fail('invalid_count', 'عدد الأسئلة يجب أن يكون عددًا صحيحًا بين ١ و٢٠٠.');
  if (!['mixed', 'custom', 'single'].includes(mode)) fail('invalid_question_plan_mode', 'اختر توزيعًا متنوعًا أو يدويًا أو نوعًا واحدًا.');
  if (!presetSpec) fail('invalid_type_preset', 'توزيع الأنواع المحدد غير معروف.');
  if (provided(input.totalPoints) && pointUnits === null) fail('invalid_total_points', 'المجموع يجب أن يكون موجبًا حتى ١٠٠٠ وبدقة منزلتين عشريتين.');
  if (pointUnits !== null && pointUnits < count) fail('total_points_too_small', 'المجموع لا يكفي لمنح كل سؤال درجة موجبة بدقة جزء من مئة.', {minimumTotalPoints: count / 100});
  if (input.typeQuotas != null && !quotaInput) fail('invalid_type_quotas', 'حصص الأنواع يجب أن تكون أعدادًا صحيحة محددة لكل نوع.');
  let selected = explicitTypes.slice(), typeQuotas = {};
  if (quotaInput) {
    for (const [type, raw] of Object.entries(quotaInput)) {
      const n = number(raw);
      if (!provided(raw) || !Number.isInteger(n) || n < 0 || n > 200) fail('invalid_type_quota', 'حصة النوع يجب أن تكون عددًا صحيحًا غير سالب.', {type});
      else if (n > 0) typeQuotas[type] = n;
      if (!KNOWN.has(type) || !supported.has(type)) fail('unsupported_plan_type', 'النوع غير مدعوم في طريقة الإنشاء المختارة.', {type});
    }
    const active = Object.keys(typeQuotas);
    if (explicitTypes.length && (active.some(t => !explicitTypes.includes(t)) || explicitTypes.some(t => !(typeQuotas[t] > 0)))) fail('type_quota_conflict', 'الأنواع المختارة لا تطابق الحصص الموجبة.');
    selected = active;
    if (Object.values(typeQuotas).reduce((a, b) => a + b, 0) !== count) fail('type_quota_count_mismatch', 'مجموع حصص الأنواع يجب أن يساوي عدد الأسئلة تمامًا.');
  } else if (mode === 'custom') fail('type_quotas_required', 'حدد عدد أسئلة كل نوع في التوزيع اليدوي.');
  else {
    if (!selected.length) {
      // The provider can support more types than a preset prescribes. Complex
      // questions remain opt-in, including when the requested count is 4–7.
      selected = mode === 'single' ? ['mcq'] : count === 1 ? ['short_answer'] : count === 2 ? ['mcq', 'short_answer'] : count === 3 ? ['mcq', 'fill_blank', 'short_answer'] : Object.keys(presetSpec?.weights || QUESTION_PLAN_PRESETS.balanced.weights);
      if (mode === 'mixed' && excluded.size) {
        const candidates = [...new Set([...selected, ...Object.keys(presetSpec?.weights || {})])].filter(type => !excluded.has(type) && supported.has(type));
        selected = candidates.slice(0, count);
        if (!selected.length) conflict();
      }
      if (mode === 'mixed' && count < 4) warnings.push({code: count === 1 ? 'single_question_cannot_mix' : 'preset_reduced_for_count', messageAr: count === 1 ? 'سؤال واحد لا يحقق تنوع الأنواع؛ اقتُرحت إجابة قصيرة ويمكن تغيير النوع.' : 'اختيرت أنواع أقل لتناسب العدد الصغير، مع تضمين إجابة مكتوبة.', omittedTypes: DIRECT_GENERATION_TYPES.filter(t => !selected.includes(t))});
    }
    if (selected.length > count) fail('count_below_type_count', 'عدد الأسئلة أصغر من عدد الأنواع المختارة؛ زد العدد أو قلل الأنواع صراحةً.');
    if (selected.length && presetSpec && Number.isInteger(count) && count >= selected.length && count <= 200) {
      const weights = Object.fromEntries(selected.map(t => [t, presetSpec.weights[t] || 20]));
      typeQuotas = allocate(count, selected, weights, true);
    }
  }
  if (selected.some(type => excluded.has(type))) conflict();
  for (const type of selected) if (!KNOWN.has(type) || !supported.has(type)) fail('unsupported_plan_type', 'النوع غير مدعوم في طريقة الإنشاء المختارة.', {type});
  if (mode === 'single' && selected.length !== 1) fail('single_type_required', 'اختيار نوع واحد لا يقبل عدة أنواع.');
  if (mode === 'mixed' && count > 1 && selected.length < 2) fail('mixed_types_required', 'التوزيع المتنوع يحتاج نوعين على الأقل؛ اختر نوعًا واحدًا صراحةً إن أردت.');
  if (mode === 'mixed' && count === 1 && !warnings.some(w => w.code === 'single_question_cannot_mix')) warnings.push({code: 'single_question_cannot_mix', messageAr: 'سؤال واحد لا يحقق تنوع الأنواع؛ راجع النوع المختار.'});
  const pointSlots = pointUnits !== null && Number.isInteger(count) && count >= 1 && count <= 200 && pointUnits >= count
    ? Array.from({length: count}, (_, i) => (Math.floor(pointUnits / count) + (i < pointUnits % count ? 1 : 0)) / 100) : null;
  const difficulty = normalizeQuestionDifficulty(input.difficulty, '');
  let difficultyQuotas = null;
  if (difficulty && ![...QUESTION_DIFFICULTIES, 'mixed'].includes(difficulty)) fail('invalid_difficulty', 'مستوى الصعوبة غير صالح؛ اختر سهلًا أو متوسطًا أو صعبًا أو متنوعًا.');
  if (input.difficultyMix != null) {
    const mix = object(input.difficultyMix) ? Object.fromEntries(QUESTION_DIFFICULTIES.map(k => [k, number(input.difficultyMix[k] ?? 0)])) : null;
    const sum = mix ? Object.values(mix).reduce((a,b) => a+b,0) : 0;
    if (!mix || Object.keys(input.difficultyMix).some(k => !QUESTION_DIFFICULTIES.includes(k)) || Object.values(mix).some(n => !Number.isFinite(n) || n < 0) || (Math.abs(sum - 1) > 1e-7 && Math.abs(sum - 100) > 1e-7)) fail('difficulty_mix_invalid', 'مجموع نسب الصعوبة يجب أن يكون ١٠٠٪ تمامًا.');
    else if (Number.isInteger(count) && count > 0 && count <= 200) difficultyQuotas = allocate(count, QUESTION_DIFFICULTIES, mix);
  } else if (QUESTION_DIFFICULTIES.includes(difficulty) && Number.isInteger(count) && count > 0 && count <= 200) difficultyQuotas = {[difficulty]: count};
  return {ok: errors.length === 0, version: QUESTION_PLAN_VERSION, mode, preset, requestedCount: count, types: selected, typeQuotas,
    totalPoints: pointUnits === null ? null : pointUnits / 100, pointSlots, difficulty, difficultyQuotas, isMixed: selected.length > 1, warnings, errors};
}

export function checkQuestionPlan(questions, plan, {partial = false, checkPoints = true} = {}) {
  const items = Array.isArray(questions) ? questions : [], actual = {};
  for (const q of items) actual[q?.type || 'unknown'] = (actual[q?.type || 'unknown'] || 0) + 1;
  const expected = plan?.typeQuotas || {}, missingTypes = [], excessTypes = [];
  for (const [type, n] of Object.entries(expected)) if ((actual[type] || 0) < n) missingTypes.push({type, requested: n, actual: actual[type] || 0, missing: n - (actual[type] || 0)});
  for (const [type, n] of Object.entries(actual)) if (n > (expected[type] || 0)) excessTypes.push({type, requested: expected[type] || 0, actual: n, excess: n - (expected[type] || 0)});
  const units = items.map(q => cents(q?.points ?? q?.marks ?? 1));
  const actualPoints = units.every(n => n !== null) ? units.reduce((a, b) => a + b, 0) / 100 : null;
  const countMatched = items.length === plan?.requestedCount;
  const actualDifficulties = {}, missingDifficulties = [], excessDifficulties = [];
  for (const q of items) { const key = normalizeQuestionDifficulty(q?.difficulty, 'unknown'); actualDifficulties[key] = (actualDifficulties[key] || 0) + 1; }
  if (plan?.difficultyQuotas) {
    for (const [difficulty, requested] of Object.entries(plan.difficultyQuotas)) if ((actualDifficulties[difficulty] || 0) < requested) missingDifficulties.push({difficulty, requested, actual:actualDifficulties[difficulty] || 0, missing:requested-(actualDifficulties[difficulty] || 0)});
    for (const [difficulty, actual] of Object.entries(actualDifficulties)) if (actual > (plan.difficultyQuotas[difficulty] || 0)) excessDifficulties.push({difficulty, requested:plan.difficultyQuotas[difficulty] || 0, actual, excess:actual-(plan.difficultyQuotas[difficulty] || 0)});
  }
  const pointsMatched = !checkPoints || plan?.totalPoints == null || (actualPoints !== null && Math.abs(actualPoints - plan.totalPoints) < 1e-8);
  const difficultyMatched = !missingDifficulties.length && !excessDifficulties.length;
  const valid = plan?.ok !== false && !excessTypes.length && !excessDifficulties.length && (!checkPoints || units.every(n => n !== null));
  return {ok: Boolean(valid && (partial || (countMatched && !missingTypes.length && difficultyMatched && pointsMatched))), complete: Boolean(valid && countMatched && !missingTypes.length && difficultyMatched && pointsMatched), countMatched, pointsMatched, difficultyMatched, requestedCount: plan?.requestedCount, actualCount: items.length, requestedPoints: plan?.totalPoints ?? null, actualPoints, expectedTypes: expected, actualTypes: actual, missingTypes, excessTypes, expectedDifficulties:plan?.difficultyQuotas || null, actualDifficulties, missingDifficulties, excessDifficulties};
}

export function getQuestionPlanBatch(plan, accepted = [], limit = 30) {
  if (!plan?.ok) { const error = new RangeError('خطة الأسئلة غير صالحة.'); error.code = 'invalid_question_plan'; throw error; }
  const checked = checkQuestionPlan(accepted, plan, {partial: true, checkPoints: false});
  const remaining = checked.missingTypes;
  const quotas = Object.fromEntries(remaining.map(r => [r.type, r.missing]));
  const count = Math.min(Math.max(0, Math.floor(limit)), remaining.reduce((n, r) => n + r.missing, 0));
  const typeQuotas = count ? allocate(count, Object.keys(quotas), quotas, false, quotas) : {};
  const difficultyCaps = Object.fromEntries(checked.missingDifficulties.map(r => [r.difficulty, r.missing]));
  const difficultyQuotas = count && Object.keys(difficultyCaps).length ? allocate(count, Object.keys(difficultyCaps), difficultyCaps, false, difficultyCaps) : null;
  return {count, types: Object.keys(typeQuotas), typeQuotas, difficultyQuotas};
}

export function distributeQuestionPoints(questions, totalPoints, {count = questions?.length} = {}) {
  if (!Array.isArray(questions) || !questions.length) return [];
  const units = cents(totalPoints);
  if (!Number.isInteger(count) || count < questions.length || count > 200 || units === null || units < count) {
    const error = new RangeError('مجموع الدرجات لا يسمح بتوزيع موجب بدقة جزء من مئة.');
    error.code = units === null ? 'invalid_total_points' : 'total_points_too_small'; throw error;
  }
  return questions.map((q, i) => {
    const points = (Math.floor(units / count) + (i < units % count ? 1 : 0)) / 100;
    const out = {...q, points};
    if (Array.isArray(q.subQuestions) && q.subQuestions.length) out.subQuestions = distributeQuestionPoints(q.subQuestions, points);
    if (Array.isArray(q.rubric) && q.rubric.length) {
      // Do not expand an unweighted legacy string into a character map, or
      // assign the entire score to the known part of an incomplete rubric.
      const {rows} = inspectQuestionRubric(q);
      if (rows) {
        const active = rows.map((c, j) => [String(j), c.max]);
        const budget = Math.round(points * 100);
        if (budget < active.length) { const error = new RangeError('الدرجة أصغر من عدد معايير التصحيح الموجبة.'); error.code = 'rubric_points_too_small'; throw error; }
        const scaled = allocate(budget, active.map(([k]) => k), Object.fromEntries(active), true);
        out.rubric = rows.map((c, j) => ({...c, max: scaled[j] / 100}));
      }
    }
    return out;
  });
}

// Paper exports preserve the original relative weights. The teacher may request
// a new total; allocate whole cents with a positive minimum for every question.
export function distributeProportionalPoints(weights, totalPoints = null) {
  if (!Array.isArray(weights) || !weights.length) return [];
  const units = weights.map(value => cents(value));
  if (units.some(n => n === null)) throw Object.assign(new RangeError('كل سؤال يحتاج درجة موجبة بدقة جزء من مئة.'), {code:'invalid_question_points'});
  if (totalPoints === null || totalPoints === undefined || totalPoints === '') return units.map(n => n / 100);
  const requested = number(totalPoints), target = Math.round(requested * 100);
  if (!Number.isSafeInteger(target) || Math.abs(requested * 100 - target) > 1e-7 || target < units.length) throw Object.assign(new RangeError('المجموع المخصص لا يكفي لإعطاء كل سؤال درجة موجبة بدقة جزء من مئة.'), {code:'total_points_too_small'});
  const sum = units.reduce((a,b) => a+b,0), ideal = units.map(n => target*n/sum);
  const out = ideal.map(n => Math.max(1, Math.floor(n)));
  let diff = target-out.reduce((a,b) => a+b,0);
  while(diff !== 0) {
    const direction = diff > 0 ? 1 : -1;
    const order = out.map((n,i) => i).filter(i => direction > 0 || out[i] > 1).sort((a,b) => direction*((ideal[b]-out[b])-(ideal[a]-out[a])) || a-b);
    if (!order.length) throw new RangeError('تعذّر توزيع الدرجة المخصصة.');
    for(const i of order) { if(!diff) break; out[i]+=direction; diff-=direction; }
  }
  return out.map(n => n/100);
}

// Compare declared metadata, never infer curriculum or cognitive classification
// from a model label. A human acknowledgement cannot erase missing evidence.
export function assessBlueprintCompliance(spec, questions = [], teacherReviewed = false) {
  if (!spec?.blueprint) return null;
  const blueprint = spec.blueprint, qs = Array.isArray(questions) ? questions : [];
  const levels = ['remember', 'understand', 'apply', 'analyze'];
  const rows = Array.isArray(blueprint.unitQuotas) ? blueprint.unitQuotas : [];
  const numeric = v => v == null || v === '' ? null : Number(normalizeQuestionDigits(v));
  const round = n => Math.round(n * 100) / 100;
  const points = q => numeric(q.points ?? 1);
  const key = q => String(q.unitId || '').trim();
  const level = q => String(q.bloomLevel || q.bloom || '').trim();
  const expectedUnits = new Set(rows.map(r => String(r.unitId || '').trim()).filter(Boolean));
  const missing = {
    unitId: qs.filter(q => !key(q)).length,
    unitReference: rows.filter(r => !r.unitId).length,
    bloomLevel: qs.filter(q => !levels.includes(level(q))).length,
    points: qs.filter(q => !Number.isFinite(points(q)) || points(q) <= 0).length,
    learningOutcomeId: qs.filter(q => !q.learningOutcomeId).length,
    learningOutcomeReference: rows.filter(r => !r.learningOutcomeId).length,
  };
  const outOfScopeQuestionIds = qs.filter(q => key(q) && !expectedUnits.has(key(q))).map(q => String(q.id || ''));
  const actualPoints = round(qs.reduce((n,q) => n + (Number.isFinite(points(q)) ? points(q) : 0), 0));
  const requestedCount = numeric(spec.requestedCount) ?? rows.reduce((n,r) => n + (numeric(r.questions) || 0), 0);
  const requestedTotalPoints = numeric(spec.totalPoints) ?? rows.reduce((n,r) => n + (numeric(r.marks) || 0), 0);
  const countMatched = qs.length === requestedCount;
  const totalPointsMatched = !missing.points && Math.abs(actualPoints - requestedTotalPoints) < 0.01;
  const unitRows = rows.map(r => {
    const selected = r.unitId ? qs.filter(q => key(q) === String(r.unitId)) : [];
    const sum = round(selected.reduce((n,q) => n + (Number.isFinite(points(q)) ? points(q) : 0), 0));
    return {
      unitId: r.unitId || '', title: r.title || r.unitId || '', learningOutcomeId: r.learningOutcomeId || '',
      requestedCount: numeric(r.questions), actualCount: selected.length, countDelta: selected.length - (numeric(r.questions) || 0),
      requestedPoints: numeric(r.marks), actualPoints: sum, pointsDelta: round(sum - (numeric(r.marks) || 0)),
      questionIds: selected.map(q => String(q.id || '')),
      missingBloomCount: selected.filter(q => !levels.includes(level(q))).length,
      outcomeMismatchIds: r.learningOutcomeId ? selected.filter(q => q.learningOutcomeId && q.learningOutcomeId !== r.learningOutcomeId).map(q => String(q.id || '')) : [],
      cells: levels.map(l => {
        const cell = selected.filter(q => level(q) === l);
        return {level:l, requestedCount:numeric(r[l]), actualCount:cell.length, countDelta:cell.length - (numeric(r[l]) || 0), actualPoints:round(cell.reduce((n,q) => n + (Number.isFinite(points(q)) ? points(q) : 0),0)), requestedPoints:null, pointsDelta:null, pointsExpectation:'not_specified_by_blueprint'};
      }),
    };
  });
  const unverifiedDimensions = ['semantic_curriculum_alignment', 'cognitive_classification'];
  const mismatchedDimensions = [];
  if (missing.unitId || missing.unitReference) unverifiedDimensions.push('unit_distribution', 'unit_marks');
  else {
    if (outOfScopeQuestionIds.length || unitRows.some(r => r.countDelta !== 0)) mismatchedDimensions.push('unit_distribution');
    if (!missing.points && unitRows.some(r => Math.abs(r.pointsDelta) >= 0.01)) mismatchedDimensions.push('unit_marks');
  }
  if (missing.points && !unverifiedDimensions.includes('unit_marks')) unverifiedDimensions.push('unit_marks');
  if (missing.unitId || missing.unitReference || missing.bloomLevel) unverifiedDimensions.push('cognitive_distribution');
  else if (unitRows.some(r => r.cells.some(c => c.countDelta !== 0))) mismatchedDimensions.push('cognitive_distribution');
  if (missing.learningOutcomeId || missing.learningOutcomeReference || missing.unitId) unverifiedDimensions.push('learning_outcomes');
  if (unitRows.some(r => r.outcomeMismatchIds.length)) mismatchedDimensions.push('learning_outcomes');
  const typeRows = Object.entries(blueprint.typeQuotas || {}).map(([type,expected]) => ({type,requestedCount:Number(expected),actualCount:qs.filter(q => q.type === type).length}));
  if (typeRows.some(r => r.actualCount !== r.requestedCount) || (typeRows.length && qs.some(q => !Object.hasOwn(blueprint.typeQuotas,q.type)))) mismatchedDimensions.push('type_distribution');
  const numericalMatch = countMatched && totalPointsMatched && !mismatchedDimensions.length;
  const reviewed = teacherReviewed === true && numericalMatch;
  return {
    status:reviewed ? 'teacher_reviewed' : 'needs_review', matched:reviewed ? null : false,
    automaticMatchVerified:false, semanticMatchVerified:false,
    metadataMatches:numericalMatch && !Object.values(missing).some(Boolean),
    teacherReviewed:reviewed, teacherAcknowledged:teacherReviewed === true,
    requestedCount, actualCount:qs.length, requestedTotalPoints, actualPoints,
    countMatched,totalPointsMatched,requestedUnitIds:spec.unitIds || [...expectedUnits],requested:blueprint,
    unitRows,typeRows,missing,outOfScopeQuestionIds,mismatchedDimensions,unverifiedDimensions,
    countBasis:'top_level_questions_with_composite_points',
    noteAr:mismatchedDimensions.length
      ? 'توجد فروق مثبتة في توزيع بيانات الجدول؛ صحّح الأسئلة أو حصص الجدول قبل الاعتماد. مراجعة المعلم لا تمحو هذه الفروق.'
      : reviewed
        ? 'أقر المعلم المراجعة. تبقى البيانات الناقصة والمطابقة التربوية غير المثبتة ظاهرة؛ مقارنة الوسوم لا تثبت صحة تصنيف المحتوى.'
        : 'يعرض الجدول الأعداد والدرجات الفعلية وانحرافها. راجع البيانات الناقصة وتصنيف المحتوى قبل اعتماد الاختبار.',
  };
}
