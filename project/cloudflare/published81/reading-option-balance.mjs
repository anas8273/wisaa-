import primary from './reading-option-balance-g3.json' with {type: 'json'};
import upperPrimary from './reading-option-balance-g6.json' with {type: 'json'};
import middle from './reading-option-balance-g9.json' with {type: 'json'};

// Each replacement was written for the passage and option at this exact slot.
// The recovered source, option order and correct index stay available for audit.
export const readingOptionEdits = {...primary, ...upperPrimary, ...middle};

export function hasAdaptedReadingReference(question, resource) {
  const source = question.provenance;
  return question.subject === 'reading' && question.origin === 'platform-edited-question' &&
    source?.type === 'platform-edited' && source.sourceResource === question.resource &&
    resource?.id === question.resource && Array.isArray(resource?.pages) &&
    Number.isInteger(source.sourcePage) && source.sourcePage > 0 && resource.pages.includes(source.sourcePage);
}

// The learner renderer embeds this function, so keep it self-contained.
export function questionSourceLabel(question, formatNumber) {
  if (question.subject === 'reading' && question.origin === 'platform-edited-question' && question.provenance?.type === 'platform-edited') {
    const page = question.provenance.sourcePage;
    if (question.provenance.sourceResource === question.resource && Number.isInteger(page) && page > 0) {
      return 'بدائل حرّرتها المنصة عن ملف الدعم المدرسي، صفحة ' + formatNumber(page);
    }
    return 'سؤال حرّرته المنصة على النص المرجعي';
  }
  if (question.origin === 'platform-original' || question.reviewedPdf !== true || !Number.isInteger(question.sourcePage) || question.sourcePage < 1) {
    return 'سؤال تدريبي أصلي للمنصة · ليس سؤالًا رسميًا';
  }
  return 'من ملف الدعم المدرسي، صفحة ' + formatNumber(question.sourcePage) + ' · صياغة رقمية مراجعة';
}

function revisedOptions(item, record, id) {
  const after = record.before.map((value, i) => record.edits[i]?.text ?? value);
  if (item.correct !== record.correct || item.options?.length !== record.before.length) {
    throw Error('reading_options_boundary_changed:' + id);
  }
  if (item.options.every((value, i) => value === after[i])) return item.options;
  if (item.options.every((value, i) => value === record.before[i])) return after;
  throw Error('reading_options_boundary_changed:' + id);
}

export function applyReadingOptionEdits(questions) {
  const pending = [];
  for (const [index, question] of questions.entries()) {
    if (!Object.hasOwn(readingOptionEdits, question.id)) continue;
    const record = readingOptionEdits[question.id];
    // The original reassessment asset omits subject. Its exact reading anchor is
    // recorded for each such item and remains available when the client joins it.
    if (record.reassessmentBase && question.baseQuestionId !== record.reassessmentBase) {
      throw Error('reading_anchor_boundary_changed:' + question.id);
    }
    if (question.subject !== 'reading' && (Object.hasOwn(question, 'subject') || !record.reassessmentBase)) {
      throw Error('reading_subject_boundary_changed:' + question.id);
    }
    const options = revisedOptions(question, record, question.id);
    const changes = {};
    if (options !== question.options) changes.options = options;
    if (question.proof?.kind === 'text-evidence') {
      const expected = question.proof.expected;
      if (expected !== record.before[record.correct] && expected !== options[record.correct]) {
        throw Error('reading_proof_boundary_changed:' + question.id);
      }
      if (expected !== options[record.correct]) changes.proof = {...question.proof, expected: options[record.correct]};
    }
    if (record.sourcePage !== undefined) {
      const recovered = question.reviewedPdf === true && question.sourcePage === record.sourcePage;
      const revised = question.reviewedPdf === false && question.sourcePage === null &&
        question.provenance?.type === 'platform-edited' && question.provenance.sourcePage === record.sourcePage;
      if (!recovered && !revised) throw Error('reading_source_boundary_changed:' + question.id);
      if (recovered) Object.assign(changes, {
        origin: 'platform-edited-question', reviewedPdf: false, sourcePage: null,
        provenance: {
          type: 'platform-edited', label: 'بدائل حرّرتها المنصة على النص المرجعي',
          officialQuestion: false, sourceResource: question.resource, sourcePage: record.sourcePage,
        },
      });
    }
    if (Object.keys(changes).length) pending.push([index, {...question, ...changes}]);
  }
  // The additional catalog shares item objects with its original generators.
  // Replace only the serving array's entries so source exports remain verifiable.
  for (const [index, question] of pending) questions[index] = question;
  return questions;
}

export function applyReadingReviewEdits(reviews) {
  const result = {...reviews};
  for (const [id, review] of Object.entries(reviews)) {
    if (!Object.hasOwn(readingOptionEdits, id)) continue;
    const record = readingOptionEdits[id];
    const options = revisedOptions(review, record, id);
    if (review.reasons?.length !== options.length) throw Error('reading_feedback_boundary_changed:' + id);
    const reasons = review.reasons.map((reason, i) => record.edits[i]?.reason ?? reason);
    result[id] = {...review, options, reasons};
  }
  return result;
}
