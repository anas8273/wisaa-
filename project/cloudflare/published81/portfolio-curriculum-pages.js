import {appendPortfolioActivity} from '/portfolio-activity-links.js';
const gradeName={g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'};
const subjectName={reading:'القراءة',math:'الرياضيات',science:'العلوم'};
const n=value=>new Intl.NumberFormat('ar-SA-u-nu-arab').format(value);
const name=r=>gradeName[r.grade]+' · '+subjectName[r.subject];
const subjects={reading:'حدّد العبارة التي استدللت بها من النص.',math:'اكتب خطوات الحل وتحقّق من معقولية النتيجة.',science:'اربط تفسيرك بملاحظة أو بدليل من المعطيات.'};
function node(doc,tag,text,cls){
  const item=doc.createElement(tag);if(text!=null)item.textContent=text;if(cls)item.className=cls;return item;
}
function labeled(parent,label,text,cls=''){
  const doc=parent.ownerDocument,part=node(doc,'div',null,'np-step '+cls);
  part.append(node(doc,'strong',label),node(doc,'p',text));parent.append(part);
}
function byPath(rows){
  const groups=new Map();
  for(const r of rows){const key=r.grade+'/'+r.subject;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
  return [...groups.values()];
}
function pathTitle(parent,r){
  const title=node(parent.ownerDocument,'h3',name(r),'np-chapter-context');
  title.dataset.pathLabel=name(r);title.dataset.subject=r.subject;parent.append(title);
}
function card(parent,r,type){
  const doc=parent.ownerDocument,block=node(doc,'article',null,'np-card '+type);
  block.dataset.resource=r.id;block.dataset.pathLabel=name(r);block.dataset.subject=r.subject;
  const header=node(doc,'header',null,'np-taskhead'),code=node(doc,'bdi',r.id);
  code.dir='ltr';header.append(node(doc,'h4',r.title),code);block.append(header);parent.append(block);return block;
}
function writing(parent,label){
  const doc=parent.ownerDocument;parent.append(node(doc,'p',label,'np-writing-label'),node(doc,'div',null,'np-lines'));
}
export function curriculumConfig(context){
  const keys=new Set(context.sections.map(([key])=>key));
  return {sectionKeys:keys,atlas:context.teacher&&context.volume!=='practical'&&context.resources.length>12&&keys.has('worksheets')&&['goals','remediation','enrichment','answer'].some(k=>keys.has(k))};
}
function outcomeText(parent,r,context){
  const doc=parent.ownerDocument,line=node(doc,'div',null,'np-alignment');line.append(node(doc,'strong','ناتج التعلّم'));
  for(const id of r.outcomeIds){
    const item=context.outcomes[id],row=node(doc,'p'),code=node(doc,'bdi',id);
    code.dir='ltr';row.append(doc.createTextNode(item.title+'   '),code,doc.createTextNode('   ·   وثيقة النواتج ص '+n(item.documentPage)));line.append(row);
  }
  parent.append(line);
}
function atlasCards(parent,ctx){
  for(const group of byPath(ctx.resources)){
    pathTitle(parent,group[0]);
    for(const r of group){
      const block=card(parent,r,'np-atlas-card');
      if(ctx.sectionKeys.has('goals')||ctx.sectionKeys.has('skills'))outcomeText(block,r,ctx);
      labeled(block,'تشخيص',r.prompt,'np-diagnostic');labeled(block,'تطبيق موجّه',r.guided,'np-guided');
      if(ctx.sectionKeys.has('remediation'))labeled(block,'عند التعثّر',r.remedial,'np-remedial');
      if(ctx.sectionKeys.has('enrichment'))labeled(block,'بعد الإتقان',r.extension,'np-extension');
      if(ctx.sectionKeys.has('answer'))labeled(block,'إجابة التشخيص',r.expectedAnswer,'np-solution');
      appendPortfolioActivity(block,r,ctx);
    }
  }
}
export function appendCurriculum(parent,key,ctx,table){
  const doc=parent.ownerDocument,heading=text=>parent.append(node(doc,'h3',text)),p=text=>parent.append(node(doc,'p',text));
  const groups=byPath(ctx.resources),references=ctx.atlas?groups.map(g=>g[0]):ctx.resources;
  if(key==='atlas'){atlasCards(parent,ctx);return;}
  if(key==='goals'){
    if(ctx.scopedSkills.length){
      const row=ctx.scopedSkills[0],label=gradeName[row.grade]+' · '+subjectName[row.subject];
      labeled(parent,'مهارة للمتابعة من نتائج المدرسة',label+' — '+row.skill+'؛ '+n(row.correct)+' إجابة صحيحة من '+n(row.opportunities)+' فرصة. راجع أداء الطلاب في بند مستقل بعد التدخل.','np-guided');
    }
    if(references.length){
      const rows=[];for(const r of references)for(const id of r.outcomeIds){const obj=ctx.outcomes[id];rows.push([name(r),obj.title,id,'ص '+n(obj.documentPage)]);}
      heading(ctx.atlas?'أمثلة لنواتج العمل حسب الصف والمادة':'نواتج العمل المختارة');
      table(parent,['المسار','الناتج المرصود','رمز الناتج','الوثيقة'],rows);
      if(ctx.atlas)p('ترد بقية النواتج وصفحاتها مع بطاقات المهارات في الملحق.');
    }else if(ctx.bank)ctx.material.append(doc,parent,key,ctx.selection);
    writing(parent,'هدف المدرسة القابل للقياس وموعد التحقق');
  }
  if(key==='skills'){
    if(ctx.scopedSkills.length)table(parent,['المسار','المهارة','الصحيح / فرص الإجابة'],ctx.scopedSkills.map(s=>[name(s),s.skill,n(s.correct)+' / '+n(s.opportunities)]));
    else if(ctx.teacher)p('لم تُسجّل نتائج صفية مؤهلة ضمن النطاق المختار خلال آخر ٩٠ يومًا.');
    if(ctx.report.limited&&ctx.teacher)p('يشمل الحساب آخر أربعين مشاركة مؤهلة ضمن فترة التقرير.');
    if(groups.length)table(parent,['الصف والمادة','المهارات المدرجة','مثال من النطاق'],groups.map(g=>[name(g[0]),n(g.length),g[0].title]));
    if(ctx.bank){
      if(!ctx.atlas&&ctx.volume!=='practical')ctx.material.append(doc,parent,key,ctx.selection);
      else table(parent,['مسار بنك المنصة','المهارات المتاحة','المهارة المستخدمة في التدريب الموجّه'],ctx.selection.paths.map(s=>[s.label,n(s.skills.length),s.primary.label]));
    }
  }
  if(key==='guides'){
    table(parent,['الجهة','قبل التطبيق','أثناءه أو بعده'],[
      ['إدارة المدرسة','تحديد القاعات والأجهزة ومسؤول كل موقع.','توثيق أي عائق إجرائي ومتابعة معالجته.'],
      ['المعلم','مطابقة المهمة مع صف الطالب وناتج التعلم.','توصيف موضع التعثر واختيار بند جديد للتحقق.'],
      ['الطالب','تجربة قراءة السؤال وتسجيل اختيار واحد.','مراجعة رقم البند وتفسير الإجابة عند الطلب.'],
      ['الأسرة','تهيئة النوم والحضور والاحتياجات العملية.','مناقشة تجربة الطالب وتشجيعه على شرح ما تعلمه.']]);
    const a=node(doc,'a','الاختبارات الوطنية نافس · الأدلة والتعليمات الرسمية');a.href='https://etec.gov.sa/ar/programs/nafs';parent.append(a);
    if(ctx.resources.length)p('يشير رقم صفحة الناتج في بطاقات المهارات إلى وثيقة نواتج التعلّم الرسمية لعام ٢٠٢٦.');
  }
  if(ctx.bank&&['mock','answer','worksheets','remediation','enrichment'].includes(key))ctx.material.append(doc,parent,key,ctx.selection);
  let teacherKeyStarted=false;
  const teacherHeading=text=>{
    const h=node(doc,'h3',text,!teacherKeyStarted?'np-teacher-key-start':'');
    parent.append(h);
    if(!teacherKeyStarted){
      teacherKeyStarted=true;
      parent.append(node(doc,'p','نسخة المعلم — تُفصل هذه الصفحة عن ورقة إجابة الطالب عند الطباعة.','pf-material-caption'));
    }
  };
  if(key==='answer'&&ctx.teacher&&ctx.bank){
    teacherHeading('مفتاح المعلم للنموذج التدريبي');table(parent,['المسار','رقم البند','الإجابة'],ctx.selection.paths.flatMap(path=>path.diagnostic.map(({item},i)=>{
      const index=ctx.teacherKeys.get(item.id);return [path.label,n(i+1),['أ','ب','ج','د'][index]+' · '+item.options[index]];
    })));
  }
  if(key==='mock'&&ctx.referenceOnly){for(const r of references){const block=card(parent,r,'np-diagnostic-card');labeled(block,'مهمة البداية',r.prompt);writing(block,subjects[r.subject]);appendPortfolioActivity(block,r,ctx);}}
  if(key==='answer'&&ctx.referenceOnly)table(parent,['المهارة','إجابتي','دليلي'],references.map(r=>[r.id+' · '+r.title,'','']));
  if(key==='answer'&&ctx.teacher&&references.length){
    teacherHeading('دليل تصحيح تطبيقات المهارات المرجعية');
    if(ctx.atlas)p('ترد إجابة التشخيص في بطاقة كل مهارة بالملحق، تحت عنوان «إجابة التشخيص».');
    else table(parent,['الرمز','المهارة','استجابة مرجعية للتشخيص'],references.map(r=>[r.id,r.title,r.expectedAnswer]));
  }
  if(key==='worksheets'&&references.length){
    if(ctx.atlas)p('تعرض أوراق العمل هنا نموذجًا جاهزًا للتطبيق. يجمع الملحق لكل مهارة سؤال التشخيص والتطبيق وبقية المواد التي اخترتها.');
    const set=ctx.atlas?references.slice(0,1):references;
    for(const g of byPath(set)){
      pathTitle(parent,g[0]);
      for(const r of g){
        const block=card(parent,r,'np-worksheet');
        if(!ctx.referenceOnly)labeled(block,'أستكشف',r.prompt,'np-diagnostic');
        labeled(block,'أطبّق',r.guided,'np-guided');writing(block,subjects[r.subject]);
        appendPortfolioActivity(block,r,ctx);
      }
    }
  }
  if(key==='remediation'&&references.length){
    heading('خطة الدعم حسب موضع التعثّر');
    table(parent,['المهارة','خطوة الدعم','دليل المتابعة'],references.map(r=>[r.id+' · '+r.title,r.remedial,subjects[r.subject]]));
    if(ctx.atlas)p('خطوة العلاج الخاصة بكل رمز مدرجة في بطاقته بالملحق.');
  }
  if(key==='enrichment'&&references.length){
    if(ctx.atlas)p('هذه أمثلة من المسارات المختارة. المهمة الكاملة لكل رمز مدرجة في بطاقة المهارة.');
    for(const g of byPath(ctx.atlas?references.slice(0,1):references)){
      pathTitle(parent,g[0]);for(const r of g){const block=card(parent,r,'np-extension-card');labeled(block,'أنقل ما تعلمته',r.extension,'np-extension');writing(block,'كيف تحققت من صحة استدلالك؟');appendPortfolioActivity(block,r,ctx);}
    }
  }
}
