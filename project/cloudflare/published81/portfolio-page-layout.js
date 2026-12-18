// Compose physical A4 leaves once. Print, preview and the portable edition use the same DOM.
const arabic = value => Number(value).toLocaleString('ar-SA-u-nu-arab',{useGrouping:false});
const atomic = '.np-card,.np-atlas-card,.pf-material-question,figure,.np-note,.np-box,.np-response,.np-lines,.np-record-field,[data-keep-together]';
const keepNext = '.np-kicker,.np-lead,.np-chapter-context,.pf-material-caption,.np-writing-label,h2,h3,h4,h5,figcaption';
const resourceCards = '.np-atlas-card,.np-card[data-resource]';

function cardContinuationHead(doc,original){
  const head=original.querySelector(':scope > header.np-taskhead');
  const title=head?.querySelector('h4'),code=head?.querySelector(':scope > bdi');
  const pathLabel=original.dataset.pathLabel?.trim(),resource=original.dataset.resource?.trim();
  if(!head||!title||!pathLabel||!resource||code?.textContent.trim()!==resource){
    const error=Error('تعذّر تحديد عنوان بطاقة المتابعة ومسارها.');error.code='portfolio_continuation_identity_missing';throw error;
  }
  const context=doc.createElement('p');context.className='np-chapter-context np-card-continuation-context';context.textContent=pathLabel;
  const copy=doc.importNode(head,true);copy.dataset.portfolioContinuationHead='true';
  copy.removeAttribute('id');for(const node of copy.querySelectorAll('[id]'))node.removeAttribute('id');
  copy.querySelector('h4').append(doc.createTextNode(' (متابعة)'));
  return [context,copy];
}

function rememberFirstPage(tokens,firstPage,number){
  for(const token of tokens)for(const element of [...token.parents,...token.nodes]){
    if(element.id&&!firstPage.has(element.id))firstPage.set(element.id,number);
    if(element.matches(resourceCards)&&!firstPage.has(element))firstPage.set(element,number);
  }
}

function assertSplitProgress(group,parts){
  const weight=tokens=>{let text=0,elements=0;for(const token of tokens)for(const node of token.nodes){text+=node.textContent.length;elements+=1+node.querySelectorAll('*').length;}return [text,elements,tokens.length];};
  const before=weight(group),smaller=part=>{const next=weight(part);for(let i=0;i<before.length;i++)if(next[i]!==before[i])return next[i]<before[i];return false;};
  if(!Array.isArray(parts)||parts.length<2||parts.some(part=>!part.length||!smaller(part))){
    const error=Error('تعذّر تقسيم المحتوى إلى أجزاء أصغر للطباعة.');error.code='portfolio_split_no_progress';throw error;
  }
}

export function assertPortfolioCurrent(current){
  let active=true;
  try{if(typeof current==='function')active=current()===true;}catch(error){if(error?.code==='portfolio_pagination_timeout')throw error;active=false;}
  if(!active){const error=Error('تغيّر الملف أثناء التجهيز. أعد فتح المعاينة.');error.code='portfolio_cancelled';throw error;}
}

// Fonts, image decoding and asset fetches must release an obsolete preparation
// even when the browser resource promise never settles.
export function waitForPortfolioResource(operation,{current,timeout=20000,onCancel}={}){
  let timer,watch;
  const cancel=()=>{try{onCancel?.();}catch{}};
  const deadline=new Promise((resolve,reject)=>{
    const check=()=>{try{assertPortfolioCurrent(current);}catch(error){cancel();reject(error);}};
    timer=setTimeout(()=>{cancel();const error=Error('استغرق تحميل موارد الملف وقتًا طويلًا. أعد المحاولة.');error.code='portfolio_resource_timeout';reject(error);},Math.max(1,timeout));
    watch=setInterval(check,100);check();
  });
  const resource=Promise.resolve().then(()=>{assertPortfolioCurrent(current);return typeof operation==='function'?operation():operation;});
  return Promise.race([resource,deadline]).then(value=>{assertPortfolioCurrent(current);return value;}).finally(()=>{clearTimeout(timer);clearInterval(watch);});
}

function sourceGroups(section) {
  const groups=[];
  let pending=[],pathLabel='';
  function emit(node,parents,atomicGroup=[node]){
    const nextPath=node.dataset?.pathLabel;
    if(nextPath)pathLabel=nextPath;
    const token={nodes:atomicGroup,parents,section,pathLabel};
    if(node.matches(keepNext))pending.push(token);
    else{groups.push([...pending,token]);pending=[];}
  }
  function visit(node,parents){
    if(node.matches('.np-running,.np-page-heading,.np-page-footer'))return;
    if(node.dataset.pathLabel)pathLabel=node.dataset.pathLabel;
    if(node.classList.contains('np-chapter-context')&&!node.dataset.pathLabel)pathLabel=node.textContent.trim();
    if(node.matches('table') && node.tBodies.length && node.tBodies[0].rows.length){
      // Do not break a set of rows connected by a spanning cell.
      for(const body of node.tBodies){
        const rows=Array.from(body.rows);
        for(let i=0;i<rows.length;){
          let end=i+1;
          for(let j=i;j<end;j++){
            for(const cell of rows[j].cells){
              end=Math.max(end,cell.rowSpan===0?rows.length:Math.min(rows.length,j+cell.rowSpan));
            }
          }
          emit(rows[i],[...parents,node,body],rows.slice(i,end));i=end;
        }
      }
      if(node.tFoot)emit(node.tFoot,[...parents,node]);
      return;
    }
    if(node.matches('div,article,section') && node.children.length && !node.matches(atomic) &&
      !Array.from(node.childNodes).some(n=>n.nodeType===3&&n.textContent.trim())){
      for(const child of node.children)visit(child,[...parents,node]);
      return;
    }
    emit(node,parents);
  }
  for(const child of section.children)visit(child,[section]);
  if(pending.length)groups.push(pending);
  return groups;
}

function contentShell(doc,original,section,firstPage,pageNumber){
  if(original===section){
    const first=!firstPage.has(section.id)||firstPage.get(section.id)===pageNumber;
    const el=doc.createElement(first?'section':'div');
    el.className='np-section-part';
    for(const attr of section.attributes)if(attr.name.startsWith('data-')||attr.name==='lang'||attr.name==='dir')el.setAttribute(attr.name,attr.value);
    el.dataset.section=section.id;
    if(first)el.id=section.id;
    else el.classList.add('np-section-continuation');
    return el;
  }
  const el=doc.importNode(original,false);
  if(original.id&&firstPage.has(original.id)&&firstPage.get(original.id)!==pageNumber)el.removeAttribute('id');
  if(el.matches('table')){
    for(const header of original.children){
      if(header.matches('caption,colgroup,thead'))el.append(doc.importNode(header,true));
    }
  }
  if(original.matches(resourceCards)&&firstPage.has(original)&&firstPage.get(original)!==pageNumber){
    el.classList.add('np-card-continuation');el.dataset.portfolioCardContinuation='true';
    el.append(...cardContinuationHead(doc,original));
  }
  return el;
}

function pageFrame(doc,book,number,title,school,logo){
  const el=doc.createElement('article');el.className='np-page np-sheet';el.dataset.page=number;
  const head=doc.createElement('header');head.className='np-page-heading';
  if(logo)head.append(doc.importNode(logo,true));
  const schoolName=doc.createElement('span');schoolName.className='np-running-school';schoolName.textContent=school;
  const context=doc.createElement('span');context.className='np-running-context';head.append(schoolName,context);
  const flow=doc.createElement('div');flow.className='np-flow';
  const footer=doc.createElement('footer');footer.className='np-page-footer';
  const titleSpan=doc.createElement('span');titleSpan.className='np-folio-title';titleSpan.textContent=title;
  const counter=doc.createElement('bdi');counter.className='np-page-number';counter.textContent=arabic(number);
  footer.append(titleSpan,counter);el.append(head,flow,footer);book.append(el);
  return {el,flow,context,containers:new Map(),number,count:0,firstLabel:'',lastSection:''};
}

function referenceLeaf(doc,kind,number,template){
  const leaf=doc.createElement('div');
  leaf.className='np-sheet np-page rt-facsimile rt-'+kind;
  leaf.dataset.page=number;
  const transcript=doc.createElement('div');
  transcript.className='np-reference-transcript';
  if(kind==='opening'){
    transcript.textContent='بسم الله الرحمن الرحيم';
  }else{
    leaf.id='goals';
    const heading=doc.createElement('h2');
    heading.textContent=template==='national'?'الهدف من الاختبارات الوطنية نافس':'أهداف الاختبارات';
    const list=doc.createElement('ol');
    for(const objective of [
      'تقويم التحصيل التعليمي لطلبة المدارس.',
      'تحفيز التميز والتنافس الإيجابي بين المدارس ومكاتب وإدارات التعليم.',
      'توفير التقارير والبيانات المفصلة حول التحصيل العلمي للطلبة والمتغيرات المؤثرة فيه.',
      'تمكين التحليل العلمي لأداء المنظومة لوضع الحلول وتحسين الأداء.',
      'قياس مؤشرات الاختبارات الوطنية في برنامج تنمية القدرات البشرية، ودعم تحقيق مستهدفاتها.'
    ]){
      const li=doc.createElement('li');li.textContent=objective;list.append(li);
    }
    transcript.append(heading,list);
  }
  leaf.append(transcript);
  return leaf;
}

function addGroup(page,tokens,firstPage){
  const added=[],newContainers=[];
  for(const token of tokens){
    let target=page.flow;
    for(const original of token.parents){
      if(!page.containers.has(original)){
        const shell=contentShell(page.el.ownerDocument,original,token.section,firstPage,page.number);
        target.append(shell);added.push(shell);newContainers.push(original);
        page.containers.set(original,shell);
        if(shell.dataset.portfolioCardContinuation==='true'&&!page.count&&!fits(page)){
          const error=Error('يتجاوز عنوان بطاقة المتابعة مساحة صفحة الطباعة.');error.code='portfolio_continuation_header_overflow';throw error;
        }
      }
      target=page.containers.get(original);
    }
    for(const item of token.nodes){
      if(target.dataset.portfolioCardContinuation==='true'&&item.matches('header.np-taskhead')&&item.parentElement?.matches(resourceCards))continue;
      const copy=page.el.ownerDocument.importNode(item,true);
      target.append(copy);added.push(copy);
    }
  }
  return ()=>{
    for(let i=added.length-1;i>=0;i--)added[i].remove();
    for(const original of newContainers)page.containers.delete(original);
  };
}

function fits(page){
  const bounds=page.el.getBoundingClientRect(),flowBounds=page.flow.getBoundingClientRect();
  if(bounds.height<100||flowBounds.height<20)return false;
  const style=page.el.ownerDocument.defaultView.getComputedStyle(page.el);
  const allowedBottom=bounds.bottom-parseFloat(style.paddingBottom||0)-parseFloat(style.borderBottomWidth||0);
  return page.el.lastElementChild.getBoundingClientRect().bottom<=allowedBottom+1 &&
    page.flow.scrollHeight<=page.flow.clientHeight+1;
}

function splitText(node){
  const text=node.textContent,half=Math.floor(text.length/2);
  let middle=text.lastIndexOf(' ',half);
  if(middle<text.length/4)middle=half;
  const walker=node.ownerDocument.createTreeWalker(node,4);
  let offset=0,cut,part;
  while((part=walker.nextNode())){
    if(offset+part.length>=middle){cut=[part,middle-offset];break;}
    offset+=part.length;
  }
  if(!cut)return null;
  const range=node.ownerDocument.createRange();
  range.selectNodeContents(node);range.setEnd(...cut);
  const a=node.cloneNode(false);a.append(range.cloneContents());
  range.selectNodeContents(node);range.setStart(...cut);
  const b=node.cloneNode(false);b.removeAttribute('id');b.append(range.cloneContents());
  return [a,b];
}

// A long school note may have several paragraphs. Split at content boundaries
// before falling back to text ranges, keeping the original Arabic text and inline markup.
function shorterGroups(tokens){
  const final=tokens[tokens.length-1],prefix=tokens.slice(0,-1),node=final.nodes[0];
  if(final.nodes.length!==1)return null;
  const copyToken=(nodes,parents=final.parents)=>({...final,nodes,parents});
  // A long reading stimulus can occupy its own leaf. Keep the question and
  // all its choices together so students never turn to an unlabelled answer list.
  if(node.matches('.pf-material-question')){
    const reading=node.querySelector(':scope > .pf-reading-group');
    if(reading){
      const item=node.cloneNode(true);
      item.querySelector(':scope > .pf-reading-group').remove();
      return [[...prefix,copyToken([reading])],[copyToken([item])]];
    }
    if(prefix.length)return [prefix,[final]];
    return null;
  }
  if(node.matches('div,aside,article,section,ol,ul') && node.children.length>1&&
    !Array.from(node.childNodes).some(n=>n.nodeType===3&&n.textContent.trim())){
    const chunks=Array.from(node.children,child=>[copyToken([child],[...final.parents,node])]);
    chunks[0].unshift(...prefix);
    return chunks;
  }
  if(node.matches('p,blockquote,li')&&node.textContent.length>180){
    const [a,b]=splitText(node)||[];
    if(!a)return null;
    return [[...prefix,copyToken([a])],[copyToken([b])]];
  }
  if(node.matches('tr')&&Array.from(node.cells).some(cell=>cell.textContent.length>180)){
    const a=node.cloneNode(false),b=node.cloneNode(false);b.removeAttribute('id');
    for(const cell of node.cells){
      const split=cell.textContent.length>180?splitText(cell):null;
      a.append(split?.[0]||cell.cloneNode(true));
      b.append(split?.[1]||cell.cloneNode(false));
    }
    return [[...prefix,copyToken([a])],[copyToken([b])]];
  }
  // Titles and lead text are still usable when a following block occupies a full page.
  if(prefix.length>1)return [[...prefix.slice(0,-1)],[prefix[prefix.length-1],final]];
  return null;
}

function decodePortfolioImages(images,options){
  return waitForPortfolioResource(()=>Promise.all(images.map(img=>img.decode())),options);
}

async function measurementFrame(assets,current,remaining=20000){
  assertPortfolioCurrent(current);
  const frame=document.createElement('iframe');
  frame.className='np-measure-frame';
  frame.tabIndex=-1;frame.setAttribute('aria-hidden','true');frame.title='قياس صفحات الطباعة';
  Object.assign(frame.style,{position:'fixed',inset:'0 auto auto -20000px',width:'1200px',height:'1400px',visibility:'hidden',pointerEvents:'none',border:'0'});
  document.body.append(frame);
  try{
    const doc=frame.contentDocument;
    doc.documentElement.lang='ar';doc.documentElement.dir='rtl';
    // Measure the document styles, independently of the editor CSS.
    const css=assets.measurementCss||assets.css;
    const style=doc.createElement('style');style.textContent=css;doc.head.append(style);
    // Wait for template artwork before removing this disposable frame. Merely
    // finishing text measurement otherwise cancels background image requests.
    const backgrounds=[...new Set(Array.from(css.matchAll(/url\(["']?(\/portfolio-art\/[a-z0-9-]+\.webp)["']?\)/g),match=>match[1]))]
      .map(src=>{const image=doc.createElement('img');image.src=src;return image;});
    await waitForPortfolioResource(()=>Promise.all([
      ...Array.from(doc.fonts,face=>face.load()),doc.fonts.ready,
      ...backgrounds.map(image=>image.decode()),
    ]),{current,timeout:Math.min(20000,remaining)});
    return frame;
  }catch(error){frame.remove();throw error;}
}

export async function paginatePortfolio(doc,{assets,current}){
  const started=Date.now(),deadline=started+120000;
  const check=()=>{
    assertPortfolioCurrent(current);
    if(Date.now()>=deadline){const error=Error('استغرق توزيع صفحات الملف أكثر من دقيقتين. قلّل نطاق الملف وأعد المحاولة.');error.code='portfolio_pagination_timeout';throw error;}
  };
  const resourceOptions=()=>({current:()=>{check();return true;},timeout:Math.min(20000,Math.max(1,deadline-Date.now()))});
  check();
  const original=doc.querySelector('.np-book');
  if(!original||original.classList.contains('np-paginated'))return doc;
  const sheets=Array.from(original.children);
  const cover=sheets.find(n=>n.matches('.np-cover')),index=sheets.find(n=>n.matches('.np-index'));
  const sections=sheets.filter(n=>n.matches('section[id]'));
  if(!cover||!index||!sections.length)throw Error('تعذّر تحديد أقسام الملف قبل ترقيمه.');
  const frame=await measurementFrame(assets,()=>{check();return true;},deadline-Date.now());
  try{
    check();
    const measure=frame.contentDocument,book=measure.createElement('main');
    book.className=original.className+' np-paginated';
    if(original.dataset.template)book.dataset.template=original.dataset.template;
    measure.body.append(book);
    const office=book.classList.contains('np-office');
    const result=doc.createDocumentFragment(),firstPage=new Map();
    const title=cover.querySelector('h1')?.textContent.trim()||doc.title;
    const school=original.classList.contains('np-blank-school')?'الملف المدرسي':cover.querySelector('.np-office-masthead strong,.np-school')?.textContent.trim()||'';
    const logo=cover.querySelector('.np-brand img')||sections[0].querySelector('.np-running img');
    let number=office?2:3,page,lastPaint=performance.now();
    const finish=()=>{
      if(!page)return;
      result.append(doc.adoptNode(page.el));page=null;
    };
    for(const section of sections){
      check();
      const sectionTitle=section.querySelector('h2')?.textContent.trim()||section.id;
      finish();
      if(section.id==='goals'){
        const goals=referenceLeaf(doc,'source-goals',number+1,original.dataset.template);
        if(office){
          const heading=doc.createElement('h3');heading.textContent='أهداف الاختبارات الوطنية';
          section.querySelector('.np-lead').after(heading,goals.querySelector('ol'));
        }else{
          result.append(goals);firstPage.set('goals',++number);
        }
      }
      const groups=sourceGroups(section);
      // Keep a final source note with real preceding content when it must move
      // to another leaf. Oversized pairs may still split on an empty page.
      let archivePair,archiveParts;
      if(office&&groups.length>1&&groups.at(-1).some(token=>token.nodes[0].matches('.np-archive-references'))){
        archiveParts=groups.splice(-2,2);archivePair=archiveParts.flat();groups.push(archivePair);
      }
      for(let at=0;at<groups.length;at++){
        check();
        if(performance.now()-lastPaint>70){
          await new Promise(resolve=>setTimeout(resolve,0));
          check();
          lastPaint=performance.now();
        }
        const group=groups[at];
        if(group.some(token=>token.nodes[0].matches('.np-source-page,.np-teacher-key-start'))&&page?.count)finish();
        if(!page){
          page=pageFrame(measure,book,++number,title,school,logo);
          page.el.dataset.section=section.id;
          if(section.dataset.chapterType)page.el.dataset.chapterType=section.dataset.chapterType;
        }
        const pathLabel=group.findLast(t=>t.pathLabel)?.pathLabel;
        const label=pathLabel&&pathLabel!==sectionTitle?pathLabel:'';
        const previousContext=page.context.textContent;
        page.context.textContent=(page.firstLabel&&page.firstLabel!==label?page.firstLabel+' / '+label:label)||(office?sectionTitle:'');
        const rollback=addGroup(page,group,firstPage);
        // Images supplied by the user can have landscape or portrait dimensions.
        const images=[...page.flow.querySelectorAll('img')].filter(img=>!img.complete);
        if(images.length)await decodePortfolioImages(images,resourceOptions());
        check();
        if(!fits(page)){
          rollback();page.context.textContent=previousContext;
          if(page.count){finish();at--;continue;}
          const parts=group===archivePair?archiveParts:shorterGroups(group);
          if(!parts)throw Error('يتجاوز محتوى قسم «'+sectionTitle+'» مساحة صفحة الطباعة.');
          assertSplitProgress(group,parts);
          groups.splice(at,1,...parts);at--;continue;
        }
        if(!firstPage.has(section.id))firstPage.set(section.id,page.number);
        rememberFirstPage(group,firstPage,page.number);
        page.firstLabel||=label;page.count++;page.lastSection=section.id;
      }
    }
    finish();
    check();
    cover.classList.add('np-page');cover.dataset.page=1;
    index.classList.add('np-page');index.dataset.page=office?2:3;
    for(const link of index.querySelectorAll('a[href^="#"]')){
      const pageNumber=firstPage.get(link.getAttribute('href').slice(1));
      if(!pageNumber)continue;
      let label=link.querySelector('.np-toc-page');
      if(!label){label=doc.createElement('bdi');label.className='np-toc-page';link.append(label);}
      label.textContent=arabic(pageNumber);label.setAttribute('aria-label','صفحة '+arabic(pageNumber));
    }
    if(office)original.replaceChildren(cover,index,result);
    else original.replaceChildren(cover,referenceLeaf(doc,'opening',2,original.dataset.template),index,result);
    original.classList.add('np-paginated');
    original.dataset.pages=number;
    return doc;
  }finally{frame.remove();}
}
