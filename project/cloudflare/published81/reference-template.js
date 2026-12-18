// Artwork is carried by the self-contained stylesheet. The document keeps real
// headings, linked table entries, and school-owned values in the same places.
const completeSectionTitles={
  overview:'نشرة تعريفية عن الاختبار', groups:'الفئة المستهدفة', skills:'المهارات المستهدفة',
  guides:'أدلة وإرشادات الاختبار', preparation:'خطط التهيئة للاختبارات الوطنية',
  mock:'نماذج اختبارات محاكية', answer:'ورقة إجابة اختبار نافس', worksheets:'أوراق العمل',
  procedure:'الخطط الإجرائية', remediation:'الخطط العلاجية', enrichment:'الخطة الإثرائية',
  evidence:'شواهد التدريب'
};

export function applyReferenceTemplate(doc,context){
  const book=doc.querySelector('.np-book'),cover=book.querySelector('.np-cover');
  const complete=book.dataset.template!=='national';
  const {scope,teacher}=context;
  const grade=scope.grade||'all';
  cover.dataset.grade=grade;
  cover.dataset.for=teacher?'school':'learner';
  cover.dataset.liveTitle=!teacher||complete&&grade!=='all'?'yes':'no';
  cover.dataset.liveSubjects=scope.subject||grade==='g3'?'yes':'no';
  const title=cover.querySelector('h1');
  if(!teacher)title.textContent='أوراق المتعلم';
  else if(complete)title.textContent=grade==='all'?'ملف نافس لكل الصفوف المستهدفة':'ملف نافس';
  else title.textContent='ملف الاختبارات الوطنية (نافس)';
  const metadata=cover.querySelector('.np-edition');
  const details=[];
  if(!complete)details.push(cover.querySelector('.np-cover-grade').textContent,Array.from(cover.querySelectorAll('.np-cover-subjects span'),span=>span.textContent).join(' – '));
  const skillName=cover.querySelector('.np-cover-skill')?.textContent;
  if(skillName)details.push(skillName);
  details.push(metadata.textContent);
  metadata.textContent=details.filter(Boolean).join(' · ');

  if(teacher){
    for(const [field,label] of [['preparedBy',complete?'إعداد':'معلم/ة المادة'],['principalName','مدير/ة المدرسة']]){
      const value=String(context[field]||'').trim();
      if(!value)continue;
      const entry=doc.createElement('span');
      entry.className='np-ref-person';
      entry.dataset.field=field;entry.dataset.long=value.length>36?'yes':'no';
      entry.setAttribute('aria-label',label+' '+value);
      entry.textContent=value;
      cover.append(entry);
    }
  }
  if(complete){
    const scopeLabels={reading:'لغتي',math:'رياضيات',science:'علوم'};
    for(const node of cover.querySelectorAll('.np-cover-subjects [data-subject]'))node.textContent=scopeLabels[node.dataset.subject]||node.textContent;
    for(const [id,text] of Object.entries(completeSectionTitles)){
      const section=doc.getElementById(id),index=book.querySelector('.np-index a[href="#'+id+'"] .np-toc-title');
      if(section?.querySelector('h2'))section.querySelector('h2').textContent=text;
      if(index)index.textContent=text;
    }
  }
}
