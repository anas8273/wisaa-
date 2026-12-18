// Keep the existing place-value URL in saved links and printed worksheets.
const place = {
  id: 'match-g3-math',
  title: 'طابق الرقم بقيمته المنزلية',
  pairs: [
    ['قيمة الرقم ٥ في العدد ٣٥٤', '٥٠', 'يقع الرقم ٥ في منزلة العشرات. خمس عشرات تساوي ٥٠.'],
    ['قيمة الرقم ٣ في العدد ٣٥٤', '٣٠٠', 'يقع الرقم ٣ في منزلة المئات. ثلاث مئات تساوي ٣٠٠.'],
    ['قيمة الرقم ٤ في العدد ٣٥٤', '٤', 'يقع الرقم ٤ في منزلة الآحاد، فتكون قيمته ٤.'],
    ['قيمة الرقم ٥ في العدد ٥٠٢', '٥٠٠', 'انتقل الرقم ٥ إلى منزلة المئات. خمس مئات تساوي ٥٠٠.'],
  ],
  explanation: 'حدّد منزلة الرقم في كل عدد، ثم صِل الرقم بالقيمة التي تمثلها تلك المنزلة.',
};

const fractions = {
  id: 'order-g3-equivalent-fractions', title: 'ابنِ كسرًا يكافئ النصف',
  grade: 'g3', subject: 'math',
  steps: [
    'أرسم مستطيلًا وأقسّمه إلى نصفين متساويين.',
    'أظلّل أحد النصفين ليمثّل ١/٢ من المستطيل.',
    'أقسّم كل نصف إلى جزأين متساويين، وأُبقي التظليل في مكانه.',
    'أعدّ جزأين مظلّلين من أربعة، ثم أكتب ١/٢ = ٢/٤.',
  ],
  explanation: 'بقيت مساحة الجزء المظلّل كما هي بعد تقسيم كل نصف. لذلك يمثّل الربعان المقدار نفسه الذي يمثّله النصف.',
};

const multiplication = {
  id: 'error-g3-equal-groups', title: 'اكتشف الخطأ في حساب الخرزات',
  grade: 'g3', subject: 'math',
  statements: [
    'رتّبت ٣ صفوف من الخرز، في كل صف ٤ خرزات. في المصفوفة ١٢ خرزة.',
    'أحسب عدد الخرزات بجمع ٤ + ٤ + ٤.',
    'لأحسب عدد الخرزات، أجمع عدد الصفوف وعدد الخرزات في صف واحد فأحصل على ٧.',
  ],
  wrong: 2,
  correction: 'لدينا ٣ مجموعات من ٤ خرزات. نجمع ٤ ثلاث مرات فنحصل على ١٢ خرزة.',
};

function unit(pack, kind) {
  return {id: pack.id, grade: pack.grade, subject: pack.subject, kind, title: pack.title,
    packId: pack.id, modes: [kind], passage: null, relatedResources: ['test-g3-math'], weeks: []};
}

const planeShapes = {
  id: 'quiz-g3-plane-shapes',
  grade: 'g3', subject: 'math', kind: 'bank', modes: ['quiz'],
  title: 'ميّز الأشكال المستوية بأضلاعها ورؤوسها وزواياها',
  questionIds: ['test-g3-math-32', 'expand-test-g3-math-32-a', 'fresh28-gap-test-g3-math-32-right-corners'],
  passage: null, relatedResources: ['test-g3-math'], weeks: [],
};

export function updateGradeThreeUnits(units) {
  const original = units.find(row => row.id === place.id);
  if (!original) return units; // A scoped catalogue can omit this grade or activity.
  original.title = place.title;
  original.contentRevision = 2;
  for (const row of [unit(fractions, 'order'), unit(multiplication, 'error'), planeShapes]) {
    if (!units.some(existing => existing.id === row.id)) units.push(row);
  }
  return units;
}

export function updateGradeThreePacks(packs) {
  const original = packs.matches.find(row => row.id === place.id);
  if (!original) throw Error('place_value_match_missing');
  Object.assign(original, place);
  if (!packs.orders.some(row => row.id === fractions.id)) packs.orders.push(fractions);
  if (!packs.errors.some(row => row.id === multiplication.id)) packs.errors.push(multiplication);
  return packs;
}

export function updateGradeThreeVideoLinks(videos) {
  const related = new Map([
    ['math-g3-place-value', [place.id, 'number-g3']],
    ['math-g3-multiplication-arrays', [multiplication.id]],
    ['math-g3-equivalent-fractions', [fractions.id]],
    ['math-g3-plane-shapes', [planeShapes.id]],
  ]);
  for (const video of videos) {
    const activities = related.get(video.id);
    if (activities) video.activityIds = [...activities];
  }
  return videos;
}
