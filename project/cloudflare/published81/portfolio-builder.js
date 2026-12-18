import {createAttachments} from '/portfolio-attachments.js';
import {interpret} from '/portfolio-intent.js';
import {waitForPortfolioResource} from '/portfolio-page-layout.js';
import {validatePortfolioCardActivities,createPortfolioActivityLinks,loadPortfolioQr} from '/portfolio-activity-links.js';
export function selectPortfolioSourceLinks(links,{grade='',keys=[],learner=false,includeArchive=true}={}){
  if(!includeArchive||learner||!Array.isArray(links))return [];
  return links.filter(link=>link&&Array.isArray(link.sections)&&link.sections.some(key=>keys.includes(key))&&
    Array.isArray(link.grades)&&(!grade||link.grades.includes(grade)));
}
export function createBuilder(root, sections, initial, status, request) {
  const gradeNames={g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'};
  const subjectNames={reading:'القراءة',math:'الرياضيات',science:'العلوم'};
  const learnerSections=new Set(['mock','answer','worksheets','enrichment']);
  const el=(tag,content)=>{const item=document.createElement(tag);if(content!=null)item.textContent=content;return item;};
  const option=(select,value,text)=>{const item=el('option',text);item.value=value;select.append(item);};
  const field=(tag,title)=>{const label=el('label',title),input=el(tag);label.append(input);root.append(label);return input;};
  const grade=field('select','الصف'),subject=field('select','المادة'),skill=field('select','المهارة'),edition=field('select','الطبعة');
  grade.name='portfolio-grade';subject.name='portfolio-subject';skill.name='portfolio-skill';edition.name='portfolio-edition';
  const template=field('select','قالب الطباعة');template.name='portfolio-template';
  option(template,'complete','ملف نافس لكل الصفوف المستهدفة');
  option(template,'national','ملف الاختبارات الوطنية (نافس)');
  option(template,'office','طبعة مدرسية · ألوان وزارة التعليم');
  const identity=el('details');identity.className='pf-school-identity';
  identity.append(el('summary','هوية الطبعة المدرسية'));
  const blankLabel=el('label'),blank=el('input');blank.type='checkbox';blank.name='portfolio-blank-school';blank.checked=initial?.blankSchool===true;
  blankLabel.append(blank,document.createTextNode('قالب فارغ للتعبئة، بدون بيانات المدرسة أو مرفقاتها'));identity.append(blankLabel);
  const logoLabel=el('label','شعار المدرسة (اختياري)'),logoInput=el('input'),logoImage=el('img'),removeLogo=el('button','إزالة شعار المدرسة');
  logoInput.type='file';logoInput.name='portfolio-school-logo';logoInput.accept='image/png,image/jpeg';
  logoImage.alt='شعار المدرسة المختار';logoImage.width=72;logoImage.height=56;logoImage.style.objectFit='contain';
  removeLogo.type='button';logoLabel.append(logoInput);
  const guide=el('a','دليل الهوية البصرية لوزارة التعليم');
  guide.href='https://moe.gov.sa/media/uploads/0d/0de85f5e7fd85d1c855b714f8e9f734a7750da0d92f5c5c5c6af9b74ae393ad7.pdf';guide.target='_blank';guide.rel='noopener';
  identity.append(logoLabel,logoImage,removeLogo,el('p','يظهر اسم مدرستك وشعارها على الغلاف. تُجهّز صورة الشعار على جهازك.'),guide);root.append(identity);
  let schoolLogo='',logoRevision=0,logoPending=false;
  function applyLogo(value){
    schoolLogo=value;logoImage.hidden=removeLogo.hidden=!value;
    if(value)logoImage.src=value;else logoImage.removeAttribute('src');
  }
  applyLogo(typeof initial?.schoolLogo==='string'&&initial.schoolLogo.length<=1400000&&/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(initial.schoolLogo)?initial.schoolLogo:'');
  removeLogo.onclick=()=>{logoRevision++;logoPending=false;logoInput.value='';applyLogo('');};
  logoInput.onchange=async()=>{
    const file=logoInput.files[0],revision=++logoRevision;
    if(!file){logoPending=false;return;}
    logoPending=true;let url,canvas;
    try{
      if(!['image/png','image/jpeg'].includes(file.type)||file.size>4*1024*1024)throw Error('اختر شعارًا بصيغة PNG أو JPEG حجمه ٤ ميجابايت أو أقل.');
      const img=new Image();url=URL.createObjectURL(file);img.src=url;
      await waitForPortfolioResource(()=>img.decode(),{current:()=>root.isConnected&&revision===logoRevision});
      const ratio=Math.min(1,480/Math.max(img.naturalWidth,img.naturalHeight));
      canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
      canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);applyLogo(canvas.toDataURL('image/png'));
      status.textContent='أُضيف شعار المدرسة إلى غلاف الطبعة المدرسية.';
    }catch(error){if(revision===logoRevision&&root.isConnected)status.textContent=error.message.startsWith('اختر')?error.message:'تعذّرت قراءة صورة شعار المدرسة.';}
    finally{if(url)URL.revokeObjectURL(url);if(canvas)canvas.width=canvas.height=1;if(revision===logoRevision){logoPending=false;logoInput.value='';}}
  };
  const updateIdentity=()=>{identity.hidden=template.value!=='office';};template.onchange=updateIdentity;updateIdentity();
  const volume=field('select','محتوى الأدلة المرجعية');volume.name='portfolio-volume';
  option(volume,'all','جميع مهارات النطاق المختار');
  option(volume,'practical','ملف تنفيذي · مهارة تطبيقية لكل صف ومادة');
  const term=field('input','الفصل أو العام الدراسي (اختياري)');term.maxLength=80;
  const credits=el('details');credits.append(el('summary','أسماء غلاف ملف المدرسة (اختياري)'));root.append(credits);
  function creditField(title,name){
    const label=el('label',title),input=el('input');input.name=name;input.maxLength=80;
    label.append(input);credits.append(label);return input;
  }
  const preparedBy=creditField('إعداد','portfolio-prepared-by');
  const principalName=creditField('مدير أو مديرة المدرسة','portfolio-principal');
  option(grade,'','جميع الصفوف المستهدفة');for(const [id,title] of Object.entries(gradeNames))option(grade,id,title);
  option(edition,'school','ملف المدرسة والمعلم');option(edition,'learner','أوراق المتعلم');
  const parts=el('details'),summary=el('summary','تخصيص الأقسام'),checks=new Map();parts.className='pf-parts';parts.append(summary);root.append(parts);
  for(const [key,title] of sections){const label=el('label'),box=el('input');box.type='checkbox';box.value=key;box.checked=true;label.append(box,document.createTextNode(title));parts.append(label);checks.set(key,box);}
  const archiveLabel=el('label'),archiveBox=el('input');archiveBox.type='checkbox';archiveBox.name='portfolio-include-archive';archiveBox.checked=initial?.includeArchive===true;
  archiveLabel.append(archiveBox,document.createTextNode('إدراج روابط الأرشيف الخارجي الاختيارية (Google Drive)'));parts.append(archiveLabel);
  const assistant=el('details'),askLabel=el('label','ما الملف الذي تريد تجهيزه؟'),prompt=el('input'),run=el('button','تطبيق الطلب على الخيارات');
  assistant.className='pf-prompt';prompt.maxLength=240;prompt.placeholder='مثال: ملف نافس كامل للسادس في العلوم';run.type='button';
  askLabel.append(prompt);assistant.append(el('summary','تحديد المحتوى بوصف مكتوب'),askLabel,run);root.append(assistant);
  const attachments=createAttachments(root,sections,status,initial?.attachments);
  const notice=el('p');notice.className='pf-composition';notice.setAttribute('role','status');root.append(notice);
  let material,publication,catalog,refs,activityMap,answerClearedForRef=false;
  function subjects(preferred){
    subject.replaceChildren();option(subject,'','جميع المواد المستهدفة');
    for(const [id,title] of Object.entries(subjectNames))if(grade.value!=='g3'||id!=='science')option(subject,id,title);
    subject.value=[...subject.options].some(o=>o.value===preferred)?preferred:'';
  }
  function skills(preferred){
    skill.replaceChildren();option(skill,'','جميع مهارات النطاق');
    if(!catalog)return;
    const group=el('optgroup');group.label='مهارات بنك المنصة';
    for(const s of material.skills(catalog,grade.value,subject.value))option(group,'bank:'+s.id,s.label+' · '+gradeNames[s.grade]+' · '+subjectNames[s.subject]);
    skill.append(group);
    const other=el('optgroup');other.label='مهارات خطط وأوراق العمل المرجعية';
    for(const r of refs.skills)if((!grade.value||r.grade===grade.value)&&(!subject.value||r.subject===subject.value))option(other,'ref:'+r.id,r.id+' · '+r.title);
    skill.append(other);if([...skill.options].some(o=>o.value===preferred))skill.value=preferred;
  }
  function syncAnswerForSkill(){
    const answerBox=checks.get('answer');
    if(!answerBox)return;
    if(edition.value==='learner'&&skill.value.startsWith('ref:')){
      if(answerBox.checked){answerBox.checked=false;answerClearedForRef=true;}
    }else if(answerClearedForRef){
      if(edition.value==='learner'&&!answerBox.disabled)answerBox.checked=true;
      answerClearedForRef=false;
    }
  }
  function editionChange(changeSelection,userTriggered=false){
    const isLearner=edition.value==='learner';
    credits.hidden=isLearner;archiveLabel.hidden=isLearner;
    if(userTriggered&&isLearner){template.value='office';updateIdentity();}
    for(const [key,box] of checks){
      box.disabled=isLearner&&!learnerSections.has(key);
      if(changeSelection)box.checked=!box.disabled&&!(isLearner&&key==='answer'&&skill.value.startsWith('ref:'));
    }
    if(changeSelection)answerClearedForRef=isLearner&&skill.value.startsWith('ref:')&&!checks.get('answer')?.checked;
    refresh();
  }
  const keys=()=>[...checks].filter(([,box])=>box.checked&&!box.disabled).map(([key])=>key);
  function referenceSelection(choice){
    const paths=new Set();
    return refs.skills.filter(r=>{
      if(choice.grade&&r.grade!==choice.grade||choice.subject&&r.subject!==choice.subject||choice.skill&&choice.skill!=='ref:'+r.id)return false;
      if(choice.volume!=='practical')return true;
      const path=r.grade+'/'+r.subject;if(paths.has(path))return false;paths.add(path);return true;
    });
  }
  function refresh(){
    if(!catalog)return;
    const refCount=referenceSelection({grade:grade.value,subject:subject.value,skill:skill.value,volume:volume.value}).length;
    notice.textContent=[gradeNames[grade.value]||'جميع الصفوف',subjectNames[subject.value]||'المواد المستهدفة',keys().length.toLocaleString('ar-SA-u-nu-arab')+' أقسام',refCount.toLocaleString('ar-SA-u-nu-arab')+' مهارة من الخطط المرجعية'].join(' · ');
    if(skill.value.startsWith('ref:')){
      const row=refs.skills.find(r=>'ref:'+r.id===skill.value);
      if(row)notice.textContent+=' · ناتج التعلّم: '+row.outcomeIds.map(code=>refs.outcomes[code].title).join('، ');
    }
  }
  grade.onchange=()=>{subjects(subject.value);skills();syncAnswerForSkill();refresh();};subject.onchange=()=>{skills();syncAnswerForSkill();refresh();};skill.onchange=()=>{syncAnswerForSkill();refresh();};edition.onchange=()=>editionChange(true,true);parts.onchange=({target})=>{if(target?.value==='answer')answerClearedForRef=false;refresh();};volume.onchange=refresh;
  function apply(intent){
    let g=intent.grade||'',s=intent.subject||'',requested=intent.skill||'';
    if(intent.resource){
      const row=refs.skills.find(r=>r.id===intent.resource);
      if(!row||g&&row.grade!==g||s&&row.subject!==s)throw Error('رمز المهارة لا يطابق النطاق المطلوب. راجع الصف والمادة والرمز.');
      g=row.grade;s=row.subject;requested='ref:'+row.id;
    }
    if(['national','complete','office'].includes(intent.template))template.value=intent.template;
    updateIdentity();
    grade.value=Object.hasOwn(gradeNames,g)?g:'';subjects(s);skills(requested);
    edition.value=intent.learner?'learner':'school';editionChange(true);
    if(intent.keys?.length)for(const [key,box] of checks)box.checked=!box.disabled&&intent.keys.includes(key);
    volume.value=intent.volume==='practical'?'practical':'all';refresh();
  }
  run.onclick=()=>{try{
    if(!prompt.value.trim())throw Error('اكتب الصف أو المادة أو نوع الملف أولًا.');
    const intent=interpret(prompt.value,{grade:grade.value,subject:subject.value,learner:edition.value==='learner'});
    if(!intent.resource){
      const unique=material.skills(catalog,intent.grade,intent.subject).filter(r=>prompt.value.includes(r.label));
      if(unique.length===1)intent.skill='bank:'+unique[0].id;
    }
    apply(intent);status.textContent='طُبّقت الخيارات الظاهرة. يمكنك الآن تنزيل الملف أو طباعته.';
  }catch(error){status.textContent=error.message;}};
  prompt.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();run.click();}};
  async function load(){
    if(catalog)return;
    [material,publication]=await Promise.all([import('/portfolio-materials.js'),import('/portfolio-publication.js')]);
    const [nextRefs,nextCatalog]=await Promise.all([request('/portfolio?view=reference-materials'),material.load()]);
    if(nextRefs.version!==1||!Array.isArray(nextRefs.skills)||!nextRefs.skills.length||!nextRefs.skills.every(r=>
      ['id','title','prompt','expectedAnswer','guided','remedial','extension'].every(k=>typeof r[k]==='string'&&r[k].trim())&&
      r.outcomeIds?.length&&r.outcomeIds.every(id=>nextRefs.outcomes?.[id]?.title)))throw Error('تعذر التحقق من فهرس خطط الصفوف. حدّث الصفحة وأعد المحاولة.');
    if(!Array.isArray(nextRefs.sourceLinks))throw Error('تعذّر تحميل مراجع ملف نافس. حدّث الصفحة وأعد المحاولة.');
    const response=await fetch('/portfolio-card-activities.json',{credentials:'same-origin',cache:'no-cache'});
    if(!response.ok)throw Error('تعذّر تحميل روابط أنشطة الملف. أعد المحاولة.');
    const nextActivityMap=validatePortfolioCardActivities(await response.json(),nextRefs.skills);
    refs=nextRefs;catalog=nextCatalog;activityMap=nextActivityMap;
    const q=new URLSearchParams(location.search);
    const initialSelection=initial || {grade:q.get('grade'),subject:q.get('subject'),resource:q.get('resource'),keys:q.get('sections')?.split(',').filter(k=>checks.has(k)),learner:q.get('edition')==='learner',volume:q.get('volume'),template:q.get('template')};
    apply(initialSelection);term.value=initial?.term||'';
    preparedBy.value=initial?.preparedBy||'';principalName.value=initial?.principalName||'';
  }
  function state(){return {grade:grade.value,subject:subject.value,skill:skill.value,keys:keys(),learner:edition.value==='learner',volume:volume.value,template:template.value,term:term.value.trim(),preparedBy:preparedBy.value.trim(),principalName:principalName.value.trim(),schoolLogo,blankSchool:blank.checked,includeArchive:archiveBox.checked,attachments:attachments.state()};}
  async function prepare(context,offline){
    const current=()=>typeof context.current!=='function'||context.current()===true;
    const check=()=>{if(!current())throw Error('تغيّر الملف أثناء التجهيز. أعد فتح المعاينة.');};
    check();
    const choice=state();if(!choice.keys.length)throw Error('اختر قسمًا واحدًا على الأقل لتجهيز الملف.');
    const blankSchool=choice.template==='office'&&choice.blankSchool;
    if(choice.template==='office'&&!blankSchool&&logoPending)throw Error('انتظر اكتمال تجهيز شعار المدرسة قبل إخراج الملف.');
    const scope={grade:choice.grade,subject:choice.subject,skill:''};
    const referenceOnly=choice.skill.startsWith('ref:'),bankSkill=choice.skill.startsWith('bank:');
    const id=choice.skill.slice(choice.skill.indexOf(':')+1);let skillLabel='';
    const resources=referenceSelection(choice);
    let selection,teacherKeys;
    if(referenceOnly){if(!resources.length)throw Error('تعذّر تحديد الرمز في دليل المهارات.');scope.grade=resources[0].grade;scope.subject=resources[0].subject;skillLabel=resources[0].title;scope.skill=id;}
    else {
      const fresh=await waitForPortfolioResource(()=>material.load(),{current});
      check();
      if(bankSkill){const row=material.skills(fresh,scope.grade,scope.subject).find(r=>r.id===id);if(!row)throw Error('تغيّر فهرس المهارات. حدّث الصفحة وأعد تحديد المهارة.');scope.grade=row.grade;scope.subject=row.subject;scope.skill=row.id;skillLabel=row.label;}
      selection=material.select(fresh,scope);
      if(!choice.learner&&choice.keys.includes('answer')){
        const result=await waitForPortfolioResource(()=>request('/portfolio?'+new URLSearchParams({view:'mock-key',...scope})),{current});
        check();
        teacherKeys=new Map(result.keys.map(row=>[row.id,row.index]));
        const items=selection.paths.flatMap(p=>p.diagnostic.map(d=>d.item));
        if(items.length!==teacherKeys.size||items.some(i=>!Number.isInteger(teacherKeys.get(i.id))||!i.options[teacherKeys.get(i.id)]))throw Error('تغيّر النموذج أثناء إعداد مفتاح المعلم. أعد تجهيز الملف.');
      }
    }
    check();
    const qr=await waitForPortfolioResource(()=>loadPortfolioQr(),{current});
    check();
    const activityLinks=createPortfolioActivityLinks(activityMap,{origin:location.origin,qrcode:qr});
    const loadedAssets=await publication.loadAssets(current);
    // Measure using the same local authorized font URLs as the online book.
    // Only the detached, saved HTML needs data-fonts for offline use.
    const assets=offline?{...await publication.portableAssets(loadedAssets,current),measurementCss:loadedAssets.css}:loadedAssets;
    check();
    const sourceLinks=selectPortfolioSourceLinks(refs.sourceLinks,{grade:scope.grade,keys:choice.keys,learner:choice.learner,includeArchive:choice.includeArchive});
    const records=blankSchool?{school:{name:'المدرسة'},saved:[],report:{skills:[],cohorts:[]},tasks:[],growthSummary:null}:{};
    return publication.composePortfolio({...context,...records,sections:sections.filter(([key])=>choice.keys.includes(key)),material,selection,teacherKeys,scope,resources,activityLinks,sourceLinks,volume:choice.volume,outcomes:refs.outcomes,teacher:!choice.learner,referenceOnly,bank:!referenceOnly,skillLabel,term:blankSchool?'':choice.term,template:choice.template,schoolLogo:blankSchool?'':choice.schoolLogo,blankSchool,preparedBy:choice.learner||blankSchool?'':choice.preparedBy,principalName:choice.learner||blankSchool?'':choice.principalName,attachments:blankSchool?[]:attachments.select(choice.keys,choice.learner)},assets);
  }
  subjects('');skills();return {load,state,prepare};
}
