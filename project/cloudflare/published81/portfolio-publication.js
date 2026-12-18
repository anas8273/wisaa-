import {appendSchoolRecord} from '/portfolio-school-records.js';
import {appendCurriculum,curriculumConfig} from '/portfolio-curriculum-pages.js';
import {paginatePortfolio,assertPortfolioCurrent,waitForPortfolioResource} from '/portfolio-page-layout.js';
import {applyReferenceTemplate} from '/reference-template.js';
let assetsPromise,offlineStyle;
export function appendArchiveReferences(doc,sheet,key,context){
  if(context.teacher!==true)return;
  const links=(Array.isArray(context.sourceLinks)?context.sourceLinks:[]).filter(link=>{
    if(!link||typeof link.title!=='string'||!Array.isArray(link.sections)||!link.sections.includes(key)||
       !Array.isArray(link.grades)||context.scope?.grade&&!link.grades.includes(context.scope.grade))return false;
    try{
      const url=new URL(link.href);
      return url.protocol==='https:'&&url.hostname==='drive.google.com'&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash&&
        /^[A-Za-z0-9_-]{10,100}$/.test(link.id)&&
        (url.pathname==='/file/d/'+link.id+'/view'||url.pathname==='/drive/folders/'+link.id);
    }catch{return false;}
  });
  if(!links.length)return;
  const box=doc.createElement('aside');box.className='np-note np-archive-references';
  const title=doc.createElement('h3');title.textContent='مراجع أرشيفية';box.append(title);
  const notice=doc.createElement('p');notice.textContent='قد تتطلب هذه المراجع تسجيل الدخول إلى Google Drive أو إذنًا من مالك الملف؛ إتاحتها العامة غير متحققة.';box.append(notice);
  const list=doc.createElement('ul');
  for(const link of links){
    const item=doc.createElement('li'),anchor=doc.createElement('a');
    anchor.href=link.href;anchor.target='_blank';anchor.rel='noopener';
    anchor.textContent=link.title+(Number.isSafeInteger(link.year)?' · '+link.year+' هـ':'');
    item.append(anchor);list.append(item);
  }
  box.append(list);sheet.append(box);
}
function formatBookText(doc,book){
  if(typeof window.NafsText?.format!=='function')throw Error('تعذّر تحميل منسّق الرموز الرياضية. حدّث الصفحة وأعد المحاولة.');
  const walker=doc.createTreeWalker(book,4),texts=[];let node;
  while((node=walker.nextNode()))if(node.nodeValue.trim()&&!node.parentElement?.closest('bdi,svg,script,style,template'))texts.push(node);
  for(const text of texts){
    const fragment=doc.createElement('span');fragment.innerHTML=window.NafsText.format(text.nodeValue);
    text.replaceWith(...Array.from(fragment.childNodes));
  }
}
async function assetResource(path,current,binary=false){
  const controller=new AbortController();
  try{return await waitForPortfolioResource(async()=>{
    const response=await fetch(path,{credentials:'same-origin',cache:'no-cache',signal:controller.signal});
    if(!response.ok)throw Error('تعذّر تحميل أصول ملف نافس. أعد المحاولة.');
    return binary?new Uint8Array(await response.arrayBuffer()):response.text();
  },{current,onCancel:()=>controller.abort()});}
  finally{controller.abort();}
}
// Keep the large document artwork out of both Worker bundles. Failed loads
// clear the promise so a later user retry can recover after an interruption.
export async function loadAssets(current){
  assertPortfolioCurrent(current);
  if(!assetsPromise)assetsPromise=Promise.all([
    assetResource('/portfolio-document.css',current),assetResource('/portfolio-template-art.json',current),
    assetResource('/brand/nafs-symbol.svg',current),assetResource('/fonts/portfolio-changa-OFL.txt',current),
  ]).then(([css,artwork,symbol,fontLicense])=>{
    const art=JSON.parse(artwork);
    symbol=symbol.replace(/^\s*<\?xml[^>]*\?>\s*/,'');
    if(!css.includes('.np-paginated')||!css.includes('NafesReferenceBody')||
       !/^\s*<svg\b/.test(symbol)||typeof art.illustration!=='string'||
       !/^data:image\/(?:svg\+xml|png|webp|jpeg)[;,]/.test(art.illustration)||!fontLicense.trim())
      throw Error('تعذّر التحقق من أصول ملف نافس. حدّث الصفحة وأعد المحاولة.');
    return Object.freeze({css,logo:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(symbol),coverArt:art.illustration,fontLicense});
  }).catch(error=>{assetsPromise=undefined;offlineStyle=undefined;throw error;});
  const pending=assetsPromise;
  try{return await waitForPortfolioResource(()=>pending,{current});}
  catch(error){if(assetsPromise===pending)assetsPromise=undefined;offlineStyle=undefined;throw error;}
}
export async function portableAssets(assets,current){
  assertPortfolioCurrent(current);
  if(offlineStyle)return {...assets,css:offlineStyle};
  const files=[...new Set(Array.from(assets.css.matchAll(/url\(["']?(\/(?:portfolio-art\/rt-[a-z0-9-]+\.webp|fonts\/(?:portfolio-changa-bold|noto-arabic-(?:400|700))\.ttf))["']?\)/g),match=>match[1]))];
  let embedded;
  try{embedded=await Promise.all(files.map(async path=>{
    const bytes=await assetResource(path,current,true);
    const font=path.endsWith('.ttf');
    if(!bytes.length||bytes.length>2*1024*1024||font&&(bytes[0]!==0||bytes[1]!==1))throw Error('تعذّر التحقق من أصول الطباعة المحلية.');
    let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return 'data:'+(font?'font/ttf':'image/webp')+';base64,'+btoa(binary);
  }));assertPortfolioCurrent(current);}
  catch(error){assetsPromise=undefined;offlineStyle=undefined;throw error;}
  const notoLicense=await assetResource('/fonts/NotoSansArabic-OFL.txt',current);
  offlineStyle=files.reduce((css,path,i)=>css.replaceAll(path,embedded[i]),assets.css)+'\n/* '+notoLicense.replaceAll('*/','* /')+' */';
  return {...assets,css:offlineStyle};
}
export function composePortfolio(context, assets) {
  assertPortfolioCurrent(context.current);
  const {school, sections, saved, report, tasks, selection, resources, scope, material, teacher, bank, referenceOnly, skillLabel} = context;
  const doc = document.implementation.createHTMLDocument(context.blankSchool?'ملف نافس المدرسي':'ملف نافس المدرسي · '+school.name);
  const el = (tag, value, cls) => {
    const item = doc.createElement(tag);
    if (value != null) item.textContent = value;
    if (cls) item.className = cls;
    return item;
  };
  const num = value => new Intl.NumberFormat('ar-SA-u-nu-arab').format(value);
  const date = value => new Date(value).toLocaleDateString('ar-SA-u-ca-gregory-nu-arab');
  const grades = {g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'};
  const subjects = {reading:'القراءة',math:'الرياضيات',science:'العلوم'};
  const matches = row => (!scope.grade || row.grade===scope.grade) && (!scope.subject || row.subject===scope.subject) &&
    (!scope.skill || row.skill===skillLabel || row.skill===scope.skill);
  const matchedTasks = tasks.filter(matches);
  const skills = (report.skills || []).filter(matches);
  function table(parent, heads, rows) {
    if (!rows.length) return;
    const t=el('table'),head=t.createTHead().insertRow(),body=t.createTBody();
    for(const title of heads){const cell=el('th',title);cell.scope='col';head.append(cell);}
    for(const values of rows){
      const row=body.insertRow();
      for(const value of values){
        const cell=row.insertCell();
        for(const part of String(value).split(/(\b(?:[RMS][369]-\d{2}|\d+(?:-\d+){3,})\b)/g)){
          if(/^[A-Z0-9]+-/.test(part)){const code=el('bdi',part);code.dir='ltr';cell.append(code);}
          else cell.append(doc.createTextNode(part));
        }
      }
    }
    parent.append(t);
  }
  const scopeName=[grades[scope.grade]||'جميع الصفوف المستهدفة',subjects[scope.subject]||'',skillLabel].filter(Boolean).join(' · ');
  const owner={...context,scopeName,matchedTasks,scopedSkills:skills,...curriculumConfig(context)};
  const book=el('main',null,'np-book');
  const national=context.template==='national';
  const office=context.template==='office';
  book.classList.add(office?'np-office':national?'np-ref-national':'np-ref-learning');
  book.dataset.edition=teacher?'school':'learner';
  if(context.blankSchool)book.classList.add('np-blank-school');
  if(!office)book.dataset.template=national?'national':'complete';
  const metadata=el('meta');metadata.setAttribute('charset','utf-8');
  const viewport=el('meta');viewport.name='viewport';viewport.content='width=device-width, initial-scale=1';
  const license=el('template');license.id='font-license';license.content.append(doc.createTextNode(assets.fontLicense));
  doc.documentElement.lang='ar';doc.documentElement.dir='rtl';doc.head.prepend(metadata);
  const style=el('template');style.id='np-offline-style';style.content.append(doc.createTextNode(assets.css));
  doc.head.append(viewport,style,license);doc.body.append(book);
  const logo=()=>{const img=el('img');img.src=assets.logo;img.alt='';return img;};
  const running=title=>{const row=el('div',null,'np-running');row.append(el('span',school.name+' / '+title),logo());return row;};
  const sectionName=teacher?'الملف المدرسي':'أوراق المتعلم';
  const cover=el('header',null,'np-sheet np-cover'),art=el('img',null,'np-cover-art');
  art.src=assets.coverArt;art.alt='نافس';cover.append(art);
  const body=el('div',null,'np-coverbody');
  body.append(el('p','الاختبارات الوطنية','np-cover-eyebrow'),el('h1',teacher?'ملف نافس المدرسي':'أوراق المتعلم'),el('p',grades[scope.grade]||'للصفوف المستهدفة','np-cover-grade'));
  const strands=el('p',null,'np-cover-subjects');
  const active=scope.subject?[scope.subject]:Object.keys(subjects).filter(s=>!(scope.grade==='g3'&&s==='science'));
  for(const s of active){const part=el('span',subjects[s]);part.dataset.subject=s;strands.append(part);}
  body.append(strands);
  if(skillLabel)body.append(el('p',skillLabel,'np-cover-skill'));
  const colophon=el('div',null,'np-colophon');
  colophon.append(el('p',school.name,'np-school'));
  const metaLine=[context.term,context.blankSchool?'':date(Date.now()),teacher?(context.volume==='practical'?'الملف التنفيذي':'طبعة المدرسة والمعلم'):'نسخة الطالب'].filter(Boolean);
  colophon.append(el('p',metaLine.join('  ·  '),'np-edition'));
  cover.append(body,colophon);book.append(cover);
  if(office){
    art.remove();
    const masthead=el('div',null,'np-office-masthead');
    const owner=el('div');owner.append(el('strong',context.blankSchool?'اسم المدرسة  ................................................':school.name),el('span','بسم الله الرحمن الرحيم'));
    masthead.append(owner);cover.prepend(masthead);
    if(context.schoolLogo){const mark=el('img',null,'np-school-logo');mark.src=context.schoolLogo;mark.alt='شعار '+school.name;masthead.prepend(mark);}
    const credits=el('dl',null,'np-office-credits');
    if(teacher)for(const [label,value] of [['إعداد',context.preparedBy],['مدير المدرسة',context.principalName]]){
      if(value){const row=el('div');row.append(el('dt',label),el('dd',value));credits.append(row);}
    }
    colophon.querySelector('.np-school').textContent='من إعداد المدرسة في منصة نافس';
    if(credits.children.length)colophon.prepend(credits);
  }
  const toc=el('nav',null,'np-sheet np-index');toc.setAttribute('aria-label','فهرس الملف');
  toc.append(running('فهرس المحتويات'),el('h2','فهرس المحتويات'),el('p',scopeName,'np-toc-scope'));
  const columnTitles=el('div',null,'np-toc-labels');columnTitles.setAttribute('aria-hidden','true');
  columnTitles.append(el('span','م'),el('span','الموضوع'),el('span','الصفحة'));
  const items=el('ol');toc.append(columnTitles,items);book.append(toc);
  const ordered=[...sections];
  if(owner.atlas)ordered.push(['atlas','دليل المهارات والأنشطة','','بطاقات قابلة للاستخدام في التحضير والتدريس، مرتبة حسب الصف والمادة.']);
  if(office&&teacher)ordered.push(['approval','اعتماد الخطة ومتابعتها','','يسجّل فريق المدرسة من راجع الخطة واعتمدها، ومتى سيعود إلى نتائج التنفيذ.']);
  const facts=el('div',null,'np-facts');
  const totalOutcomes=new Set(resources.flatMap(r=>r.outcomeIds)).size;
  for(const [value,label] of [[resources.length,'مهارة مرجعية'],[totalOutcomes,'ناتج تعلّم'],[owner.sectionKeys.has('mock')?(bank?selection.questionCount:resources.length):0,'بنود تدريبية']]){
    if(value){const stat=el('div');stat.append(el('strong',num(value)),el('span',label));facts.append(stat);}
  }
  if(facts.children.length)toc.append(facts);
  const directions={
    overview:'يبدأ الفريق من بيانات الصف المتاحة، ويتابع كل إجراء حتى قياس أثره.',
    groups:'يُحدَّد لكل فريق دوره في التهيئة والتطبيق وتوثيق النتائج.',
    goals:'اربط الهدف بأداء يمكن ملاحظته عند تطبيق مهمة مستقلة.',
    skills:'تُقرأ مهارات الصف إلى جانب فرص الإجابة المسجّلة للمدرسة.',
    guides:'اختَر الإجراء المناسب لدورك في الاستعداد للاختبارات الوطنية.',
    preparation:'سجّل موعد التنفيذ وطريقة التحقق عند اكتمال كل خطوة.',
    procedure:'تابع المسؤوليات والمواعيد، وسجّل قرارات الفريق في محضر الاجتماع.',
    mock:referenceOnly?'اقرأ المهمة التشخيصية واكتب خطوات الحل قبل المراجعة.':'اقرأ كل بند وسجّل اختيارك قبل مراجعة الحل.',
    answer:teacher?'طابق رقم البند ومساره قبل استخدام مفتاح التصحيح.':(referenceOnly?'دوّن خلاصة إجابتك والدليل الذي اعتمدت عليه لكل مهارة.':'طابق رقم البند مع النموذج وحدّد إجابة واحدة.'),
    worksheets:'اقرأ المهمة، ونفّذ المطلوب، ثم اكتب الدليل الذي بنيت عليه إجابتك.',
    remediation:'استخدم إجابة البداية لتحديد التعثّر، ثم راقب ما ينجزه المتعلم بعد الدعم.',
    enrichment:'انقل المهارة إلى سياق جديد، وفسّر لماذا تصلح طريقة الحل في هذا السياق.',
    evidence:'اربط كل شاهد بإجراء وتاريخ تنفيذ ونتيجة يمكن مراجعتها.',
    conclusion:'يعتمد الفريق خطوته القادمة بعد مقارنة ما ثبت في القياس بما خُطّط له.'
  };
  const savedByKey=new Map(saved.map(row=>[row.key,row.text]));
  for(const [index,[key,title,,guide]] of ordered.entries()){
    const item=el('li'),link=el('a'),ordinal=el('span',num(index+1),'np-toc-order');
    link.setAttribute('href','#'+key);link.append(ordinal,el('span',title,'np-toc-title'));item.append(link);items.append(item);
    const sheet=el('section',null,'np-sheet');sheet.id=key;
    sheet.dataset.chapterType=['mock','answer','worksheets','enrichment','remediation','atlas'].includes(key)?'learning':'school';
    sheet.append(running(sectionName),el('span',key==='atlas'?'الملحق التعليمي':sectionName,'np-kicker'),el('h2',title),el('p',directions[key]||guide,'np-lead'));book.append(sheet);
    if(key==='approval'){
      const fields=el('dl',null,'np-approval-fields');
      for(const [name,label] of [['school','اسم المدرسة'],['term','الفصل أو العام الدراسي'],['prepared','إعداد الخطة'],['reviewer','مراجعة الخطة'],['principal','اسم مدير المدرسة أو مديرتها'],['date','تاريخ الاعتماد'],['next','موعد المراجعة التالية'],['signature','التوقيع'],['decision','قرار الفريق ومتابعة التنفيذ']]){
        const pair=el('div');pair.append(el('dt',label));const space=el('dd',null,'np-approval-field-'+name);space.dataset.approvalField=name;pair.append(space);fields.append(pair);
      }
      sheet.append(fields);continue;
    }
    const written=appendSchoolRecord(doc,sheet,key,owner);
    if(!written)appendCurriculum(sheet,key,owner,table);
    if(!written&&teacher&&savedByKey.get(key)?.trim()){
      const note=el('aside',null,'np-note');note.append(el('strong','تدوين المدرسة'),el('p',savedByKey.get(key)));sheet.append(note);
    }
    appendArchiveReferences(doc,sheet,key,context);
    for(const attachment of context.attachments.filter(a=>a.section===key)){
      for(const page of attachment.pages){
        const figure=el('figure',null,'np-source-page'),img=el('img');
        img.src=page.image;img.alt='صفحة المصدر '+num(page.number)+' في '+title;
        figure.append(el('figcaption',title+' / صفحة المصدر '+num(page.number)),img);sheet.append(figure);
      }
    }
  }
  if(!office)applyReferenceTemplate(doc,context);
  // The same trusted formatter used by teacher papers preserves operand and
  // comparison order in Arabic, before measuring preview/print/PDF pages.
  formatBookText(doc,book);
  return paginatePortfolio(doc,{assets,current:context.current});
}
