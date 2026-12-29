// Authored synthetic test material only. This is never a claim of permission for user or web content.
export const syntheticLibraryProvenance = {
  licenseStatus: 'original',
  sourceName: 'مادة اختبار اصطناعية لا تمثل مرجعًا تعليميًا منشورًا',
  ownerName: 'مؤلف اصطناعي للفحص المحلي',
  permissionScope: 'copy_and_adapt',
  declarationAccepted: true,
};
export const syntheticLibraryQuestion = {
  id: 'synthetic-addition', type: 'mcq', stem: 'ما ناتج أربعة مضافًا إليها أربعة؟',
  options: ['ستة', 'ثمانية', 'عشرة', 'اثنا عشر'], answerKey: 'ثمانية', correctIndex: 1, points: 2,
};
export const syntheticVersionReview = version => ({
  version, contentReviewed: true, answerKeysChecked: true, notes: 'مراجعة اصطناعية للإصدار داخل الفحص المحلي فقط',
});
// Use only with authored synthetic regression material. Real source permissions are never inferred.
export function syntheticPublishedLibraryPayload(payload, version = 1) {
  const copy = structuredClone(payload);
  function mark(value, ownSource = false) {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(child => mark(child, ownSource)); return; }
    if (typeof (value.stem ?? value.q) === 'string') return;
    if (ownSource && !value.provenance) value.provenance = {...syntheticLibraryProvenance};
    for (const key of ['items', 'children', 'resources', 'sections', 'payload']) if (value[key]) mark(value[key], ['items', 'children', 'resources'].includes(key));
  }
  mark(copy, true);
  copy.review = {reviewerId: 'synthetic-fixture-reviewer', reviewedAt: 1, version, contentReviewed: true, answerKeysChecked: true};
  return copy;
}
