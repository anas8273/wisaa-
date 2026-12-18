import {applyReadingOptionEdits} from './reading-option-balance.mjs';

// Narrow editorial changes from the 8 November reading review.
// Keep the recovered release81 modules immutable. These are platform edits,
// not official examination questions or a claim of psychometric equivalence.
export const readingFinalCorrections = [
  {
    id: 'test-g6-reading-14',
    reason: 'The previous item repeated the same four-week comparison fact already asked by test-g6-reading-11.',
    before: {
      question: 'أي عبارة حقيقة وردت في النص؟',
      options: ['المرصد كان جهازًا معقدًا', 'قارن الطلاب بياناتهم بتوقعات تطبيق الطقس بعد أربعة أسابيع', 'التوقعات كانت خاطئة كلها', 'الطلاب توقعوا كل أمطار الشهر'],
      correct: 1,
      explanation: 'ذكر النص صراحة أن الطلاب قارنوا بياناتهم بالتوقعات المنشورة في تطبيق الطقس بعد أربعة أسابيع.'
    },
    after: {
      question: 'أي وصف يطابق أدوات المرصد الصغير كما وردت في النص؟',
      options: [
        'أداة واحدة تقيس الحرارة واتجاه الرياح وتغني عن السجل',
        'أدوات بسيطة تقيس الحرارة واتجاه الرياح وكمية المطر مع سجل يومي',
        'أدوات تقيس الحرارة فقط مع سجل يكتب في نهاية الشهر',
        'أدوات تقيس ضغط الهواء والرطوبة فقط مع سجل أسبوعي'
      ],
      correct: 1,
      explanation: 'يصف النص المرصد بأنه مجموعة أدوات بسيطة لقياس درجة الحرارة واتجاه الرياح وكمية المطر، مع سجل يومي للبيانات. هذا وصف للأدوات وطريقة التسجيل، وليس لما فعله الطلاب بعد أربعة أسابيع.',
      sourcePage: null,
      reviewedPdf: false,
      origin: 'platform-edited-question',
      provenance: {
        type: 'platform-edited',
        label: 'سؤال محرر على نص المنصة',
        officialQuestion: false,
        alignment: 'existing-skill',
        source: 'https://media.etec.gov.sa/media/sszdnh2h/%D9%86%D9%88%D8%A7%D8%AA%D8%AC-%D8%A7%D9%84%D8%AA%D8%B9%D9%84%D9%85-2026.pdf',
        outcomeCode: '2-1-1-2-6',
        referencePage: 12
      }
    }
  },
  {
    id: 'fresh28-gap-test-g9-reading-23-guide-update',
    reason: 'Correct grammatical agreement in the interrogative stem.',
    beforeSuffix: 'ما التحسين الأولى بمعالجة المشكلة المذكورة؟',
    afterSuffix: 'أي تحسين أولى بمعالجة المشكلة المذكورة؟',
    correctAnswer: 'تحديث مواقع الأقسام والتحقق من تعليمات الوصول'
  }
];

const fields = ['question', 'options', 'correct', 'explanation'];
const matches = (item, expected) => fields.every(field => JSON.stringify(item[field]) === JSON.stringify(expected[field]));
const rules = new Map(readingFinalCorrections.map(rule => [rule.id, rule]));

export function applyReadingFinalCorrections(questions) {
  const pending = [];
  for (const question of questions) {
    const rule = rules.get(question.id);
    if (!rule) continue;
    // Never turn a metadata-only resource projection into an answer payload.
    if (!Array.isArray(question.options)) throw Error('reading_final_requires_full_item:' + question.id);
    if (rule.after) {
      if (matches(question, rule.after)) continue;
      if (!matches(question, rule.before)) throw Error('reading_final_boundary_changed:' + question.id);
      pending.push([question, rule.after]);
    } else {
      if (question.options[question.correct] !== rule.correctAnswer) throw Error('reading_final_boundary_changed:' + question.id);
      if (question.question.endsWith('\n' + rule.afterSuffix)) continue;
      if (!question.question.endsWith('\n' + rule.beforeSuffix)) throw Error('reading_final_boundary_changed:' + question.id);
      pending.push([question, {question: question.question.slice(0, -rule.beforeSuffix.length) + rule.afterSuffix}]);
    }
  }
  // Do not partially mutate a response if an upstream boundary has changed.
  applyReadingOptionEdits(questions);
  for (const [question, after] of pending) Object.assign(question, structuredClone(after));
  return questions;
}
