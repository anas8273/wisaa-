// Server-only editorial revisions. Keys, answer text, curriculum metadata and
// archived attempts remain unchanged. Never apply to an unreviewed source hash.
const revisions = {
  's2-biology': ['f253b15ac92b93e8f7f51d9dc6ebcf2f27c1e1563d4c7a654f1fb6859c3135e5', {
    'ws-s2-biology-final-s2-a-q2-r28': [
      'تسترخي العضلتان فيتحرك الساعد دون شدّ عضلي', null,
      'تنقبض ثلاثية الرؤوس وتسترخي ذات الرأسين', 'تتمدد ذات الرأسين فتدفع الساعد إلى أعلى'],
    'ws-s2-biology-final-s2-a-q6-r28': [
      'بقي الجلوكوز في الأوعية ولم يمرّ إلى الراشح', 'انتقل من الدم إلى النبيب بالإفراز الأنبوبي', null,
      'انتقل من النبيب إلى المثانة فخُزّن فيها'],
    'ws-s2-biology-final-s2-a-q7-r28': [
      null, 'تمنع الطيات انتقال المغذيات عبر الجدار',
      'تزيد الطيات صلابة الجدار دون تغيير مساحته', 'تقل مساحة التلامس بين المغذيات والجدار'],
    'ws-s2-biology-final-s2-a-q8-r28': [
      'إلى تجويف الأمعاء عبر قناة هضمية', null,
      'إلى سطح الجلد عن طريق القنوات العرقية', 'إلى تجويف المفصل عبر قناة إفرازية'],
    'ws-s2-biology-final-s2-b-q7-r28': [
      null, 'زيادة معدل امتصاص المغذيات',
      'ثبات مساحة السطح الماصّ ومعدل الامتصاص', 'ازدياد مساحة السطح الملامس للغذاء'],
  }],
  's2-physics': ['8fc902c969b3c1e02e72ad4989fad948f94c52e367acb93d85f81f14505a73f0', {
    'ws-s2-physics-final-s2-b-q3-r28': [
      'عند وقوع مركز الكتلة فوق مركز القاعدة',
      'عند زيادة الوزن مع بقائه فوق مركز القاعدة',
      'عندما تتسع قاعدة الإسناد حول خط عمل الوزن', null],
  }],
  's3-digital': ['9b68329cb2eda452d394efc9d39d1ff73f16e862c74847ac3eea101188c52f69', {
    'ws-s3-digital-final-s2-a-q6-r29': [
      'إتاحة نسخة للقراءة مع إبقاء وصولهم إلى الأصل',
      'تغيير اسم المجلد والإبقاء على أذونات الفريق',
      'نقل الملفات داخل المجلد المشترك دون تعديل الأذونات', null],
    'ws-s3-digital-final-s2-a-q7-r29': [
      'تغيير لون خلفية كل شاشة في التطبيق', null,
      'تصغير جميع الأيقونات في الشاشات', 'إخفاء عنوان الشاشة عند ظهور الأيقونة'],
  }],
  's3-physics': ['f61be161bbd70b479131c53c3f28dbe6c8f694199f844af21a9ebe642c2a76b8', {
    'ws-s3-physics-final-s1-a-q7-r28': [
      'ينكسر مبتعدًا عن العمود المقام', 'ينعكس كليًا عند دخوله من الهواء', null,
      'ينفذ في الزجاج موازيًا لسطح الفصل'],
    'ws-s3-physics-final-s1-b-q7-r28': [
      'ينقص قياس زاويته مع العمود', null, 'يزداد تردده عند نفاذه إلى الهواء',
      'تنخفض سرعته عند دخوله الهواء'],
  }],
};

// Called strictly after the pack has passed its original pin and schema checks.
// Copy only the four affected packs. The caller revalidates and freezes the result.
export function reviseCatalogChoices(pack, descriptor) {
  const revision = revisions[descriptor.key];
  if (!revision || revision[0] !== descriptor.sha256) return pack;
  const changed = structuredClone(pack);
  const pending = new Map(Object.entries(revision[1]));
  for (const pool of Object.values(changed.semesters)) for (const model of pool.models) {
    for (const q of model.items) {
      const choices = pending.get(q.id);
      if (!choices) continue;
      if (choices[q.c] !== null || choices.filter(x => x === null).length !== 1)
        throw new Error('catalog_choice_revision_mismatch');
      q.o = choices.map((text, i) => text ?? q.o[i]);
      if (new Set(q.o.map(x=>x.trim())).size !== 4)
        throw new Error('catalog_choice_revision_duplicate');
      q.choiceRevision = 'ar65';
      q.revision = (q.revision || 1) + 1;
      q.humanExpertVerified = false;
      q.needsHumanSmeSignoff = true;
      pending.delete(q.id);
    }
  }
  if (pending.size) throw new Error('catalog_choice_revision_incomplete');
  return changed;
}
