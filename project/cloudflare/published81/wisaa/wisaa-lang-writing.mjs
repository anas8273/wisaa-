// Interactive Learning, Language Lab, 6-Stage Writing Coach, and Tiered Differentiation Engine
// for Wisa'a (وِساع).
// Pure ESM — zero node:* imports; compatible with Cloudflare Workers and Node 22+.
// Persistence: D1 tables `wisaa_language_progress` and `wisaa_writing_drafts` (wisaa-schema-v2.sql).
// Strict honesty invariants:
//  - Viewing never promotes to completion or mastery.
//  - Listening requires verified audio playback (audioPlayed === true).
//  - Independent mastery requires a full deterministic round score without assistance (max_score >= 3).
//  - Curriculum rounds never leak answers in question payloads.
//  - Writing coach never replaces student text with AI text and never uses AI-content detectors.
//  - Tiered differentiation preserves exact objective, core facts, and vocabulary, never claims
//    psychometric equivalence, and never applies English readability formulas as Arabic grade levels.

import {WisaaError, newId} from './wisaa-http.mjs';
import {
  ALPHABET_DATA,
  PHONICS_MINIMAL_PAIRS,
  CURRICULUM_BOOKS,
  LANGUAGE_LAB_DISCLAIMER_AR,
} from './language-lab-data.mjs';

export const LANGUAGE_MASTERY_STATES = Object.freeze([
  'viewed',
  'listened',
  'completed',
  'independent_mastery',
]);

export const LANGUAGE_MASTERY_LABELS_AR = Object.freeze({
  viewed: 'تم العرض فقط',
  listened: 'تم الاستماع الفعلي',
  completed: 'مكتمل (تحتاج محاولة مستقلة كاملة للإتقان)',
  independent_mastery: 'إتقان مستقل',
});

export const WRITING_STAGES = Object.freeze([
  'understand',
  'outline',
  'draft',
  'feedback',
  'revision',
  'submitted',
]);

export const WRITING_STAGE_LABELS_AR = Object.freeze({
  understand: '1. فهم المطلوب',
  outline: '2. بناء المخطط',
  draft: '3. كتابة المسودة',
  feedback: '4. مراجعة الملاحظات',
  revision: '5. التنقيح والتحسين',
  submitted: '6. التسليم النهائي',
});

const WRITING_STAGE_GUIDANCE_AR = Object.freeze({
  understand: 'حدّد فكرة الموضوع الرئيسية والجمهور المستهدف والنقاط التي تريد تغطيتها بكلماتك.',
  outline: 'رتّب أفكارك في نقاط: جملة افتتاحية، فكرتان أو ثلاث مدعومة بأمثلة، وخاتمة موجزة.',
  draft: 'اكتب مسودتك الكاملة بأسلوبك الشخصي دون توقف عند التفاصيل الدقيقة؛ ستراجعها في الخطوة التالية.',
  feedback: 'اطّلع على الملاحظات الإرشادية المرتبطة بمواضع الجمل، وحدّد ما ستطوّره بنفسك.',
  revision: 'نقّح جملك وأضف الأدلة والروابط المناسبة، ثم قارن تطور مسودتك عبر سجل النسخ.',
  submitted: 'سُلّمت النسخة النهائية مع حفظ كامل سجل مراجعاتك لإظهار تطور كتابتك.',
});

const BOOK_IDS = Object.freeze(['we-can', 'top-goal', 'super-goal', 'mega-goal']);
const BOOK_MAP = new Map(CURRICULUM_BOOKS.map(b => [b.id, b]));
const ALPHABET_MAP = new Map(ALPHABET_DATA.map(a => [a.upper, a]));
const PHONICS_MAP = new Map(PHONICS_MINIMAL_PAIRS.map(p => [p.id, p]));

const MAX_ITEM_KEY_LEN = 120;
const MAX_PROMPT_TITLE_LEN = 200;
const MAX_DRAFT_TEXT_LEN = 30000;
const MAX_REVISIONS_JSON_LEN = 150000;

// ---------- Shared helpers ----------

function requireDbArg(db) {
  if (!db || typeof db.prepare !== 'function') {
    throw new WisaaError(503, 'storage_unavailable', 'قاعدة البيانات غير مهيأة لهذه البيئة؛ لا يمكن حفظ البيانات.');
  }
  return db;
}

function resolveLearnerId(learnerId) {
  const raw = typeof learnerId === 'object' && learnerId !== null ? learnerId.id : learnerId;
  const id = String(raw || '').trim();
  if (!id || id.length > 120) {
    throw new WisaaError(401, 'learner_session_required', 'ابدأ جلسة تعلم أولًا.');
  }
  return id;
}

function resolveNow(now) {
  const n = Number(now);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : Date.now();
}

function stripArabicDiacritics(text) {
  return String(text ?? '').replace(/[\u064B-\u065F\u0670\u0640]/g, '');
}

function normAr(text) {
  return stripArabicDiacritics(text)
    .trim()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ');
}

function normEn(text) {
  return String(text ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function fnv1a32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function shortHash(str) {
  const a = fnv1a32(str).toString(16).padStart(8, '0');
  const b = fnv1a32(str + '#w2').toString(16).padStart(8, '0');
  return a + b.slice(0, 4);
}

function deterministicShuffle(list, seedStr) {
  const arr = [...list];
  let state = fnv1a32(seedStr) || 1;
  const nextU32 = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state >>> 0;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = nextU32() % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function scrambleWordDeterministic(word, seedStr) {
  const letters = [...String(word).toLowerCase()];
  if (letters.length < 2) return letters;
  const distinct = new Set(letters).size;
  if (distinct < 2) return letters;
  let scrambled = deterministicShuffle(letters, seedStr);
  if (scrambled.join('') === letters.join('')) {
    // Deterministic cyclic shift guarantees scrambled order differs from answer.
    scrambled = [...letters.slice(1), letters[0]];
    if (scrambled.join('') === letters.join('')) {
      const swapIdx = letters.findIndex(ch => ch !== letters[0]);
      if (swapIdx > 0) {
        scrambled = [...letters];
        scrambled[0] = letters[swapIdx];
        scrambled[swapIdx] = letters[0];
      }
    }
  }
  return scrambled;
}

function maskTargetWord(example, wordEn) {
  const sentence = String(example || '').trim();
  if (!sentence || !wordEn) return sentence;
  const re = new RegExp(`\\b${escapeRegExp(wordEn)}\\b`, 'gi');
  return sentence.replace(re, '____');
}

function findBookAndUnit(bookId, unitId, {requireUnitId = false} = {}) {
  const bId = String(bookId || '').trim();
  const book = BOOK_MAP.get(bId);
  if (!book) {
    throw new WisaaError(404, 'book_not_found', 'الكتاب المطلوب غير موجود في محتوى مختبر اللغة.');
  }
  const uId = String(unitId || '').trim();
  if (!uId) {
    if (requireUnitId) {
      throw new WisaaError(400, 'unit_id_required', 'معرّف الوحدة الدراسية مطلوب.');
    }
    const firstUnit = book.units[0];
    if (!firstUnit) {
      throw new WisaaError(404, 'unit_not_found', 'لا توجد وحدات متاحة في هذا الكتاب.');
    }
    return {book, unit: firstUnit};
  }
  const unit = book.units.find(u => u.id === uId);
  if (!unit) {
    throw new WisaaError(404, 'unit_not_found', 'الوحدة الدراسية غير موجودة في هذا الكتاب.');
  }
  return {book, unit};
}

function collectDistractorPool(field, excludeSet, seedStr, needed) {
  if (needed <= 0) return [];
  const candidates = [];
  for (const b of CURRICULUM_BOOKS) {
    for (const u of b.units) {
      for (const w of u.words) {
        const val = w[field];
        if (val && !excludeSet.has(val) && !candidates.includes(val)) candidates.push(val);
      }
    }
  }
  return deterministicShuffle(candidates, seedStr).slice(0, needed);
}

function buildRoundInternal(book, unit) {
  const words = Array.isArray(unit.words) ? unit.words : [];
  if (!words.length) {
    throw new WisaaError(422, 'unit_has_no_words', 'لا توجد مفردات متاحة لهذه الوحدة.');
  }
  const arPool = [...new Set(words.map(w => w.ar))];
  const enPool = [...new Set(words.map(w => w.en))];

  const answerKeyById = new Map();

  // Activity 1: Word-to-Arabic match
  const wordToArabic = words.map((w, idx) => {
    const id = 'm_' + shortHash(`${book.id}:${unit.id}:match:${w.en}`);
    const baseOpts = [...arPool];
    if (baseOpts.length < 4) {
      baseOpts.push(...collectDistractorPool('ar', new Set(baseOpts), `${book.id}:${unit.id}:ar_dist:${idx}`, 4 - baseOpts.length));
    }
    const options = deterministicShuffle(baseOpts, `${book.id}:${unit.id}:match_opts:${w.en}:${idx}`);
    answerKeyById.set(id, {id, kind: 'word_to_arabic', wordEn: w.en, expectedAr: w.ar, expectedEn: w.en});
    return {
      id,
      kind: 'word_to_arabic',
      wordEn: w.en,
      pos: w.pos,
      promptAr: 'اختر المعنى العربي الصحيح للكلمة الإنجليزية.',
      options,
    };
  });

  // Activity 2: Reverse flashcard check (Arabic meaning -> English word, shuffled order)
  const reverseOrder = deterministicShuffle(words.map((w, idx) => ({w, idx})), `${book.id}:${unit.id}:reverse_order`);
  const reverseFlashcard = reverseOrder.map(({w, idx}) => {
    const id = 'r_' + shortHash(`${book.id}:${unit.id}:reverse:${w.en}`);
    const baseOpts = [...enPool];
    if (baseOpts.length < 4) {
      baseOpts.push(...collectDistractorPool('en', new Set(baseOpts), `${book.id}:${unit.id}:en_dist:${idx}`, 4 - baseOpts.length));
    }
    const options = deterministicShuffle(baseOpts, `${book.id}:${unit.id}:reverse_opts:${w.ar}:${idx}`);
    answerKeyById.set(id, {id, kind: 'reverse_flashcard', wordEn: w.en, expectedAr: w.ar, expectedEn: w.en});
    return {
      id,
      kind: 'reverse_flashcard',
      meaningAr: w.ar,
      pos: w.pos,
      maskedExample: maskTargetWord(w.example, w.en),
      promptAr: 'اختر الكلمة الإنجليزية المطابقة للمعنى العربي.',
      options,
    };
  });

  // Activity 3: Spelling letter scramble (Arabic meaning + scrambled letters, shuffled order)
  const scrambleOrder = deterministicShuffle(words.map((w, idx) => ({w, idx})), `${book.id}:${unit.id}:scramble_order`);
  const spellingScramble = scrambleOrder.map(({w, idx}) => {
    const id = 's_' + shortHash(`${book.id}:${unit.id}:scramble:${w.en}`);
    const scrambledLetters = scrambleWordDeterministic(w.en, `${book.id}:${unit.id}:letters:${w.en}:${idx}`);
    answerKeyById.set(id, {id, kind: 'spelling_scramble', wordEn: w.en, expectedAr: w.ar, expectedEn: w.en});
    return {
      id,
      kind: 'spelling_scramble',
      meaningAr: w.ar,
      pos: w.pos,
      maskedExample: maskTargetWord(w.example, w.en),
      letterCount: w.en.length,
      scrambledLetters,
      promptAr: 'رتّب الحروف التالية لتكوين الكلمة الإنجليزية الصحيحة.',
    };
  });

  return {
    publicRound: {
      roundId: `round:${book.id}:${unit.id}`,
      itemKey: `round:${book.id}:${unit.id}`,
      bookId: book.id,
      bookTitle: book.title,
      stageAr: book.stageAr,
      unitId: unit.id,
      unitTitle: unit.title,
      alignmentStatus: book.alignmentStatus,
      disclaimerAr: book.disclaimerAr || LANGUAGE_LAB_DISCLAIMER_AR,
      wordCount: words.length,
      activities: {
        wordToArabic,
        reverseFlashcard,
        spellingScramble,
      },
      questions: [...wordToArabic, ...reverseFlashcard, ...spellingScramble],
      totalQuestions: wordToArabic.length + reverseFlashcard.length + spellingScramble.length,
      masteryRuleAr: 'يتحقق الإتقان المستقل فقط عند إحراز الدرجة الكاملة في الجولة دون مساعدة (3 بنود فأكثر).',
    },
    answerKeyById,
    activityKeys: {
      word_to_arabic: wordToArabic.map(q => q.id),
      reverse_flashcard: reverseFlashcard.map(q => q.id),
      spelling_scramble: spellingScramble.map(q => q.id),
    },
  };
}

// ---------- 1. Language Lab Service ----------

/**
 * Builds a deterministic interactive round from CURRICULUM_BOOKS without leaking answers.
 * Returns ONLY one requested activity (`word_to_arabic` | `reverse_flashcard` | `spelling_scramble`)
 * per call so `wordEn`, `meaningAr`, and `scrambledLetters` of the same word set are never paired
 * together in a single response payload.
 */
export function getCurriculumRound(bookId, unitId, activity = 'word_to_arabic') {
  const {book, unit} = findBookAndUnit(bookId, unitId, {requireUnitId: false});
  const built = buildRoundInternal(book, unit).publicRound;
  const mode = ['word_to_arabic', 'reverse_flashcard', 'spelling_scramble'].includes(String(activity || '').trim())
    ? String(activity).trim()
    : 'word_to_arabic';
  const filteredActivities = mode === 'word_to_arabic'
    ? {wordToArabic: built.activities.wordToArabic}
    : mode === 'reverse_flashcard'
      ? {reverseFlashcard: built.activities.reverseFlashcard}
      : {spellingScramble: built.activities.spellingScramble};
  const questions = mode === 'word_to_arabic'
    ? built.activities.wordToArabic
    : mode === 'reverse_flashcard'
      ? built.activities.reverseFlashcard
      : built.activities.spellingScramble;
  return {
    ...built,
    activity: mode,
    availableActivities: ['word_to_arabic', 'reverse_flashcard', 'spelling_scramble'],
    activities: filteredActivities,
    questions,
    totalQuestions: questions.length,
  };
}

function resolveProgressTarget(body) {
  let bookId = body?.bookId ? String(body.bookId).trim() : null;
  let unitId = body?.unitId ? String(body.unitId).trim() : null;
  let itemKey = body?.itemKey ? String(body.itemKey).trim() : '';

  if (!itemKey) {
    if (body?.letter) {
      const upper = String(body.letter).trim().toUpperCase();
      if (!ALPHABET_MAP.has(upper)) {
        throw new WisaaError(404, 'letter_not_found', 'الحرف المطلوب غير موجود في قائمة الحروف.');
      }
      itemKey = `letter:${upper}`;
    } else if (body?.phonicsId) {
      const pid = String(body.phonicsId).trim();
      if (!PHONICS_MAP.has(pid)) {
        throw new WisaaError(404, 'phonics_pair_not_found', 'الزوج الصوتي غير موجود.');
      }
      itemKey = `phonics:${pid}`;
    } else if (bookId && unitId && body?.wordEn) {
      itemKey = `word:${bookId}:${unitId}:${normEn(body.wordEn)}`;
    } else if (bookId && unitId) {
      itemKey = `round:${bookId}:${unitId}`;
    }
  }

  if (!itemKey) {
    throw new WisaaError(400, 'item_key_required', 'معرّف العنصر مطلوب لتسجيل تقدم مختبر اللغة.');
  }
  if (itemKey.length > MAX_ITEM_KEY_LEN) {
    throw new WisaaError(400, 'item_key_too_long', 'معرّف العنصر يتجاوز الطول المسموح.');
  }

  // Infer bookId/unitId from canonical itemKey if not explicitly provided.
  if (!bookId) {
    const m = /^(?:round|word|unit):(we-can|top-goal|super-goal|mega-goal):([a-z0-9-]+)(?::|$)/i.exec(itemKey);
    if (m) {
      bookId = m[1].toLowerCase();
      if (!unitId) unitId = m[2];
    }
  }
  if (bookId && !BOOK_MAP.has(bookId)) {
    throw new WisaaError(404, 'book_not_found', 'الكتاب المطلوب غير موجود في مختبر اللغة.');
  }
  if (bookId && unitId) {
    const book = BOOK_MAP.get(bookId);
    if (!book.units.some(u => u.id === unitId)) {
      throw new WisaaError(404, 'unit_not_found', 'الوحدة الدراسية غير موجودة في هذا الكتاب.');
    }
  }
  return {itemKey, bookId, unitId};
}

function gradeCurriculumAnswers(book, unit, answers, requestedActivity = null) {
  if (!Array.isArray(answers) || !answers.length) {
    throw new WisaaError(422, 'round_answers_required', 'أرسل إجابات الجولة أولًا؛ لا يُسجل الإتمام بدون محاولة فعلية.');
  }
  const capped = answers.slice(0, 100);
  const usesQuestionIds = capped.some(a => a && typeof a === 'object' && typeof a.questionId === 'string' && a.questionId.trim());

  if (!usesQuestionIds) {
    // Standard word-to-Arabic round grading: answers: [{ wordEn, chosenAr }]
    const wordMap = new Map(unit.words.map(w => [normEn(w.en), w]));
    const submittedByWord = new Map();
    const ignoredDuplicates = [];
    const unknownAnswers = [];

    for (const ans of capped) {
      const wordEnRaw = String(ans?.wordEn ?? ans?.en ?? '').trim();
      const key = normEn(wordEnRaw);
      const chosenAr = String(ans?.chosenAr ?? ans?.answer ?? '').trim();
      if (!wordMap.has(key)) {
        unknownAnswers.push({wordEn: wordEnRaw, chosenAr, reason: 'word_not_in_unit'});
        continue;
      }
      if (submittedByWord.has(key)) {
        ignoredDuplicates.push(wordEnRaw);
        continue;
      }
      submittedByWord.set(key, chosenAr);
    }

    let score = 0;
    const results = unit.words.map(w => {
      const key = normEn(w.en);
      const hasAnswer = submittedByWord.has(key);
      const chosenAr = hasAnswer ? submittedByWord.get(key) : '';
      const correct = hasAnswer && normAr(chosenAr) === normAr(w.ar);
      if (correct) score++;
      return {
        wordEn: w.en,
        chosenAr: hasAnswer ? chosenAr : null,
        expectedAr: w.ar,
        correct,
      };
    });

    return {
      gradingMode: 'word_to_arabic',
      score,
      maxScore: unit.words.length,
      results,
      ignoredDuplicates,
      unknownAnswers,
    };
  }

  // Interactive round questionId grading (supports word_to_arabic, reverse_flashcard, spelling_scramble)
  const {answerKeyById, activityKeys} = buildRoundInternal(book, unit);
  const submittedById = new Map();
  const ignoredDuplicates = [];
  const unknownAnswers = [];
  const seenKinds = new Set();

  for (const ans of capped) {
    const qid = String(ans?.questionId || '').trim();
    const keyEntry = answerKeyById.get(qid);
    if (!keyEntry) {
      unknownAnswers.push({questionId: qid, reason: 'question_not_in_round'});
      continue;
    }
    if (submittedById.has(qid)) {
      ignoredDuplicates.push(qid);
      continue;
    }
    seenKinds.add(keyEntry.kind);
    submittedById.set(qid, ans);
  }

  let expectedIds;
  if (requestedActivity && activityKeys[requestedActivity]) {
    expectedIds = activityKeys[requestedActivity];
  } else if (seenKinds.size === 1) {
    const onlyKind = [...seenKinds][0];
    expectedIds = activityKeys[onlyKind];
  } else {
    expectedIds = [...answerKeyById.keys()];
  }

  let score = 0;
  const results = expectedIds.map(qid => {
    const keyEntry = answerKeyById.get(qid);
    const ans = submittedById.get(qid);
    let chosen = null;
    let correct = false;
    if (ans) {
      if (keyEntry.kind === 'word_to_arabic') {
        chosen = String(ans.chosenAr ?? ans.answer ?? '').trim();
        correct = normAr(chosen) === normAr(keyEntry.expectedAr);
      } else {
        chosen = String(ans.chosenEn ?? ans.spelledEn ?? ans.answer ?? '').trim();
        correct = normEn(chosen) === normEn(keyEntry.expectedEn);
      }
    }
    if (correct) score++;
    return {
      questionId: qid,
      kind: keyEntry.kind,
      chosen,
      expected: keyEntry.kind === 'word_to_arabic' ? keyEntry.expectedAr : keyEntry.expectedEn,
      correct,
    };
  });

  return {
    gradingMode: seenKinds.size === 1 ? [...seenKinds][0] : 'full_round',
    score,
    maxScore: expectedIds.length,
    results,
    ignoredDuplicates,
    unknownAnswers,
  };
}

/**
 * Persists Language Lab progress in `wisaa_language_progress` with strict honesty rules:
 *  - `viewed`: records `viewed_at` only; never promotes state beyond `'viewed'`.
 *  - `listened`: requires `audioPlayed === true`; otherwise returns recorded:false without DB promotion.
 *  - `round_completed`: deterministically grades answers against CURRICULUM_BOOKS; promotes to
 *    `'independent_mastery'` ONLY when `score === max_score && assisted !== true && max_score >= 3`.
 */
export async function recordLanguageProgress(db, learnerId, body = {}, now = Date.now()) {
  requireDbArg(db);
  const lid = resolveLearnerId(learnerId);
  const ts = resolveNow(now);
  const payload = body && typeof body === 'object' ? body : {};
  const event = String(payload.event || payload.action || '').trim();

  if (!['viewed', 'listened', 'round_completed'].includes(event)) {
    throw new WisaaError(
      400,
      'invalid_language_event',
      'نوع حدث مختبر اللغة غير صالح؛ القيم المسموحة: viewed أو listened أو round_completed.',
    );
  }

  if (event === 'viewed') {
    const {itemKey, bookId, unitId} = resolveProgressTarget(payload);
    const existing = await db.prepare(
      'SELECT item_key, book_id, unit_id, viewed_at, listened_at, completed_at, mastery_state, score, max_score FROM wisaa_language_progress WHERE learner_id=? AND item_key=?',
    ).bind(lid, itemKey).first();

    const viewedAt = existing?.viewed_at ?? ts;
    // Strict honesty: viewed NEVER promotes to listened/completed/independent_mastery;
    // if already higher from prior genuine evidence, keep existing state intact.
    const masteryState = existing ? existing.mastery_state : 'viewed';
    const nextBookId = bookId ?? existing?.book_id ?? null;
    const nextUnitId = unitId ?? existing?.unit_id ?? null;

    await db.prepare(
      `INSERT INTO wisaa_language_progress
        (learner_id, item_key, book_id, unit_id, viewed_at, listened_at, completed_at, mastery_state, score, max_score, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(learner_id, item_key) DO UPDATE SET
        book_id=COALESCE(excluded.book_id, wisaa_language_progress.book_id),
        unit_id=COALESCE(excluded.unit_id, wisaa_language_progress.unit_id),
        viewed_at=COALESCE(wisaa_language_progress.viewed_at, excluded.viewed_at),
        updated_at=excluded.updated_at`,
    ).bind(
      lid,
      itemKey,
      nextBookId,
      nextUnitId,
      viewedAt,
      existing?.listened_at ?? null,
      existing?.completed_at ?? null,
      masteryState,
      existing?.score ?? null,
      existing?.max_score ?? null,
      ts,
    ).run();

    return {
      recorded: true,
      event: 'viewed',
      itemKey,
      bookId: nextBookId,
      unitId: nextUnitId,
      masteryState,
      masteryLabelAr: LANGUAGE_MASTERY_LABELS_AR[masteryState],
      viewedAt,
      listenedAt: existing?.listened_at ?? null,
      completedAt: existing?.completed_at ?? null,
      score: existing?.score ?? null,
      maxScore: existing?.max_score ?? null,
      updatedAt: ts,
    };
  }

  if (event === 'listened') {
    const {itemKey, bookId, unitId} = resolveProgressTarget(payload);
    const existing = await db.prepare(
      'SELECT item_key, book_id, unit_id, viewed_at, listened_at, completed_at, mastery_state, score, max_score FROM wisaa_language_progress WHERE learner_id=? AND item_key=?',
    ).bind(lid, itemKey).first();

    // Strict honesty: failed or unverified audio playback NEVER records or promotes listened state.
    if (payload.audioPlayed !== true) {
      return {
        recorded: false,
        reason: 'audio_playback_failed',
        messageAr: 'تعذر تشغيل الصوت؛ لم يُسجل إتمام الاستماع.',
        itemKey,
        bookId: bookId ?? existing?.book_id ?? null,
        unitId: unitId ?? existing?.unit_id ?? null,
        masteryState: existing?.mastery_state ?? null,
      };
    }

    const viewedAt = existing?.viewed_at ?? ts;
    const listenedAt = ts;
    const keepHigher = existing && (existing.mastery_state === 'completed' || existing.mastery_state === 'independent_mastery');
    const masteryState = keepHigher ? existing.mastery_state : 'listened';
    const nextBookId = bookId ?? existing?.book_id ?? null;
    const nextUnitId = unitId ?? existing?.unit_id ?? null;

    await db.prepare(
      `INSERT INTO wisaa_language_progress
        (learner_id, item_key, book_id, unit_id, viewed_at, listened_at, completed_at, mastery_state, score, max_score, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(learner_id, item_key) DO UPDATE SET
        book_id=COALESCE(excluded.book_id, wisaa_language_progress.book_id),
        unit_id=COALESCE(excluded.unit_id, wisaa_language_progress.unit_id),
        viewed_at=COALESCE(wisaa_language_progress.viewed_at, excluded.viewed_at),
        listened_at=excluded.listened_at,
        mastery_state=excluded.mastery_state,
        updated_at=excluded.updated_at`,
    ).bind(
      lid,
      itemKey,
      nextBookId,
      nextUnitId,
      viewedAt,
      listenedAt,
      existing?.completed_at ?? null,
      masteryState,
      existing?.score ?? null,
      existing?.max_score ?? null,
      ts,
    ).run();

    return {
      recorded: true,
      event: 'listened',
      itemKey,
      bookId: nextBookId,
      unitId: nextUnitId,
      masteryState,
      masteryLabelAr: LANGUAGE_MASTERY_LABELS_AR[masteryState],
      viewedAt,
      listenedAt,
      completedAt: existing?.completed_at ?? null,
      score: existing?.score ?? null,
      maxScore: existing?.max_score ?? null,
      updatedAt: ts,
    };
  }

  // event === 'round_completed'
  const {book, unit} = findBookAndUnit(payload.bookId, payload.unitId, {requireUnitId: true});
  // Always derive canonical itemKey server-side from the graded book & unit to prevent cross-book spoofing.
  const itemKey = `round:${book.id}:${unit.id}`;

  const graded = gradeCurriculumAnswers(book, unit, payload.answers, payload.activity || payload.taskType || null);
  const assisted = payload.assisted === true;
  const independentMastery = graded.score === graded.maxScore && assisted !== true && graded.maxScore >= 3;
  const masteryState = independentMastery ? 'independent_mastery' : 'completed';

  const existing = await db.prepare(
    'SELECT viewed_at, listened_at FROM wisaa_language_progress WHERE learner_id=? AND item_key=?',
  ).bind(lid, itemKey).first();

  const viewedAt = existing?.viewed_at ?? ts;
  const listenedAt = existing?.listened_at ?? null;
  const completedAt = ts;

  await db.prepare(
    `INSERT INTO wisaa_language_progress
      (learner_id, item_key, book_id, unit_id, viewed_at, listened_at, completed_at, mastery_state, score, max_score, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(learner_id, item_key) DO UPDATE SET
      book_id=excluded.book_id,
      unit_id=excluded.unit_id,
      viewed_at=COALESCE(wisaa_language_progress.viewed_at, excluded.viewed_at),
      completed_at=excluded.completed_at,
      mastery_state=excluded.mastery_state,
      score=excluded.score,
      max_score=excluded.max_score,
      updated_at=excluded.updated_at`,
  ).bind(
    lid,
    itemKey,
    book.id,
    unit.id,
    viewedAt,
    listenedAt,
    completedAt,
    masteryState,
    graded.score,
    graded.maxScore,
    ts,
  ).run();

  return {
    recorded: true,
    event: 'round_completed',
    gradingMode: graded.gradingMode,
    itemKey,
    bookId: book.id,
    unitId: unit.id,
    score: graded.score,
    maxScore: graded.maxScore,
    percentage: graded.maxScore > 0 ? Math.round((graded.score / graded.maxScore) * 100) : 0,
    assisted,
    independentMastery,
    masteryState,
    masteryLabelAr: LANGUAGE_MASTERY_LABELS_AR[masteryState],
    viewedAt,
    listenedAt,
    completedAt,
    updatedAt: ts,
    results: graded.results,
    ignoredDuplicates: graded.ignoredDuplicates,
    unknownAnswers: graded.unknownAnswers,
    noteAr: independentMastery
      ? 'تحققت الدرجة الكاملة دون مساعدة (3 بنود فأكثر)، فسُجل الإتقان المستقل.'
      : assisted
        ? 'اكتملت الجولة بمساعدة؛ يُسجل الإتمام دون الترقية إلى الإتقان المستقل.'
        : graded.score < graded.maxScore
          ? 'اكتملت الجولة مع وجود أخطاء؛ راجع الإجابات ثم أعد المحاولة باستقلالية.'
          : 'اكتملت الجولة؛ يتطلب الإتقان المستقل 3 بنود فأكثر بدرجة كاملة دون مساعدة.',
  };
}

function emptyStateCounts() {
  return {viewedCount: 0, listenedCount: 0, completedCount: 0, independentMasteryCount: 0};
}

function bumpStateCount(counts, state) {
  if (state === 'viewed') counts.viewedCount++;
  else if (state === 'listened') counts.listenedCount++;
  else if (state === 'completed') counts.completedCount++;
  else if (state === 'independent_mastery') counts.independentMasteryCount++;
}

function projectLanguageProgress(lid, items) {
  const totals = emptyStateCounts();
  const alphabetCounts = emptyStateCounts();
  const phonicsCounts = emptyStateCounts();

  for (const item of items) {
    bumpStateCount(totals, item.masteryState);
    if (item.itemKey.startsWith('letter:')) bumpStateCount(alphabetCounts, item.masteryState);
    if (item.itemKey.startsWith('phonics:')) bumpStateCount(phonicsCounts, item.masteryState);
  }

  const byBook = {};
  const books = BOOK_IDS.map(bookId => {
    const book = BOOK_MAP.get(bookId);
    const bookItems = items.filter(it =>
      it.bookId === bookId ||
      it.itemKey.startsWith(`round:${bookId}:`) ||
      it.itemKey.startsWith(`word:${bookId}:`),
    );
    const counts = emptyStateCounts();
    for (const it of bookItems) bumpStateCount(counts, it.masteryState);

    const units = (book?.units || []).map(u => {
      const roundKey = `round:${bookId}:${u.id}`;
      const roundItem = bookItems.find(it => it.itemKey === roundKey) ||
        bookItems.find(it => it.unitId === u.id && it.completedAt !== null) ||
        bookItems.find(it => it.unitId === u.id) ||
        null;
      return {
        unitId: u.id,
        title: u.title,
        wordCount: u.words.length,
        masteryState: roundItem?.masteryState || null,
        masteryLabelAr: roundItem ? (LANGUAGE_MASTERY_LABELS_AR[roundItem.masteryState] || roundItem.masteryState) : 'لم يبدأ بعد',
        score: roundItem?.score ?? null,
        maxScore: roundItem?.maxScore ?? null,
        viewedAt: roundItem?.viewedAt ?? null,
        listenedAt: roundItem?.listenedAt ?? null,
        completedAt: roundItem?.completedAt ?? null,
      };
    });

    const completedUnits = units.filter(u => u.masteryState === 'completed' || u.masteryState === 'independent_mastery').length;
    const masteredUnits = units.filter(u => u.masteryState === 'independent_mastery').length;

    const entry = {
      bookId,
      title: book?.title || bookId,
      stageAr: book?.stageAr || '',
      alignmentStatus: book?.alignmentStatus || null,
      disclaimerAr: book?.disclaimerAr || LANGUAGE_LAB_DISCLAIMER_AR,
      totalUnits: units.length,
      totalWords: (book?.units || []).reduce((sum, u) => sum + u.words.length, 0),
      ...counts,
      totalTrackedItems: bookItems.length,
      completedUnits,
      masteredUnits,
      units,
    };
    byBook[bookId] = entry;
    return entry;
  });

  return {
    learnerId: lid,
    items,
    ...totals,
    summary: {
      ...totals,
      totalItems: items.length,
    },
    byBook,
    books,
    alphabetSummary: {
      totalLetters: ALPHABET_DATA.length,
      ...alphabetCounts,
    },
    phonicsSummary: {
      totalPairs: PHONICS_MINIMAL_PAIRS.length,
      ...phonicsCounts,
    },
    stateLabelsAr: LANGUAGE_MASTERY_LABELS_AR,
    disclaimerAr: LANGUAGE_LAB_DISCLAIMER_AR,
  };
}

/** Pure zero-DB empty progress projection for guests with no learner session cookie yet. */
export function emptyLanguageProgress() {
  const empty = projectLanguageProgress(null, []);
  return {...empty, guest: true, counts: {...empty.summary}};
}

/**
 * Returns saved Language Lab items, summary counts strictly separated by mastery_state,
 * and per-book progress for `we-can`, `top-goal`, `super-goal`, and `mega-goal`.
 */
export async function getLanguageProgress(db, learnerId) {
  requireDbArg(db);
  const lid = resolveLearnerId(learnerId);
  const {results} = await db.prepare(
    `SELECT item_key, book_id, unit_id, viewed_at, listened_at, completed_at, mastery_state, score, max_score, updated_at
     FROM wisaa_language_progress
     WHERE learner_id=?
     ORDER BY updated_at DESC, item_key ASC
     LIMIT 500`,
  ).bind(lid).all();

  const items = (results || []).map(r => ({
    itemKey: r.item_key,
    bookId: r.book_id || null,
    unitId: r.unit_id || null,
    viewedAt: r.viewed_at ?? null,
    listenedAt: r.listened_at ?? null,
    completedAt: r.completed_at ?? null,
    masteryState: r.mastery_state,
    masteryLabelAr: LANGUAGE_MASTERY_LABELS_AR[r.mastery_state] || r.mastery_state,
    score: r.score ?? null,
    maxScore: r.max_score ?? null,
    updatedAt: r.updated_at,
  }));

  return projectLanguageProgress(lid, items);
}

// ---------- 2. 6-Stage Writing Coach Service (Arabic & English) ----------

function countWords(text) {
  const cleaned = String(text || '').trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

function normalizeDraftLang(rawLang, textHint = '') {
  if (rawLang === undefined || rawLang === null || rawLang === '') {
    const sample = String(textHint || '');
    const hasArabic = /[\u0600-\u06FF]/.test(sample);
    const hasLatin = /[A-Za-z]/.test(sample);
    return !hasArabic && hasLatin ? 'en' : 'ar';
  }
  const lang = String(rawLang).trim().toLowerCase();
  if (lang !== 'ar' && lang !== 'en') {
    throw new WisaaError(400, 'invalid_language', 'اللغة المدعومة في مدرب الكتابة هي العربية (ar) أو الإنجليزية (en) فقط.');
  }
  return lang;
}

function assertStudentAuthorshipPolicy(body) {
  if (!body || typeof body !== 'object') return;
  if (
    body.replaceWithAi === true ||
    body.autoReplace === true ||
    body.autoReplaceWithAi === true ||
    body.aiRewrite !== undefined ||
    body.aiGeneratedText !== undefined
  ) {
    throw new WisaaError(
      422,
      'student_authorship_protected',
      'لا يُستبدل نص الطالب تلقائيًا بنص آلي؛ يحافظ مدرب الكتابة على ملكية الطالب لنصه ويقدّم ملاحظات إرشادية فقط.',
    );
  }
  if (body.runAiDetector === true || body.detectAi === true) {
    throw new WisaaError(
      422,
      'ai_detector_not_supported',
      'لا يستخدم مدرب الكتابة أدوات كشف ذكاء اصطناعي غير موثّقة؛ التقييم يقتصر على سجل المراجعات وملاحظات القواعد المعلنة.',
    );
  }
}

function parseJsonSafe(raw, fallback) {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function excerptText(str, maxLen = 84) {
  const clean = String(str || '').trim().replace(/\s+/g, ' ');
  return clean.length > maxLen ? clean.slice(0, maxLen - 1) + '…' : clean;
}

const ENGLISH_ABBREV_RE = /(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|e\.g|i\.e|etc|vs)$/i;

function segmentDraftStructure(rawText) {
  const text = String(rawText ?? '');
  const paragraphs = [];
  const sentences = [];

  // Locate paragraph blocks with exact character offsets in rawText.
  const paraRe = /[^\r\n]+/g;
  let pMatch;
  let pIdx = 0;
  while ((pMatch = paraRe.exec(text)) !== null) {
    const rawLine = pMatch[0];
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    pIdx++;
    const leadWs = rawLine.length - rawLine.trimStart().length;
    const pStart = pMatch.index + leadWs;
    const pEnd = pStart + trimmed.length;
    const pSentences = [];

    let segStart = 0;
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      const isTerm = ch === '.' || ch === '!' || ch === '?' || ch === '؟' || ch === '…';
      if (!isTerm) continue;

      // Do not split on decimal points (e.g. 3.5 or ٣.٥)
      if (ch === '.' && i > 0 && i + 1 < trimmed.length && /[\d٠-٩]/.test(trimmed[i - 1]) && /[\d٠-٩]/.test(trimmed[i + 1])) {
        continue;
      }
      // Do not split on common English abbreviations (Mr., Dr., e.g.)
      if (ch === '.' && ENGLISH_ABBREV_RE.test(trimmed.slice(segStart, i))) {
        continue;
      }

      // Consume consecutive terminal punctuation (e.g. "...", "?!")
      let endIdx = i;
      while (endIdx + 1 < trimmed.length && /[.!?؟…]/.test(trimmed[endIdx + 1])) endIdx++;

      // Sentence ends if followed by whitespace, closing quote/bracket, or end of paragraph
      const nextChar = trimmed[endIdx + 1];
      if (nextChar && !/[\s"'»”)\]]/.test(nextChar)) {
        i = endIdx;
        continue;
      }
      if (nextChar && /["'»”)\]]/.test(nextChar)) endIdx++;

      const sliceRaw = trimmed.slice(segStart, endIdx + 1);
      const sliceTrimmed = sliceRaw.trim();
      if (sliceTrimmed) {
        const innerLead = sliceRaw.length - sliceRaw.trimStart().length;
        const absStart = pStart + segStart + innerLead;
        const absEnd = absStart + sliceTrimmed.length;
        const sentObj = {
          index: sentences.length + 1,
          paragraphIndex: pIdx,
          startOffset: absStart,
          endOffset: absEnd,
          text: sliceTrimmed,
          excerpt: excerptText(sliceTrimmed),
          wordCount: countWords(sliceTrimmed),
          endsWithPunctuation: /[.!?؟…]["'»”)\]]?$/.test(sliceTrimmed),
        };
        sentences.push(sentObj);
        pSentences.push(sentObj);
      }
      segStart = endIdx + 1;
      i = endIdx;
    }

    // Trailing fragment without terminal punctuation
    if (segStart < trimmed.length) {
      const tailRaw = trimmed.slice(segStart);
      const tailTrimmed = tailRaw.trim();
      if (tailTrimmed) {
        const innerLead = tailRaw.length - tailRaw.trimStart().length;
        const absStart = pStart + segStart + innerLead;
        const absEnd = absStart + tailTrimmed.length;
        const sentObj = {
          index: sentences.length + 1,
          paragraphIndex: pIdx,
          startOffset: absStart,
          endOffset: absEnd,
          text: tailTrimmed,
          excerpt: excerptText(tailTrimmed),
          wordCount: countWords(tailTrimmed),
          endsWithPunctuation: /[.!?؟…]["'»”)\]]?$/.test(tailTrimmed),
        };
        sentences.push(sentObj);
        pSentences.push(sentObj);
      }
    }

    paragraphs.push({
      paragraphIndex: pIdx,
      startOffset: pStart,
      endOffset: pEnd,
      text: trimmed,
      wordCount: countWords(trimmed),
      sentenceCount: pSentences.length,
    });
  }

  return {paragraphs, sentences};
}

const AR_EVIDENCE_PATTERNS = [
  {label: 'على سبيل المثال', re: /(?<![\p{L}])علي\s+سبيل\s+المثال(?![\p{L}])/u},
  {label: 'مثلًا', re: /(?<![\p{L}])(?:ف|و)?مثلا(?![\p{L}])/u},
  {label: 'مثل', re: /(?<![\p{L}])مثل(?![\p{L}])/u},
  {label: 'كمثال', re: /(?<![\p{L}])كمثال(?![\p{L}])/u},
  {label: 'مثال', re: /(?<![\p{L}])(?:ال)?مثال(?![\p{L}])/u},
  {label: 'بدليل / دليل', re: /(?<![\p{L}])(?:و|ب)?(?:ال)?دليل(?![\p{L}])/u},
  {label: 'يؤكد ذلك', re: /(?<![\p{L}])يؤكد\s+ذلك(?![\p{L}])/u},
  {label: 'إحصاء / نسبة', re: /(?<![\p{L}])(?:احصاء|احصائي[ةه]|نسب[ةه])(?![\p{L}])/u},
  {label: 'تجربة / دراسة', re: /(?<![\p{L}])(?:تجرب[ةه]|دراس[ةه]|بحث)(?![\p{L}])/u},
  {label: 'بيانات رقمية', re: /(?:[\d٠-٩]+\s*(?:%|٪|بالمئ[ةه]|بالمي[ةه]))/u},
];

const EN_EVIDENCE_PATTERNS = [
  {label: 'for example', re: /\bfor example\b/i},
  {label: 'for instance', re: /\bfor instance\b/i},
  {label: 'such as', re: /\bsuch as\b/i},
  {label: 'specifically', re: /\bspecifically\b/i},
  {label: 'according to', re: /\baccording to\b/i},
  {label: 'evidence', re: /\bevidence\b/i},
  {label: 'study / research', re: /\b(?:study|studies|research|survey|data)\b/i},
  {label: 'demonstrates / shows', re: /\b(?:demonstrates|proves|as shown by)\b/i},
  {label: 'numeric data', re: /\b\d+(?:\.\d+)?%/},
];

const AR_CONNECTOR_PATTERNS = [
  {category: 'addition', label: 'بالإضافة إلى', re: /(?<![\p{L}])(?:و)?بالاضاف[ةه]\s+الي(?![\p{L}])/u},
  {category: 'addition', label: 'علاوة على', re: /(?<![\p{L}])(?:و)?علاو[ةه]\s+علي(?![\p{L}])/u},
  {category: 'addition', label: 'كما', re: /(?<![\p{L}])(?:و)?كما(?![\p{L}])/u},
  {category: 'addition', label: 'أيضًا', re: /(?<![\p{L}])ايضا(?![\p{L}])/u},
  {category: 'addition', label: 'كذلك', re: /(?<![\p{L}])(?:و)?كذلك(?![\p{L}])/u},
  {category: 'addition', label: 'فضلًا عن', re: /(?<![\p{L}])فضلا\s+عن(?![\p{L}])/u},
  {category: 'cause_effect', label: 'لأن', re: /(?<![\p{L}])(?:و)?لان(?:ه|ها|هم|نا|ني)?(?![\p{L}])/u},
  {category: 'cause_effect', label: 'بسبب', re: /(?<![\p{L}])بسبب(?![\p{L}])/u},
  {category: 'cause_effect', label: 'لذلك', re: /(?<![\p{L}])(?:و|ف)?لذلك(?![\p{L}])/u},
  {category: 'cause_effect', label: 'وبالتالي', re: /(?<![\p{L}])(?:و)?بالتالي(?![\p{L}])/u},
  {category: 'cause_effect', label: 'نتيجة لذلك', re: /(?<![\p{L}])نتيج[ةه]\s+لذلك(?![\p{L}])/u},
  {category: 'cause_effect', label: 'من ثم', re: /(?<![\p{L}])(?:و)?من\s+ثم(?![\p{L}])/u},
  {category: 'contrast', label: 'لكن / ولكن', re: /(?<![\p{L}])(?:و)?لكن(?:ه|ها|هم|نا)?(?![\p{L}])/u},
  {category: 'contrast', label: 'إلا أن', re: /(?<![\p{L}])الا\s+ان(?![\p{L}])/u},
  {category: 'contrast', label: 'غير أن', re: /(?<![\p{L}])غير\s+ان(?![\p{L}])/u},
  {category: 'contrast', label: 'بينما', re: /(?<![\p{L}])بينما(?![\p{L}])/u},
  {category: 'contrast', label: 'في المقابل', re: /(?<![\p{L}])في\s+المقابل(?![\p{L}])/u},
  {category: 'contrast', label: 'رغم / على الرغم من', re: /(?<![\p{L}])(?:علي\s+الرغم\s+من|رغم)(?![\p{L}])/u},
  {category: 'sequence', label: 'أولًا', re: /(?<![\p{L}])اولا(?![\p{L}])/u},
  {category: 'sequence', label: 'ثانيًا', re: /(?<![\p{L}])ثانيا(?![\p{L}])/u},
  {category: 'sequence', label: 'ثالثًا', re: /(?<![\p{L}])ثالثا(?![\p{L}])/u},
  {category: 'sequence', label: 'ثم', re: /(?<![\p{L}])ثم(?![\p{L}])/u},
  {category: 'sequence', label: 'بعد ذلك', re: /(?<![\p{L}])بعد\s+ذلك(?![\p{L}])/u},
  {category: 'sequence', label: 'أخيرًا / ختامًا', re: /(?<![\p{L}])(?:و)?(?:اخيرا|ختاما|في\s+الختام)(?![\p{L}])/u},
];

const EN_CONNECTOR_PATTERNS = [
  {category: 'addition', label: 'furthermore', re: /\bfurthermore\b/i},
  {category: 'addition', label: 'moreover', re: /\bmoreover\b/i},
  {category: 'addition', label: 'in addition', re: /\bin addition\b/i},
  {category: 'addition', label: 'additionally', re: /\badditionally\b/i},
  {category: 'addition', label: 'also', re: /\balso\b/i},
  {category: 'addition', label: 'besides', re: /\bbesides\b/i},
  {category: 'cause_effect', label: 'because', re: /\bbecause\b/i},
  {category: 'cause_effect', label: 'therefore', re: /\btherefore\b/i},
  {category: 'cause_effect', label: 'consequently', re: /\bconsequently\b/i},
  {category: 'cause_effect', label: 'as a result', re: /\bas a result\b/i},
  {category: 'cause_effect', label: 'thus', re: /\bthus\b/i},
  {category: 'cause_effect', label: 'since', re: /\bsince\b/i},
  {category: 'contrast', label: 'however', re: /\bhowever\b/i},
  {category: 'contrast', label: 'although', re: /\balthough\b/i},
  {category: 'contrast', label: 'whereas', re: /\bwhereas\b/i},
  {category: 'contrast', label: 'on the other hand', re: /\bon the other hand\b/i},
  {category: 'contrast', label: 'despite', re: /\bdespite\b/i},
  {category: 'contrast', label: 'nevertheless', re: /\bnevertheless\b/i},
  {category: 'sequence', label: 'first / firstly', re: /\bfirst(?:ly)?\b/i},
  {category: 'sequence', label: 'second / secondly', re: /\bsecond(?:ly)?\b/i},
  {category: 'sequence', label: 'next', re: /\bnext\b/i},
  {category: 'sequence', label: 'then', re: /\bthen\b/i},
  {category: 'sequence', label: 'finally', re: /\bfinally\b/i},
  {category: 'sequence', label: 'in conclusion', re: /\bin conclusion\b/i},
];

function normForArPattern(sentenceText) {
  return stripArabicDiacritics(sentenceText)
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي');
}

/**
 * Deterministic transparent rubric feedback for Arabic ('ar') and English ('en'),
 * tied to exact sentence/paragraph locations across 5 criteria:
 *   length, structure, evidence, connectors, punctuation.
 * Clearly labeled as rule-based revision guidance — NOT an automated final grade or AI detector.
 */
export function evaluateWritingRubric(draft = {}) {
  const text = String(draft?.currentText ?? draft?.current_text ?? draft?.text ?? '');
  const lang = normalizeDraftLang(draft?.lang, text);
  const isAr = lang === 'ar';

  const {paragraphs, sentences} = segmentDraftStructure(text);
  const wordCount = countWords(text);
  const sentenceCount = sentences.length;
  const paragraphCount = paragraphs.length;

  const annotations = [];
  const addAnnotation = ann => annotations.push(ann);

  // --- 1. Length & Development ---
  const minWords = isAr ? 40 : 50;
  const maxSentenceWords = isAr ? 35 : 30;
  const shortSentences = [];
  const longSentences = [];

  for (const s of sentences) {
    if (s.wordCount > 0 && s.wordCount < 4) {
      shortSentences.push({sentenceIndex: s.index, paragraphIndex: s.paragraphIndex, wordCount: s.wordCount, excerpt: s.excerpt});
      addAnnotation({
        criterion: 'length',
        severity: 'suggestion',
        paragraphIndex: s.paragraphIndex,
        sentenceIndex: s.index,
        startOffset: s.startOffset,
        endOffset: s.endOffset,
        excerpt: s.excerpt,
        messageAr: `الجملة ${s.index} قصيرة جدًا (${s.wordCount} كلمات)؛ طوّرها أو ادمجها بالجملة المجاورة.`,
        messageEn: `Sentence ${s.index} is very short (${s.wordCount} words); consider expanding it or combining it with a nearby sentence.`,
      });
    } else if (s.wordCount > maxSentenceWords) {
      longSentences.push({sentenceIndex: s.index, paragraphIndex: s.paragraphIndex, wordCount: s.wordCount, excerpt: s.excerpt});
      addAnnotation({
        criterion: 'length',
        severity: 'suggestion',
        paragraphIndex: s.paragraphIndex,
        sentenceIndex: s.index,
        startOffset: s.startOffset,
        endOffset: s.endOffset,
        excerpt: s.excerpt,
        messageAr: `الجملة ${s.index} طويلة جدًا (${s.wordCount} كلمة)؛ قسّمها إلى جملتين أوضَح.`,
        messageEn: `Sentence ${s.index} is very long (${s.wordCount} words); consider splitting it into two clearer sentences.`,
      });
    }
  }

  const lengthMet = wordCount >= minWords && sentenceCount >= 3;
  const lengthCriterion = {
    id: 'length',
    nameAr: 'الطول والوفاء بالفكرة',
    nameEn: 'Length & Development',
    status: wordCount === 0 ? 'missing' : (lengthMet ? 'met' : 'needs_revision'),
    met: lengthMet,
    metrics: {wordCount, minRecommendedWords: minWords, sentenceCount, shortSentencesCount: shortSentences.length, longSentencesCount: longSentences.length},
    ruleAr: `المعيار المعلن: ${minWords} كلمة فأكثر و3 جمل على الأقل مع توازن طول الجمل (حتى ${maxSentenceWords} كلمة للجملة).`,
    ruleEn: `Declared rule: at least ${minWords} words and 3 sentences, keeping sentences balanced (up to ${maxSentenceWords} words).`,
    feedbackAr: wordCount === 0
      ? 'المسودة فارغة؛ اكتب فقرة افتتاحية تعبّر فيها عن فكرتك الأساسية.'
      : lengthMet
        ? `الطول مناسب (${wordCount} كلمة في ${sentenceCount} جمل).`
        : `عدد الكلمات الحالي ${wordCount} في ${sentenceCount} جمل؛ وسّع الفكرة لتصل إلى ${minWords} كلمة و3 جمل على الأقل.`,
    feedbackEn: wordCount === 0
      ? 'The draft is empty; begin with an opening paragraph stating your main idea.'
      : lengthMet
        ? `Good development (${wordCount} words across ${sentenceCount} sentences).`
        : `Current draft has ${wordCount} words across ${sentenceCount} sentences; expand toward at least ${minWords} words and 3 sentences.`,
    locations: [...shortSentences, ...longSentences],
  };

  // --- 2. Structure & Paragraphing ---
  const closingRe = isAr
    ? /(?<![\p{L}])(?:ختاما|في\s+الختام|(?:و)?(?:ال)?خلاص[ةه]|نستنتج|بناء\s+علي\s+ذلك|اخيرا|في\s+النهاي[ةه]|يتضح\s+مما\s+سبق)(?![\p{L}])/u
    : /\b(?:in conclusion|to conclude|to summarize|in summary|overall|finally|therefore)\b/i;

  const lastSentence = sentences[sentences.length - 1] || null;
  const hasClosingCue = lastSentence
    ? closingRe.test(isAr ? normForArPattern(lastSentence.text) : lastSentence.text)
    : false;
  const needsParagraphSplit = wordCount >= 80 && paragraphCount < 2;
  const structureLocations = [];

  if (needsParagraphSplit && paragraphs[0]) {
    structureLocations.push({paragraphIndex: 1, sentenceIndex: 1, excerpt: excerptText(paragraphs[0].text)});
    addAnnotation({
      criterion: 'structure',
      severity: 'suggestion',
      paragraphIndex: 1,
      sentenceIndex: 1,
      startOffset: paragraphs[0].startOffset,
      endOffset: paragraphs[0].endOffset,
      excerpt: excerptText(paragraphs[0].text),
      messageAr: `الفقرة 1 طويلة (${paragraphs[0].wordCount} كلمة) ككتلة واحدة؛ قسّمها إلى مقدمة وعرض وخاتمة.`,
      messageEn: `Paragraph 1 is a single long block (${paragraphs[0].wordCount} words); split it into introduction, body, and conclusion paragraphs.`,
    });
  }
  if (sentenceCount >= 2 && lastSentence && !hasClosingCue) {
    structureLocations.push({paragraphIndex: lastSentence.paragraphIndex, sentenceIndex: lastSentence.index, excerpt: lastSentence.excerpt});
    addAnnotation({
      criterion: 'structure',
      severity: 'suggestion',
      paragraphIndex: lastSentence.paragraphIndex,
      sentenceIndex: lastSentence.index,
      startOffset: lastSentence.startOffset,
      endOffset: lastSentence.endOffset,
      excerpt: lastSentence.excerpt,
      messageAr: `الجملة الأخيرة (الجملة ${lastSentence.index}) لا تحتوي إشارة ختامية واضحة؛ أضف جملة تلخص فكرتك (مثل: ختامًا، أو يتضح مما سبق).`,
      messageEn: `The final sentence (Sentence ${lastSentence.index}) lacks a clear closing signal; consider wrapping up your main idea (e.g., "In conclusion" or "Overall").`,
    });
  }

  const structureMet = sentenceCount >= 3 && !needsParagraphSplit && (paragraphCount >= 2 || hasClosingCue);
  const structureCriterion = {
    id: 'structure',
    nameAr: 'البنية وتنظيم الفقرات',
    nameEn: 'Structure & Paragraphing',
    status: wordCount === 0 ? 'missing' : (structureMet ? 'met' : 'needs_revision'),
    met: structureMet,
    metrics: {paragraphCount, sentenceCount, hasClosingCue, needsParagraphSplit},
    ruleAr: 'المعيار المعلن: 3 جمل فأكثر تشمل افتتاحًا وعرضًا وخاتمة واضحة، وتقسيم النص الطويل (80 كلمة فأكثر) إلى فقرتين على الأقل.',
    ruleEn: 'Declared rule: at least 3 sentences forming opening, body, and closing, splitting longer drafts (80+ words) into at least 2 paragraphs.',
    feedbackAr: wordCount === 0
      ? 'ابدأ بمخطط بسيط: جملة فكرة رئيسية، ثم جمل دعم، ثم خاتمة.'
      : structureMet
        ? `تنظيم النص واضح (${paragraphCount} فقرات، ${sentenceCount} جمل).`
        : needsParagraphSplit
          ? 'النص مترابط في كتلة واحدة؛ قسّمه إلى فقرات منفصلة لسهولة القراءة.'
          : 'دعّم البنية بجملة افتتاحية واضحة وجمل عرض وجملة ختامية تلخص الفكرة.',
    feedbackEn: wordCount === 0
      ? 'Start with a simple structure: topic sentence, supporting sentences, and a closing sentence.'
      : structureMet
        ? `Clear structure (${paragraphCount} paragraph(s), ${sentenceCount} sentences).`
        : needsParagraphSplit
          ? 'The draft is written as one long block; divide it into clear paragraphs.'
          : 'Strengthen the structure with a clear opening, body support, and a closing sentence.',
    locations: structureLocations,
  };

  // --- 3. Examples & Evidence Markers ---
  const evidencePatterns = isAr ? AR_EVIDENCE_PATTERNS : EN_EVIDENCE_PATTERNS;
  const evidenceMatches = [];

  for (const s of sentences) {
    const normalized = isAr ? normForArPattern(s.text) : s.text;
    for (const pat of evidencePatterns) {
      if (pat.re.test(normalized)) {
        evidenceMatches.push({
          sentenceIndex: s.index,
          paragraphIndex: s.paragraphIndex,
          startOffset: s.startOffset,
          endOffset: s.endOffset,
          marker: pat.label,
          excerpt: s.excerpt,
        });
        break;
      }
    }
  }

  const evidenceMet = evidenceMatches.length >= 1;
  const evidenceLocations = [...evidenceMatches];
  if (!evidenceMet && sentences.length > 0) {
    const target = sentences[Math.min(1, sentences.length - 1)];
    evidenceLocations.push({
      sentenceIndex: target.index,
      paragraphIndex: target.paragraphIndex,
      startOffset: target.startOffset,
      endOffset: target.endOffset,
      excerpt: target.excerpt,
      suggestedInsertion: true,
    });
    addAnnotation({
      criterion: 'evidence',
      severity: 'actionable',
      paragraphIndex: target.paragraphIndex,
      sentenceIndex: target.index,
      startOffset: target.startOffset,
      endOffset: target.endOffset,
      excerpt: target.excerpt,
      messageAr: `بعد الجملة ${target.index} يُنصح بإضافة مثال محدد أو دليل داعم (مثل: على سبيل المثال، أو بدليل أن...).`,
      messageEn: `After Sentence ${target.index}, add a concrete example or supporting evidence (e.g., "For example...", "Such as...").`,
    });
  }

  const evidenceCriterion = {
    id: 'evidence',
    nameAr: 'الأمثلة والشواهد الداعمة',
    nameEn: 'Examples & Evidence Markers',
    status: wordCount === 0 ? 'missing' : (evidenceMet ? 'met' : 'needs_revision'),
    met: evidenceMet,
    metrics: {matchCount: evidenceMatches.length, markersFound: [...new Set(evidenceMatches.map(m => m.marker))]},
    ruleAr: 'المعيار المعلن: وجود مثال محدد أو شاهد أو معطى داعم واحد على الأقل (مثل: على سبيل المثال، مثلًا، بدليل، دراسة، نسبة).',
    ruleEn: 'Declared rule: include at least one concrete example or evidence marker (e.g., "for example", "such as", "according to", numeric data).',
    feedbackAr: evidenceMet
      ? `رُصد ${evidenceMatches.length} موضع للأمثلة/الشواهد (في الجملة ${evidenceMatches.map(m => m.sentenceIndex).join('، ')}).`
      : 'لم يُرصد مثال أو شاهد داعم صريح؛ أضف مثالًا محددًا يوضح فكرتك.',
    feedbackEn: evidenceMet
      ? `Detected ${evidenceMatches.length} example/evidence marker(s) (Sentence ${evidenceMatches.map(m => m.sentenceIndex).join(', ')}).`
      : 'No explicit example or evidence marker detected; add a specific example to support your point.',
    locations: evidenceLocations,
  };

  // --- 4. Linking Connectors & Cohesion ---
  const connectorPatterns = isAr ? AR_CONNECTOR_PATTERNS : EN_CONNECTOR_PATTERNS;
  const connectorMatches = [];
  const categoriesUsed = new Set();

  for (const s of sentences) {
    const normalized = isAr ? normForArPattern(s.text) : s.text;
    for (const pat of connectorPatterns) {
      if (pat.re.test(normalized)) {
        categoriesUsed.add(pat.category);
        connectorMatches.push({
          sentenceIndex: s.index,
          paragraphIndex: s.paragraphIndex,
          startOffset: s.startOffset,
          endOffset: s.endOffset,
          connector: pat.label,
          category: pat.category,
          excerpt: s.excerpt,
        });
      }
    }
  }

  const connectorsMet = connectorMatches.length >= 2 || (sentenceCount <= 2 && connectorMatches.length >= 1);
  const connectorLocations = [...connectorMatches];
  if (!connectorsMet && sentences.length >= 2) {
    const target = sentences[1];
    connectorLocations.push({
      sentenceIndex: target.index,
      paragraphIndex: target.paragraphIndex,
      startOffset: target.startOffset,
      endOffset: target.endOffset,
      excerpt: target.excerpt,
      suggestedInsertion: true,
    });
    addAnnotation({
      criterion: 'connectors',
      severity: 'actionable',
      paragraphIndex: target.paragraphIndex,
      sentenceIndex: target.index,
      startOffset: target.startOffset,
      endOffset: target.endOffset,
      excerpt: target.excerpt,
      messageAr: `الجملة ${target.index} تحتاج أداة ربط توضّح علاقتها بما قبلها (مثل: لذلك، كما، بالإضافة إلى، ولكن).`,
      messageEn: `Sentence ${target.index} would benefit from a transition connector (e.g., "however", "therefore", "in addition", "because").`,
    });
  }

  const connectorsCriterion = {
    id: 'connectors',
    nameAr: 'أدوات الربط والتماسك',
    nameEn: 'Linking Connectors & Cohesion',
    status: wordCount === 0 ? 'missing' : (connectorsMet ? 'met' : 'needs_revision'),
    met: connectorsMet,
    metrics: {
      connectorCount: connectorMatches.length,
      categoriesUsed: [...categoriesUsed],
      connectorsFound: [...new Set(connectorMatches.map(m => m.connector))],
    },
    ruleAr: 'المعيار المعلن: توظيف أداتي ربط على الأقل لبيان العلاقة بين الجمل (السبب والنتيجة، الإضافة، المقابلة، الترتيب).',
    ruleEn: 'Declared rule: use at least 2 linking connectors showing relationships between ideas (addition, cause/effect, contrast, sequence).',
    feedbackAr: connectorsMet
      ? `استُخدمت ${connectorMatches.length} أداة ربط في الجمل (${[...new Set(connectorMatches.map(m => m.sentenceIndex))].join('، ')}).`
      : 'عدد أدوات الربط قليل؛ استخدم روابط متنوعة لتوضيح تسلسل أفكارك وعلاقاتها.',
    feedbackEn: connectorsMet
      ? `Detected ${connectorMatches.length} linking connector(s) in Sentence(s) ${[...new Set(connectorMatches.map(m => m.sentenceIndex))].join(', ')}.`
      : 'Few linking connectors detected; add transitions to clarify how your sentences connect.',
    locations: connectorLocations,
  };

  // --- 5. Punctuation & Mechanics ---
  const punctuationIssues = [];

  for (const s of sentences) {
    if (!s.endsWithPunctuation) {
      const issue = {
        issue: 'missing_end_punctuation',
        paragraphIndex: s.paragraphIndex,
        sentenceIndex: s.index,
        startOffset: s.startOffset,
        endOffset: s.endOffset,
        excerpt: s.excerpt,
      };
      punctuationIssues.push(issue);
      addAnnotation({
        criterion: 'punctuation',
        severity: 'actionable',
        ...issue,
        messageAr: `الجملة ${s.index} تنتهي دون علامة ترقيم ختامية (نقطة أو علامة استفهام «؟» أو تعجب).`,
        messageEn: `Sentence ${s.index} is missing ending punctuation (period, question mark, or exclamation mark).`,
      });
    }

    if (isAr) {
      if (/\?/.test(s.text)) {
        const issue = {issue: 'latin_question_mark_in_arabic', paragraphIndex: s.paragraphIndex, sentenceIndex: s.index, startOffset: s.startOffset, endOffset: s.endOffset, excerpt: s.excerpt};
        punctuationIssues.push(issue);
        addAnnotation({
          criterion: 'punctuation',
          severity: 'actionable',
          ...issue,
          messageAr: `في الجملة ${s.index} استُخدمت علامة الاستفهام الإنجليزية (?) بدل العربية (؟).`,
          messageEn: `Sentence ${s.index} uses a Latin question mark (?) instead of the Arabic question mark (؟).`,
        });
      }
      if (/[\u0600-\u06FF]\s*,\s*[\u0600-\u06FF]/.test(s.text)) {
        const issue = {issue: 'latin_comma_in_arabic', paragraphIndex: s.paragraphIndex, sentenceIndex: s.index, startOffset: s.startOffset, endOffset: s.endOffset, excerpt: s.excerpt};
        punctuationIssues.push(issue);
        addAnnotation({
          criterion: 'punctuation',
          severity: 'suggestion',
          ...issue,
          messageAr: `في الجملة ${s.index} استُخدمت الفاصلة الإنجليزية (,) بين كلمات عربية بدل الفاصلة العربية (،).`,
          messageEn: `Sentence ${s.index} uses a Latin comma (,) between Arabic words instead of the Arabic comma (،).`,
        });
      }
      if (s.wordCount >= 18 && !/[،؛:]/.test(s.text)) {
        const issue = {issue: 'missing_internal_pause', paragraphIndex: s.paragraphIndex, sentenceIndex: s.index, startOffset: s.startOffset, endOffset: s.endOffset, excerpt: s.excerpt};
        punctuationIssues.push(issue);
        addAnnotation({
          criterion: 'punctuation',
          severity: 'suggestion',
          ...issue,
          messageAr: `الجملة ${s.index} طويلة (${s.wordCount} كلمة) دون فاصلة (،) أو فاصلة منقوطة (؛)؛ أضف ترقيمًا داخليًا لوضوح المعنى.`,
          messageEn: `Sentence ${s.index} is long (${s.wordCount} words) without internal commas or semicolons.`,
        });
      }
    } else {
      const strippedLead = s.text.replace(/^["'“‘(\[\s]+/, '');
      if (strippedLead && /^[a-z]/.test(strippedLead)) {
        const issue = {issue: 'missing_sentence_capitalization', paragraphIndex: s.paragraphIndex, sentenceIndex: s.index, startOffset: s.startOffset, endOffset: s.endOffset, excerpt: s.excerpt};
        punctuationIssues.push(issue);
        addAnnotation({
          criterion: 'punctuation',
          severity: 'actionable',
          ...issue,
          messageAr: `الجملة ${s.index} لا تبدأ بحرف إنجليزي كبير (Capital letter).`,
          messageEn: `Sentence ${s.index} should begin with a capital letter.`,
        });
      }
      if (/[،؟]/.test(s.text)) {
        const issue = {issue: 'arabic_punctuation_in_english', paragraphIndex: s.paragraphIndex, sentenceIndex: s.index, startOffset: s.startOffset, endOffset: s.endOffset, excerpt: s.excerpt};
        punctuationIssues.push(issue);
        addAnnotation({
          criterion: 'punctuation',
          severity: 'actionable',
          ...issue,
          messageAr: `تحتوي الجملة ${s.index} على علامة ترقيم عربية داخل نص إنجليزي.`,
          messageEn: `Sentence ${s.index} contains Arabic punctuation inside an English sentence.`,
        });
      }
      if (s.wordCount >= 20 && !/[,;:]/.test(s.text)) {
        const issue = {issue: 'missing_internal_pause', paragraphIndex: s.paragraphIndex, sentenceIndex: s.index, startOffset: s.startOffset, endOffset: s.endOffset, excerpt: s.excerpt};
        punctuationIssues.push(issue);
        addAnnotation({
          criterion: 'punctuation',
          severity: 'suggestion',
          ...issue,
          messageAr: `الجملة ${s.index} طويلة (${s.wordCount} كلمة) دون فاصلة داخلية.`,
          messageEn: `Sentence ${s.index} is long (${s.wordCount} words) with no internal comma or semicolon.`,
        });
      }
    }

    if (/\s+[.،؛؟!,?]/.test(s.text)) {
      const issue = {issue: 'space_before_punctuation', paragraphIndex: s.paragraphIndex, sentenceIndex: s.index, startOffset: s.startOffset, endOffset: s.endOffset, excerpt: s.excerpt};
      punctuationIssues.push(issue);
      addAnnotation({
        criterion: 'punctuation',
        severity: 'suggestion',
        ...issue,
        messageAr: `في الجملة ${s.index} توجد مسافة زائدة قبل علامة الترقيم.`,
        messageEn: `Sentence ${s.index} has an extra space before a punctuation mark.`,
      });
    }
  }

  const punctuationMet = sentenceCount > 0 && punctuationIssues.length === 0;
  const punctuationCriterion = {
    id: 'punctuation',
    nameAr: 'علامات الترقيم والوضوح',
    nameEn: 'Punctuation & Mechanics',
    status: wordCount === 0 ? 'missing' : (punctuationMet ? 'met' : 'needs_revision'),
    met: punctuationMet,
    metrics: {issueCount: punctuationIssues.length, sentencesChecked: sentenceCount},
    ruleAr: isAr
      ? 'المعيار المعلن: إنهاء كل جملة بعلامة ترقيم عربية مناسبة (. أو ؟ أو !)، واستخدام الفاصلة العربية (،) دون مسافات زائدة قبلها.'
      : 'Declared rule: capitalize the start of each English sentence, end each sentence with (. ? !), and avoid extra spaces before punctuation.',
    ruleEn: 'Declared rule: every sentence has proper ending punctuation, language-appropriate marks, and clean spacing (plus capitalization in English).',
    feedbackAr: wordCount === 0
      ? 'ستظهر ملاحظات الترقيم بعد كتابة أول جملة.'
      : punctuationMet
        ? 'علامات الترقيم سليمة في جميع الجمل المفحوصة.'
        : `رُصدت ${punctuationIssues.length} ملاحظة ترقيم في الجمل (${[...new Set(punctuationIssues.map(i => i.sentenceIndex))].join('، ')}).`,
    feedbackEn: wordCount === 0
      ? 'Punctuation feedback will appear once you write your first sentence.'
      : punctuationMet
        ? 'Punctuation and sentence mechanics look clean across all checked sentences.'
        : `Found ${punctuationIssues.length} punctuation/mechanics item(s) in Sentence(s) ${[...new Set(punctuationIssues.map(i => i.sentenceIndex))].join(', ')}.`,
    locations: punctuationIssues,
  };

  const criteria = [
    lengthCriterion,
    structureCriterion,
    evidenceCriterion,
    connectorsCriterion,
    punctuationCriterion,
  ];
  const criteriaMet = criteria.filter(c => c.met).length;

  return {
    lang,
    evaluationMode: 'deterministic_rule_based',
    isAutomatedFinalGrade: false,
    isAiContentDetector: false,
    aiDetectionPerformed: false,
    autoReplacesStudentText: false,
    grade: null,
    summary: {
      wordCount,
      sentenceCount,
      paragraphCount,
      criteriaMet,
      criteriaTotal: criteria.length,
      annotationCount: annotations.length,
    },
    criteria,
    criteriaById: Object.fromEntries(criteria.map(c => [c.id, c])),
    sentences: sentences.map(s => ({
      index: s.index,
      paragraphIndex: s.paragraphIndex,
      startOffset: s.startOffset,
      endOffset: s.endOffset,
      wordCount: s.wordCount,
      endsWithPunctuation: s.endsWithPunctuation,
      excerpt: s.excerpt,
    })),
    annotations,
    disclaimerAr: 'ملاحظات إرشادية مبنية على قواعد لغوية معلنة لتوجيه الطالب أثناء التنقيح؛ وليست درجة نهائية آلية ولا أداة كشف للذكاء الاصطناعي، ولا تغيّر نص الطالب.',
    disclaimerEn: 'Transparent rule-based feedback to guide student revision; NOT an automated final grade and NOT an AI-content detector, and never replaces student text.',
  };
}

function formatDraftRow(row) {
  const revisions = parseJsonSafe(row.revisions_json, []);
  const feedback = parseJsonSafe(row.feedback_json, null);
  const stageIdx = WRITING_STAGES.indexOf(row.stage);
  const nextStage = stageIdx >= 0 && stageIdx < WRITING_STAGES.length - 1 ? WRITING_STAGES[stageIdx + 1] : null;
  const wordCount = countWords(row.current_text);
  const firstWordCount = revisions.length ? countWords(revisions[0]?.text ?? '') : wordCount;
  const lastRevision = revisions.length ? revisions[revisions.length - 1] : null;

  return {
    id: row.id,
    learnerId: row.learner_id,
    lang: row.lang,
    promptTitle: row.prompt_title,
    stage: row.stage,
    stageIndex: stageIdx,
    stageLabelAr: WRITING_STAGE_LABELS_AR[row.stage] || row.stage,
    stageGuidanceAr: WRITING_STAGE_GUIDANCE_AR[row.stage] || '',
    nextStage,
    currentText: row.current_text,
    wordCount,
    firstWordCount,
    netWordDiff: wordCount - firstWordCount,
    revisionCount: revisions.length,
    revisions,
    latestDiff: lastRevision
      ? {
          prevWordCount: lastRevision.prevWordCount ?? firstWordCount,
          wordCount: lastRevision.wordCount ?? wordCount,
          wordDiff: lastRevision.wordDiff ?? 0,
          charDiff: lastRevision.charDiff ?? 0,
        }
      : {prevWordCount: 0, wordCount, wordDiff: wordCount, charDiff: row.current_text.length},
    feedback,
    authorshipPolicy: {
      studentAuthoredOnly: true,
      autoReplaceWithAiAllowed: false,
      aiContentDetectorUsed: false,
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Creates a new writing draft in `wisaa_writing_drafts`.
 * Starts at `'understand'` (default) or `'draft'` (supporting starting from the student's own draft),
 * with `revisions_json: [{ stage, text, at, ... }]`.
 */
export async function createWritingDraft(db, learnerId, body = {}, now = Date.now()) {
  requireDbArg(db);
  const lid = resolveLearnerId(learnerId);
  const ts = resolveNow(now);
  const payload = body && typeof body === 'object' ? body : {};
  assertStudentAuthorshipPolicy(payload);

  const initialText = String(payload.text ?? payload.currentText ?? payload.current_text ?? '');
  if (initialText.length > MAX_DRAFT_TEXT_LEN) {
    throw new WisaaError(413, 'draft_too_long', 'طول نص المسودة يتجاوز الحد المسموح (30000 حرف).');
  }

  const lang = normalizeDraftLang(payload.lang, initialText || payload.promptTitle || payload.title || '');
  const rawTitle = String(payload.promptTitle ?? payload.prompt_title ?? payload.title ?? '').trim();
  const promptTitle = rawTitle || (initialText.trim() ? (lang === 'en' ? 'Student Writing Draft' : 'مسودة كتابة شخصية') : '');
  if (!promptTitle) {
    throw new WisaaError(400, 'prompt_title_required', 'عنوان موضوع الكتابة مطلوب.');
  }
  if (promptTitle.length > MAX_PROMPT_TITLE_LEN) {
    throw new WisaaError(422, 'prompt_title_too_long', 'عنوان موضوع الكتابة يتجاوز 200 حرف.');
  }

  let stage;
  if (payload.stage !== undefined && payload.stage !== null && String(payload.stage).trim() !== '') {
    stage = String(payload.stage).trim();
    if (stage !== 'understand' && stage !== 'draft') {
      throw new WisaaError(
        400,
        'invalid_initial_stage',
        'تبدأ المسودة من مرحلة فهم المطلوب (understand) أو المسودة المباشرة (draft) فقط.',
      );
    }
  } else {
    stage = payload.startFromOwnDraft === true ? 'draft' : 'understand';
  }

  const id = newId('wdr');
  const wordCount = countWords(initialText);
  const revisions = [{
    stage,
    text: initialText,
    at: ts,
    wordCount,
    prevWordCount: 0,
    wordDiff: wordCount,
    charDiff: initialText.length,
  }];
  const revisionsJson = JSON.stringify(revisions);
  if (revisionsJson.length > MAX_REVISIONS_JSON_LEN) {
    throw new WisaaError(413, 'revision_history_limit_exceeded', 'تجاوز سجل المراجعات الحد الأقصى للتخزين.');
  }

  const feedback = (stage === 'draft' && initialText.trim()) || payload.evaluate === true
    ? evaluateWritingRubric({lang, promptTitle, stage, currentText: initialText})
    : null;
  const feedbackJson = feedback ? JSON.stringify(feedback) : null;

  await db.prepare(
    `INSERT INTO wisaa_writing_drafts
      (id, learner_id, lang, prompt_title, stage, current_text, revisions_json, feedback_json, updated_at, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
  ).bind(id, lid, lang, promptTitle, stage, initialText, revisionsJson, feedbackJson, ts, ts).run();

  return formatDraftRow({
    id,
    learner_id: lid,
    lang,
    prompt_title: promptTitle,
    stage,
    current_text: initialText,
    revisions_json: revisionsJson,
    feedback_json: feedbackJson,
    updated_at: ts,
    created_at: ts,
  });
}

/**
 * Updates a writing draft in `wisaa_writing_drafts`, advancing through
 * `understand -> outline -> draft -> feedback -> revision -> submitted`,
 * appending every student revision with word-count diff, never replacing student text
 * with AI text and never invoking AI-content detectors.
 */
export async function updateWritingDraft(db, learnerId, draftId, body = {}, now = Date.now()) {
  requireDbArg(db);
  const lid = resolveLearnerId(learnerId);
  const id = String(draftId || '').trim();
  if (!id) throw new WisaaError(400, 'draft_id_required', 'معرّف المسودة مطلوب.');
  const ts = resolveNow(now);
  const payload = body && typeof body === 'object' ? body : {};
  assertStudentAuthorshipPolicy(payload);

  const existing = await db.prepare(
    'SELECT * FROM wisaa_writing_drafts WHERE id=? AND learner_id=?',
  ).bind(id, lid).first();
  if (!existing) {
    throw new WisaaError(404, 'draft_not_found', 'مسودة الكتابة غير موجودة أو لا تتبع لهذا المتعلم.');
  }
  if (existing.stage === 'submitted') {
    throw new WisaaError(409, 'draft_already_submitted', 'سُلّمت هذه المسودة مسبقًا ولا يمكن تعديلها بعد التسليم.');
  }

  const curIdx = WRITING_STAGES.indexOf(existing.stage);
  let nextStage = existing.stage;
  if (payload.stage !== undefined && payload.stage !== null && String(payload.stage).trim() !== '') {
    nextStage = String(payload.stage).trim();
  } else if (payload.advance === true) {
    if (curIdx < WRITING_STAGES.length - 1) nextStage = WRITING_STAGES[curIdx + 1];
  }

  const targetIdx = WRITING_STAGES.indexOf(nextStage);
  if (targetIdx < 0) {
    throw new WisaaError(400, 'invalid_stage', 'مرحلة الكتابة غير صالحة.');
  }
  if (targetIdx < curIdx || targetIdx > curIdx + 1) {
    throw new WisaaError(
      409,
      'invalid_stage_transition',
      `لا يمكن الانتقال مباشرة من «${WRITING_STAGE_LABELS_AR[existing.stage]}» إلى «${WRITING_STAGE_LABELS_AR[nextStage]}»؛ اتبع المراحل بالترتيب.`,
    );
  }

  let nextPromptTitle = existing.prompt_title;
  if (payload.promptTitle !== undefined || payload.prompt_title !== undefined || payload.title !== undefined) {
    const t = String(payload.promptTitle ?? payload.prompt_title ?? payload.title ?? '').trim();
    if (!t) throw new WisaaError(400, 'prompt_title_required', 'عنوان موضوع الكتابة مطلوب.');
    if (t.length > MAX_PROMPT_TITLE_LEN) throw new WisaaError(422, 'prompt_title_too_long', 'عنوان موضوع الكتابة يتجاوز 200 حرف.');
    nextPromptTitle = t;
  }

  const prevText = existing.current_text;
  const hasNewText = payload.text !== undefined || payload.currentText !== undefined || payload.current_text !== undefined;
  const nextText = hasNewText ? String(payload.text ?? payload.currentText ?? payload.current_text ?? '') : prevText;
  if (nextText.length > MAX_DRAFT_TEXT_LEN) {
    throw new WisaaError(413, 'draft_too_long', 'طول نص المسودة يتجاوز الحد المسموح (30000 حرف).');
  }

  if (['feedback', 'revision', 'submitted'].includes(nextStage) && !nextText.trim()) {
    throw new WisaaError(422, 'draft_text_required', 'اكتب مسودتك أولًا قبل الانتقال إلى مرحلة الملاحظات أو التنقيح أو التسليم.');
  }

  const existingRevisions = parseJsonSafe(existing.revisions_json, []);
  const prevWordCount = countWords(prevText);
  const nextWordCount = countWords(nextText);
  const revisionEntry = {
    stage: nextStage,
    text: nextText,
    at: ts,
    wordCount: nextWordCount,
    prevWordCount,
    wordDiff: nextWordCount - prevWordCount,
    charDiff: nextText.length - prevText.length,
  };
  const nextRevisions = [...existingRevisions, revisionEntry];
  const revisionsJson = JSON.stringify(nextRevisions);
  if (revisionsJson.length > MAX_REVISIONS_JSON_LEN) {
    throw new WisaaError(
      413,
      'revision_history_limit_exceeded',
      'بلغ سجل المراجعات الحد الأقصى للتخزين (150 كيلوبايت)؛ احتفظ بالمسودة الحالية أو أنشئ مسودة جديدة.',
    );
  }

  const shouldEvaluate =
    nextStage === 'feedback' ||
    nextStage === 'revision' ||
    nextStage === 'submitted' ||
    payload.evaluate === true;
  const feedback = shouldEvaluate
    ? evaluateWritingRubric({lang: existing.lang, promptTitle: nextPromptTitle, stage: nextStage, currentText: nextText})
    : parseJsonSafe(existing.feedback_json, null);
  const feedbackJson = feedback ? JSON.stringify(feedback) : null;

  await db.prepare(
    `UPDATE wisaa_writing_drafts
     SET prompt_title=?, stage=?, current_text=?, revisions_json=?, feedback_json=?, updated_at=?
     WHERE id=? AND learner_id=?`,
  ).bind(nextPromptTitle, nextStage, nextText, revisionsJson, feedbackJson, ts, id, lid).run();

  return formatDraftRow({
    ...existing,
    prompt_title: nextPromptTitle,
    stage: nextStage,
    current_text: nextText,
    revisions_json: revisionsJson,
    feedback_json: feedbackJson,
    updated_at: ts,
  });
}

/**
 * Lists learner's saved writing drafts with stage status and revision counts.
 */
export async function listWritingDrafts(db, learnerId) {
  requireDbArg(db);
  const lid = resolveLearnerId(learnerId);
  const {results} = await db.prepare(
    `SELECT id, learner_id, lang, prompt_title, stage, current_text, revisions_json, feedback_json, updated_at, created_at
     FROM wisaa_writing_drafts
     WHERE learner_id=?
     ORDER BY updated_at DESC, created_at DESC
     LIMIT 50`,
  ).bind(lid).all();

  const drafts = (results || []).map(formatDraftRow);
  return {
    learnerId: lid,
    count: drafts.length,
    drafts,
    stages: WRITING_STAGES,
    stageLabelsAr: WRITING_STAGE_LABELS_AR,
  };
}

// ---------- 3. Tiered Differentiation Helper ----------

function normalizeVocabularyList(vocabulary) {
  const glossary = [];
  const terms = [];
  const seen = new Set();

  const items = Array.isArray(vocabulary)
    ? vocabulary
    : typeof vocabulary === 'string'
      ? vocabulary.split(/[,،\r\n]+/)
      : [];

  for (const raw of items) {
    if (raw && typeof raw === 'object') {
      const term = String(raw.term ?? raw.word ?? raw.text ?? '').trim();
      const def = String(raw.definitionAr ?? raw.definition ?? raw.meaning ?? '').trim();
      if (term && !seen.has(term)) {
        seen.add(term);
        terms.push(term);
        glossary.push({term, definitionAr: def || null});
      }
    } else {
      const term = String(raw ?? '').trim();
      if (term && !seen.has(term)) {
        seen.add(term);
        terms.push(term);
        glossary.push({term, definitionAr: null});
      }
    }
  }
  return {terms, glossary};
}

function extractCoreFacts(passage, stem) {
  const source = String(passage || '').trim() || String(stem || '').trim();
  if (!source) return [];
  const {sentences} = segmentDraftStructure(source);
  const facts = sentences.map(s => s.text).filter(Boolean);
  return facts.length ? facts : [source];
}

/**
 * Generates 3 aligned differentiated versions (`support`, `practice`, `enrichment`)
 * preserving the EXACT SAME `objective`, `coreFacts`, and required `vocabulary`
 * side-by-side for teacher comparison prior to assignment.
 * Explicitly declares `psychometricEquivalenceClaimed: false` and states that English
 * readability formulas (e.g. Flesch-Kincaid) are NOT applied as calibrated Arabic grade levels.
 */
export function buildDifferentiatedVersions({objective, stem, passage = '', vocabulary = [], hint = ''} = {}) {
  const cleanObjective = String(objective ?? '').trim();
  const cleanStem = String(stem ?? '').trim();
  const cleanPassage = String(passage ?? '').trim();
  const cleanHint = String(hint ?? '').trim();

  if (!cleanObjective) {
    throw new WisaaError(422, 'objective_required', 'الهدف التعليمي مطلوب لبناء النسخ المتمايزة.');
  }
  if (!cleanStem) {
    throw new WisaaError(422, 'stem_required', 'نص المهمة أو السؤال مطلوب لبناء النسخ المتمايزة.');
  }

  const {terms: requiredVocab, glossary} = normalizeVocabularyList(vocabulary);
  const coreFacts = extractCoreFacts(cleanPassage, cleanStem);

  const chunkedPassage = cleanPassage
    ? coreFacts.map((fact, idx) => `${idx + 1}. ${fact}`).join('\n')
    : '';

  const supportHint = cleanHint || (
    requiredVocab.length
      ? `ابدأ بتحديد المفردات المطلوبة (${requiredVocab.join('، ')}) داخل المعطيات المرقّمة قبل صياغة إجابتك.`
      : 'اقرأ المعطيات المرقّمة خطوة بخطوة وحدّد الفكرة المرتبطة بالهدف قبل الإجابة.'
  );

  const support = {
    tier: 'support',
    labelAr: 'نسخة الدعم والتيسير',
    labelEn: 'Guided Support',
    targetProfileAr: 'للطلاب الذين يحتاجون سقالات تنظيمية وتجزئة بصرية دون خفض الهدف أو حذف الحقائق.',
    objective: cleanObjective,
    coreFacts: [...coreFacts],
    vocabulary: [...requiredVocab],
    vocabularyGlossary: glossary.map(g => ({
      term: g.term,
      definitionAr: g.definitionAr || 'مفردة أساسية مطلوبة (راجع معناها في الدرس قبل الحل).',
    })),
    passage: chunkedPassage,
    stem: cleanStem,
    hint: supportHint,
    hintVisibleByDefault: true,
    steps: [
      'اقرأ الهدف التعليمي وتعرّف على المفردات الأساسية المطلوبة.',
      'اقرأ الحقائق الأساسية المرقّمة جملةً جملة دون استعجال.',
      'استعن بالتلميح المرفق ثم أجب عن السؤال مستخدمًا المفردات المطلوبة.',
    ],
    scaffolds: {
      chunkedLayout: Boolean(cleanPassage),
      vocabularyPreHighlight: requiredVocab.length > 0,
      guidedSteps: true,
      hintVisible: true,
      transferExtension: false,
    },
    evidenceTagAr: 'نشاط مدعوم بسقالات — يُوثَّق بوصفه «بمساعدة» لا إتقانًا مستقلًا قبل التحقق المستقل.',
  };

  const practice = {
    tier: 'practice',
    labelAr: 'نسخة التطبيق الصفي القياسي',
    labelEn: 'Grade-Level Practice',
    targetProfileAr: 'التطبيق المستقل المباشر على الهدف التعليمي والمفردات والحقائق الأساسية نفسها.',
    objective: cleanObjective,
    coreFacts: [...coreFacts],
    vocabulary: [...requiredVocab],
    passage: cleanPassage,
    stem: cleanStem,
    hint: cleanHint || null,
    hintVisibleByDefault: false,
    hintAvailableOnDemand: Boolean(cleanHint),
    steps: [
      'اقرأ النص والمعطيات الأساسية بعناية.',
      'أجب عن السؤال بدقة مع توظيف المفردات المطلوبة.',
      'راجع إجابتك وتأكد من ارتباطها بالحقائق الواردة.',
    ],
    scaffolds: {
      chunkedLayout: false,
      vocabularyPreHighlight: false,
      guidedSteps: false,
      hintVisible: false,
      transferExtension: false,
    },
    evidenceTagAr: 'تطبيق قياسي على الهدف نفسه — يمثّل أداءً مستقلًا إذا أُنجز دون تلميح.',
  };

  const enrichmentExtensionAr = requiredVocab.length
    ? `مهمة التعمّق: بعد إجابتك الأساسية، برّر استنتاجك مستشهدًا بالحقائق الواردة وموظفًا المفردات (${requiredVocab.join('، ')})، ثم اقترح موقفًا أو مثالًا جديدًا يتحقق فيه الهدف نفسه.`
    : 'مهمة التعمّق: بعد إجابتك الأساسية، برّر استنتاجك مستشهدًا بالحقائق الواردة، ثم اقترح موقفًا أو مثالًا جديدًا يتحقق فيه الهدف نفسه.';

  const enrichment = {
    tier: 'enrichment',
    labelAr: 'نسخة الإثراء والتعمّق',
    labelEn: 'Enrichment & Transfer',
    targetProfileAr: 'للطلاب المتقنين لتوسيع التبرير ونقل الأثر مع الحفاظ على الهدف والحقائق والمفردات نفسها.',
    objective: cleanObjective,
    coreFacts: [...coreFacts],
    vocabulary: [...requiredVocab],
    passage: cleanPassage,
    stem: `${cleanStem}\n\n${enrichmentExtensionAr}`,
    baseStem: cleanStem,
    extensionPromptAr: enrichmentExtensionAr,
    hint: null,
    hintVisibleByDefault: false,
    steps: [
      'أجب عن السؤال الأساسي باستقلالية كاملة.',
      'برّر إجابتك بدليل واضح من الحقائق الأساسية والمفردات المطلوبة.',
      'انقل الفكرة إلى مثال أو تطبيق جديد يخدم الهدف التعليمي نفسه.',
    ],
    scaffolds: {
      chunkedLayout: false,
      vocabularyPreHighlight: false,
      guidedSteps: false,
      hintVisible: false,
      transferExtension: true,
    },
    evidenceTagAr: 'إثراء وتعمّق على الهدف نفسه دون تغيير معيار الهدف الأساسي.',
  };

  const sameVocab = JSON.stringify(support.vocabulary) === JSON.stringify(practice.vocabulary) &&
    JSON.stringify(practice.vocabulary) === JSON.stringify(enrichment.vocabulary);
  const sameFacts = JSON.stringify(support.coreFacts) === JSON.stringify(practice.coreFacts) &&
    JSON.stringify(practice.coreFacts) === JSON.stringify(enrichment.coreFacts);
  const sameObjective = support.objective === cleanObjective &&
    practice.objective === cleanObjective &&
    enrichment.objective === cleanObjective;

  return {
    objective: cleanObjective,
    coreFacts,
    vocabulary: requiredVocab,
    versions: {
      support,
      practice,
      enrichment,
    },
    orderedVersions: [support, practice, enrichment],
    comparisonMatrix: [
      {
        dimension: 'objective',
        labelAr: 'الهدف التعليمي',
        support: support.objective,
        practice: practice.objective,
        enrichment: enrichment.objective,
        identical: sameObjective,
      },
      {
        dimension: 'vocabulary',
        labelAr: 'المفردات المطلوبة',
        support: support.vocabulary,
        practice: practice.vocabulary,
        enrichment: enrichment.vocabulary,
        identical: sameVocab,
      },
      {
        dimension: 'coreFacts',
        labelAr: 'الحقائق الأساسية',
        support: support.coreFacts,
        practice: practice.coreFacts,
        enrichment: enrichment.coreFacts,
        identical: sameFacts,
      },
      {
        dimension: 'scaffolding',
        labelAr: 'السقالات ومستوى الدعم',
        support: 'تجزئة بصرية + تلميح ظاهر + خطوات موجّهة',
        practice: 'عرض قياسي + تلميح عند الطلب فقط',
        enrichment: 'استقلالية كاملة + تبرير وتطبيق إضافي',
        identical: false,
      },
      {
        dimension: 'measurementImpact',
        labelAr: 'أثر النسخة على توثيق الإتقان',
        support: support.evidenceTagAr,
        practice: practice.evidenceTagAr,
        enrichment: enrichment.evidenceTagAr,
        identical: false,
      },
    ],
    invariantsVerified: {
      sameObjective,
      sameVocabulary: sameVocab,
      sameCoreFacts: sameFacts,
    },
    requiresTeacherReviewBeforeAssignment: true,
    psychometricEquivalenceClaimed: false,
    readabilityFormulaPolicy: {
      englishFormulasAppliedToArabic: false,
      excludedFormulas: ['Flesch-Kincaid', 'Flesch Reading Ease', 'SMOG', 'Dale-Chall'],
      noteAr: 'لا تُطبَّق صيغ المقروئية الإنجليزية (مثل Flesch-Kincaid) بوصفها مستويات صفية عربية معايرة؛ التمايز هنا يعتمد على تنظيم العرض والسقالات لمراجعة المعلم قبل الإسناد ولا يدّعي تكافؤًا سيكومتريًا بين النسخ.',
      noteEn: 'English reading formulas (such as Flesch-Kincaid) are NOT applied as calibrated Arabic grade levels. These side-by-side versions support teacher review before assignment and do NOT claim psychometric equivalence.',
    },
    disclaimerAr: 'النسخ الثلاث متاحة للمقارنة جنبًا إلى جنب لمراجعة المعلم قبل الإسناد؛ لا يُدّعى تكافؤ سيكومتري بينها (psychometricEquivalenceClaimed: false)، ولا تُطبّق صيغ المقروئية الإنجليزية مثل Flesch-Kincaid كمستويات صفية عربية معايرة.',
  };
}
