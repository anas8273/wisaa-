/* Local-device A4 pagination. Native printing preserves browser-shaped text;
   the explicitly labelled image PDF remains an optional 240 dpi fallback.
   No exam or answer key is uploaded to a conversion service. */
(function () {
  'use strict';
  var busy = false, loader = {}, MAX_PAGES = 64, RASTER_SCALE = 2.5, previewTokens = new WeakMap();
  var root = document.getElementById('cp-root');
  var button = document.getElementById('cp-pdf');
  var status = document.getElementById('cp-pdf-status');
  var textWorkspace = null;
  function say(message) { if (status) status.textContent = message; }
  function pageCountText(count) {
    if (count === 1) return 'صفحة واحدة';
    if (count === 2) return 'صفحتان';
    return count + (count >= 3 && count <= 10 ? ' صفحات' : ' صفحة');
  }
  function loadScript(url, available) {
    if (available()) return Promise.resolve();
    if (loader[url]) return loader[url];
    loader[url] = new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = url;
      script.onload = function () { if (available()) resolve(); else reject(new Error('تعذّر تحميل أداة PDF. أعد المحاولة.')); };
      script.onerror = function () { delete loader[url]; script.remove(); reject(new Error('تعذّر تحميل أداة PDF. تحقق من الاتصال وأعد المحاولة.')); };
      document.head.appendChild(script);
    });
    return loader[url];
  }
  function cleanClone(node, deep) {
    var clone = node.cloneNode(deep);
    function preserveAnchor(el) { if (el.id) el.setAttribute('data-pdf-anchor',el.id); el.removeAttribute('id'); }
    if (clone.removeAttribute) preserveAnchor(clone);
    if (deep && clone.querySelectorAll) clone.querySelectorAll('[id]').forEach(preserveAnchor);
    return clone;
  }
  function contentUnits(paper) {
    var target = paper.querySelector('.cp-frame-cell') || paper;
    var units = [];
    function walk(node, chain) {
      if (node.matches('.cp-page-frame,.cp-frame-sp,.cp-continuation-template,.cp-continuation-manual')) return;
      if (node.matches('.cp-saudi-body,.cp-qs,.cp-key,.cp-header-splittable,.cp-cover--splittable')) {
        Array.from(node.children).forEach(function (child) { walk(child, chain.concat(node)); });
      } else if (node.matches('.cp-key-table,.cp-admin-mirror') && node.tBodies.length) {
        Array.from(node.tBodies).forEach(function (body) {
          Array.from(body.rows).forEach(function (row) { units.push({node:row,chain:chain.concat(node,body)}); });
        });
      } else units.push({node:node,chain:chain});
    }
    Array.from(target.children).forEach(function (node) { walk(node, []); });
    // Keep the source section on each question so a page boundary can repeat
    // its context without repeating its score or counting it as a new section.
    var section = null;
    units.forEach(function (unit) {
      if (unit.node.matches('.cp-sec-banner')) section = unit.node;
      else if (unit.node.matches('.cp-q')) unit.section = section;
      else if (unit.node.matches('.cp-cover-break,.cp-closing,.cp-foot')) section = null;
    });
    var groups = [];
    for (var i = 0; i < units.length; i++) {
      var bundle = [units[i]];
      if (units[i].node.matches('.cp-sec-banner') && i + 1 < units.length && !units[i + 1].node.matches('.cp-cover-break')) bundle.push(units[++i]);
      // The last score row stays with its total and audit signatures. The table
      // header is repeated by appendUnit when the mirror continues on a page.
      if (units[i].node.matches('.cp-admin-row') && i + 1 < units.length && units[i + 1].node.matches('.cp-admin-total')) bundle.push(units[++i]);
      if (units[i].node.matches('.cp-admin-total') && i + 1 < units.length && units[i + 1].node.matches('.cp-mirror-review')) bundle.push(units[++i]);
      if (units[i].node.matches('.cp-cover-guide') && i + 1 < units.length && units[i + 1].node.matches('.cp-cover-code')) bundle.push(units[++i]);
      groups.push(bundle);
    }
    // Keep the last question/table row with its closing block, not a footer-only page.
    while (groups.length > 1 && groups[groups.length - 1].every(function (u) { return u.node.matches('.cp-closing,.cp-foot'); })) {
      var last = groups.pop(); groups[groups.length - 1] = groups[groups.length - 1].concat(last);
    }
    return groups;
  }
  // A whole item remains atomic whenever it fits a page. For oversized
  // readings and written responses use paragraph, child and answer-line
  // boundaries. Never slice a drawing, a child, or an arbitrary math node.
  function longItemParts(group) {
    var at=group.findIndex(function (unit) {return unit.node.matches('.cp-q') && !unit.fragment;});
    if (at<0) return null;
    var item=group[at],q=item.node,num=q.querySelector('.cp-q-num');
    if (!num || !q.querySelector('.cp-passage,.cp-subqs,.cp-lines')) return null;
    var parts=[],first=group.slice(0,at),chain=item.chain.concat(q);
    function part(node,parents) {
      return {node:node,chain:parents,section:item.section,fragment:q,number:num.textContent};
    }
    Array.from(q.children).forEach(function (child) {
      if (child.matches('.cp-passage,.cp-subqs,.cp-lines') && child.children.length) {
        var inner=chain.concat(child),lines=child.matches('.cp-lines');
        Array.from(child.children).forEach(function (node,i) {
          if(node.matches('.cp-passage-p') && !node.children.length && node.textContent.length>520) {
            // Split plain reading prose at whitespace, retaining every character.
            var text=node.textContent,start=0;
            while(start<text.length) {
              var end=text.length;
              if(end-start>520) {
                var split=text.lastIndexOf(' ',start+420);
                if(split>start+100)end=split+1;
              }
              var paragraph=cleanClone(node,false);
              paragraph.textContent=text.slice(start,end);
              parts.push([part(paragraph,inner)]);
              start=end;
            }
          } else if(lines && i%3 && parts.length)parts[parts.length-1].push(part(node,inner));
          else parts.push([part(node,inner)]);
        });
      } else if (!parts.length) first.push(part(child,chain));
      else parts.push([part(child,chain)]);
    });
    if(parts.length<2)return null;
    parts[0]=first.concat(parts[0]);
    parts[parts.length-1]=parts[parts.length-1].concat(group.slice(at+1));
    return parts;
  }
  // Long teacher-only specification tables repeat the column headers, never
  // the totals. Keep the summary, approval note and seal with the last row.
  function longSpecParts(group) {
    var at=group.findIndex(function (u) {return u.node.matches('.cp-spec-wrap');});
    if(at<0)return null;
    var wrap=group[at].node,table=wrap.querySelector('.cp-spec-table'),body=table?.tBodies[0];
    if(!body || body.rows.length<2)return null;
    var chain=group[at].chain.concat(wrap),children=Array.from(wrap.children);
    var parts=Array.from(body.rows,function(row){return [{node:row,chain:chain.concat(table,body)}];});
    var tableAt=children.indexOf(table);
    if(tableAt<0)return null;
    function asUnit(node){return {node:node,chain:chain};}
    parts[0]=group.slice(0,at).concat(children.slice(0,tableAt).map(asUnit),parts[0]);
    var last=parts[parts.length-1];
    if(table.tFoot)last.push({node:table.tFoot,chain:chain.concat(table)});
    last.push(...children.slice(tableAt+1).map(asUnit),...group.slice(at+1));
    return parts;
  }
  function makePage(paper, workspace, index) {
    if (paper.closest?.('[data-orientation="landscape"]')) workspace.classList.add('cp-pdf-landscape');
    var page = cleanClone(paper, false);
    page.classList.add('cp-pdf-sheet'); page.classList.remove('cp-page-break');
    var content = document.createElement('div'); content.className = 'cp-pdf-content';
    var continuation = null, continuationPage = null;
    if (index > 0 && (paper.hasAttribute('data-continuation-title') || paper.getAttribute('data-header-repeat') !== 'first-page')) {
      var template = paper.querySelector('.cp-continuation-template');
      if (paper.hasAttribute('data-continuation-title')) {
        continuation=document.createElement('header');continuation.className='cp-continuation-header cp-continuation-header--compact';
        var identity=document.createElement('span');identity.className='cp-continuation-identity';
        var ltr=paper.getAttribute('dir')==='ltr',label=paper.getAttribute('data-form-label');
        identity.textContent=[(ltr?'Continued: ':'تابع: ')+(paper.getAttribute('data-continuation-title')||paper.getAttribute('data-continuation-subject')||''),label?(/النموذج|\bForm\b/i.test(label)?label:(ltr?'Form ':'النموذج ')+label):'',paper.getAttribute('data-key-copy')==='1'?(ltr?'Teacher key':'مفتاح المعلم'):''].filter(Boolean).join(' · ');
        continuationPage=document.createElement('span');continuationPage.className='cp-continuation-page';
        continuationPage.textContent=ltr?'Page 88 of 88':'الصفحة ٨٨ من ٨٨';
        continuation.append(identity,continuationPage);
      }
      else if (template) { continuation=cleanClone(template,true); continuation.hidden=false; continuation.removeAttribute('hidden'); continuation.classList.remove('cp-continuation-template'); }
      else { continuation=document.createElement('div'); continuation.className='cp-pdf-cont'; continuation.textContent=paper.getAttribute('data-cont-header') || document.title.replace(/ — طباعة — وِساع$/, ''); }
      content.appendChild(continuation);
    }
    page.appendChild(content);
    var footer = document.createElement('div'); footer.className = 'cp-pdf-page-footer';
    var label = document.createElement('span'); label.setAttribute('dir','auto');
    var isKey=paper.classList.contains('cp-paper--key') || paper.classList.contains('cp-paper--inplace-key');
    label.textContent = paper.getAttribute('data-page-footer') === 'numbers-only' ? '' : ([paper.getAttribute('data-document-code'),paper.getAttribute('data-form-label'),isKey?'مفتاح الإجابة — للمعلم':''].filter(Boolean).join(' · ') || 'وِساع');
    var turn = document.createElement('span'); turn.className = 'cp-pdf-turn';
    var number = document.createElement('b'); number.setAttribute('dir','ltr');
    footer.append(label,turn,number); page.appendChild(footer); workspace.appendChild(page);
    return {source:paper,element:page,content:content,number:number,turn:turn,continuation:continuation,continuationPage:continuationPage,wrappers:new Map(),sections:new Set(),units:0,groups:[]};
  }
  function setPageNumber(page, index, total) {
    var ltr=page.source.getAttribute('dir')==='ltr',mode=page.source.getAttribute('data-digits-mode')||'ar';
    var digit=function(value){return window.WisaaPaper?.digits?window.WisaaPaper.digits(value,mode):String(value);};
    page.number.textContent=digit(index+1)+' / '+digit(total);
    if(page.continuationPage) {
      page.continuationPage.textContent=ltr?'Page '+(index+1)+' of '+total:'الصفحة '+digit(index+1)+' من '+digit(total);
    }
  }
  function sectionContinuation(section) {
    var heading = section.querySelector('strong');
    if (!heading || !heading.textContent.trim()) return null;
    var ltr = section.getAttribute('dir') === 'ltr';
    var banner = document.createElement('div'); banner.className = 'cp-sec-banner cp-sec-continuation'; banner.setAttribute('dir',ltr?'ltr':'rtl');
    var row = document.createElement('div'); row.className = 'cp-sec-r2';
    var title = document.createElement('strong'); title.setAttribute('role','heading'); title.setAttribute('aria-level','3');
    title.textContent = ltr ? heading.textContent.trim() + ' — continued' : 'تابع ' + heading.textContent.trim();
    row.appendChild(title); banner.appendChild(row);
    var bank = section.querySelector('.cp-word-bank'); if (bank) banner.appendChild(cleanClone(bank,true));
    return banner;
  }
  function appendUnit(page, unit) {
    var target = page.content;
    var made = [], sectionAdded = null, context = null;
    unit.chain.forEach(function (source) {
      var found = page.wrappers.get(source);
      if (!found) {
        found = cleanClone(source, false);
        if (source===unit.fragment && !unit.node.matches('.cp-q-head,.cp-tf-row')) {
          found.removeAttribute('data-qid');
          var title=document.createElement('div');
          title.className='cp-question-follow';
          title.textContent=source.getAttribute('dir')==='ltr' ? 'Question '+unit.number+' — continued' : 'تابع السؤال '+unit.number;
          found.appendChild(title);
        }
        if (source.tagName === 'TABLE') Array.from(source.children).filter(function (el) { return /^(THEAD|COLGROUP)$/.test(el.tagName); }).forEach(function (el) { found.appendChild(cleanClone(el,true)); });
        target.appendChild(found); page.wrappers.set(source,found); made.push({source:source,node:found});
      }
      target = found;
    });
    if (unit.node.matches('.cp-sec-banner') && !page.sections.has(unit.node)) {
      page.sections.add(unit.node); sectionAdded = unit.node;
    } else if (unit.section && !page.sections.has(unit.section)) {
      context = sectionContinuation(unit.section);
      if (context) {
        var listSource = unit.chain.find(function (source) { return source.matches('.cp-qs'); });
        var list = listSource && page.wrappers.get(listSource);
        if (list && list.parentNode) list.parentNode.insertBefore(context,list); else target.appendChild(context);
        page.sections.add(unit.section); sectionAdded = unit.section;
      }
    }
    var child = cleanClone(unit.node,true); target.appendChild(child);
    return {child:child,made:made,section:sectionAdded,context:context};
  }
  function removeAppended(page, appended) {
    appended.slice().reverse().forEach(function (item) {
      item.child.remove();
      if(item.context)item.context.remove();
      if(item.section)page.sections.delete(item.section);
      item.made.slice().reverse().forEach(function (wrapper) { wrapper.node.remove(); page.wrappers.delete(wrapper.source); });
    });
  }
  async function waitImages(element) {
    await Promise.all(Array.from(element.querySelectorAll('img')).map(async function (image) {
      try {
        if (!image.complete || !image.naturalWidth) await image.decode();
        if (image.getAttribute('data-required-image') === '1' && !(image.naturalWidth > 0 && image.naturalHeight > 0)) throw new Error();
      } catch (_) { throw new Error('تعذّر تحميل صورة في الورقة. أعد فتح المعاينة قبل تنزيل PDF.'); }
    }));
  }
  function overflows(page) {
    // A hidden measurement surface reports zero for both scroll and client
    // dimensions. It must never be accepted as a valid one-page exam.
    if(page.content.clientHeight===0 || page.content.clientWidth===0)
      throw new Error('تعذّر قياس ورقة الاختبار. أغلق نافذة الطباعة ثم أعد المعاينة قبل الحفظ.');
    if (page.content.scrollWidth > page.content.clientWidth + 1)
      throw new Error('يتجاوز محتوى الورقة عرض صفحة A4. راجع عرض الصور والجداول أو اختر الاتجاه الأفقي.');
    return page.content.scrollHeight > page.content.clientHeight + 1;
  }
  function checkPageBounds(pages) {
    for (var page of pages) {
      if (overflows(page)) throw new Error('تغيّر تخطيط الصفحة بعد الترقيم. راجع طول الأسئلة والصور قبل التصدير.');
      var frame = page.content.getBoundingClientRect();
      for (var image of page.content.querySelectorAll('img[data-required-image="1"]')) {
        var rect = image.getBoundingClientRect();
        if (!(rect.width > 0 && rect.height > 0) || rect.left < frame.left-1 || rect.right > frame.right+1 ||
            rect.top < frame.top-1 || rect.bottom > frame.bottom+1)
          throw new Error('إحدى صور الأسئلة غير ظاهرة بكاملها. راجع أبعادها قبل التصدير.');
      }
    }
  }
  function questionCount(groups) { return groups.reduce(function(n,g){return n+g.filter(function(u){return u.node.matches('.cp-q');}).length;},0); }
  function usedHeight(page) {
    var top=page.content.getBoundingClientRect().top;
    return Array.from(page.content.children).reduce(function(h,n){return Math.max(h,n.getBoundingClientRect().bottom-top);},0);
  }
  async function refill(page, groups) {
    page.content.textContent=''; page.wrappers.clear(); page.sections.clear(); page.groups=groups; page.units=0;
    if(page.continuation)page.content.appendChild(page.continuation);
    groups.forEach(function(g){g.forEach(function(u){appendUnit(page,u);});page.units+=g.length;});
    await waitImages(page.element);
  }
  async function paginate(paper, workspace) {
    var pages = [], current = makePage(paper,workspace,0); pages.push(current);
    var groups = contentUnits(paper);
    for (var index=0; index<groups.length; index++) {
      var group=groups[index];
      if(group.length===1 && group[0].node.matches('.cp-cover-break')) {
        if(current.units){current=makePage(paper,workspace,pages.length);pages.push(current);}
        continue;
      }
      var appended = group.map(function (unit) { return appendUnit(current,unit); });
      await waitImages(current.element);
      if (overflows(current)) {
        // Split only oversized, structured items. Measure the mounted clone,
        // not the narrow preview, before deciding whether to keep it together.
        var oversized=appended.some(function(entry) {
          return entry.child.matches('.cp-q,.cp-spec-wrap') && entry.child.getBoundingClientRect().height>current.content.clientHeight*.80;
        });
        removeAppended(current,appended);
        var pieces=oversized && (longItemParts(group) || longSpecParts(group));
        if (pieces) {groups.splice(index,1,...pieces);index--;continue;}
        if (current.units === 0) throw new Error('يوجد سؤال أو غلاف أطول من صفحة A4. اختصر بياناته أو جدول الرصد، أو قسّم السؤال من المحرر؛ لم يُقص أي محتوى.');
        current = makePage(paper,workspace,pages.length); pages.push(current);
        group.forEach(function (unit) { appendUnit(current,unit); });
        await waitImages(current.element);
        if (overflows(current)) throw new Error('أحد الأسئلة أو الجداول لا يتسع في صفحة A4. راجع طوله في المحرر؛ لم يُصدّر ملف ناقص.');
      }
      current.units += group.length; current.groups.push(group);
      if (pages.length > MAX_PAGES) throw new Error('تجاوزت الورقة 64 صفحة. صدّر النماذج على دفعات أصغر.');
    }
    // Use measured height, not the number of questions: one long response can
    // take more space than several MCQs. Only move contiguous question groups;
    // never move a cover, a score mirror or a standalone document header.
    if(pages.length>1) {
      var last=pages[pages.length-1],previous=pages[pages.length-2];
      if(questionCount(previous.groups) && questionCount(last.groups) && !previous.groups.concat(last.groups).some(function(g){return g.some(function(u){return !!u.fragment;});})) {
        var combined=previous.groups.concat(last.groups),original=previous.groups.length,best=original;
        var bestGap=Math.abs(usedHeight(previous)-usedHeight(last));
        for(var split=1;split<combined.length;split++) {
          if(split===original)continue;
          var moved=combined.slice(Math.min(split,original),Math.max(split,original));
          if(!moved.every(function(g){return g.some(function(u){return u.node.matches('.cp-q,.cp-sec-banner');});}))continue;
          var before=combined.slice(0,split),after=combined.slice(split);
          if(!questionCount(before)||!questionCount(after))continue;
          await refill(previous,before);await refill(last,after);
          if(overflows(previous)||overflows(last))continue;
          var gap=Math.abs(usedHeight(previous)-usedHeight(last));
          if(gap+1<bestGap){bestGap=gap;best=split;}
        }
        await refill(previous,combined.slice(0,best));await refill(last,combined.slice(best));
      }
    }
    pages.forEach(function (page,index) {
      setPageNumber(page,index,pages.length);
      page.turn.textContent = index < pages.length - 1 && paper.getAttribute('data-turnover-style') !== 'none' ? (paper.getAttribute('data-turnover-text') || '') : '';
      page.turn.setAttribute('dir',paper.getAttribute('data-turnover-style') === 'en_turnover' ? 'ltr' : 'rtl');
      page.element.querySelectorAll('[data-pages-val]').forEach(function (value) {
        value.textContent = window.WisaaPaper?.digits ? window.WisaaPaper.digits(pages.length,paper.getAttribute('data-digits-mode') || 'ar') : String(pages.length);
      });
    });
    return pages;
  }
  // Collection exports form one document, including the cover. Ordinary exam
  // forms keep their existing per-form numbering unless this explicit scope is set.
  function numberCollectionPages(pages, holder) {
    var scope=holder && holder.getAttribute('data-collection-page-scope');
    if(scope!=='bundle' && scope!=='resource')return;
    pages.forEach(function(page,index){
      setPageNumber(page,index,pages.length);
      page.element.querySelectorAll('[data-pages-val]').forEach(function(value){
        value.textContent=window.WisaaPaper?.digits ? window.WisaaPaper.digits(pages.length,page.element.getAttribute('data-digits-mode')||'ar') : String(pages.length);
      });
    });
  }
  function rememberPageCounts(pages, holder, syncOriginals) {
    var scope=holder && holder.getAttribute('data-collection-page-scope');
    var bundled=scope==='bundle' || scope==='resource',counts=new Map();
    pages.forEach(function(page){counts.set(page.source,(counts.get(page.source)||0)+1);});
    if(syncOriginals)counts.forEach(function(count,paper){paper.setAttribute('data-paginated-pages',String(bundled?pages.length:count));});
    pages.forEach(function(page){page.element.setAttribute('data-paginated-pages',String(bundled?pages.length:counts.get(page.source)));});
    // The original print DOM survives native afterprint cleanup. Synchronize
    // its header now and let subsequent measurement callbacks reuse this count.
    if(syncOriginals && typeof window.WisaaPrintMeasure==='function')window.WisaaPrintMeasure();
  }
  async function paginatePreview(holder) {
    if(!holder)throw new Error('تعذّر العثور على موضع معاينة الورقة.');
    var token=(previewTokens.get(holder)||0)+1;previewTokens.set(holder,token);
    var papers=Array.from(holder.querySelectorAll('.cp-paper')).filter(function(p){return !p.classList.contains('cp-pdf-sheet');});
    if(!papers.length)return {pages:holder.querySelectorAll('.cp-pdf-sheet').length};
    var workspace=document.createElement('div');workspace.className='cp-pdf-workspace';workspace.setAttribute('aria-hidden','true');document.body.appendChild(workspace);
    try {
      var fontWarnings=[];
      if(window.WisaaExamFonts)for(var font of new Set(papers.map(function(p){return p.getAttribute('data-exam-font')||'majalla';}))) {
        var fontState=await window.WisaaExamFonts.check(font);if(fontState.warning)fontWarnings.push(fontState.warning);
      }
      if(document.fonts?.ready)await document.fonts.ready;
      await waitImages(holder);var pages=[];
      for(var paper of papers)pages=pages.concat(await paginate(paper,workspace));
      numberCollectionPages(pages,holder);
      if(previewTokens.get(holder)!==token || !papers.every(function(p){return holder.contains(p);}))return {pages:0,stale:true};
      checkPageBounds(pages);
      rememberPageCounts(pages,holder);
      workspace.classList.add('cp-pdf-preview');workspace.removeAttribute('aria-hidden');
      holder.textContent='';holder.appendChild(workspace);workspace=null;
      holder.setAttribute('data-preview-pages',String(pages.length));return {pages:pages.length,fontWarnings:fontWarnings};
    } finally { if(workspace)workspace.remove(); }
  }
  function addLinks(pdf, pdfPage, source, anchors) {
    var rect = source.getBoundingClientRect(), scaleX = pdfPage.getWidth()/rect.width, scaleY=pdfPage.getHeight()/rect.height;
    source.querySelectorAll('a[href]').forEach(function (anchor) {
      var raw=anchor.getAttribute('href'),href,destination;
      if (raw.startsWith('#')) { try { destination=anchors.get(decodeURIComponent(raw.slice(1))); } catch(e) { return; } if(!destination)return; }
      else { try { href = new URL(raw,location.href); } catch (e) { return; } if (!/^https?:$/.test(href.protocol) || href.username || href.password) return; }
      var box = anchor.getBoundingClientRect(); if (!box.width || !box.height) return;
      var x=(box.left-rect.left)*scaleX, y=pdfPage.getHeight()-(box.bottom-rect.top)*scaleY;
      var definition={Type:'Annot',Subtype:'Link',Rect:[x,y,x+box.width*scaleX,y+box.height*scaleY],Border:[0,0,0]};
      if(destination)definition.Dest=[destination.page.ref,window.PDFLib.PDFName.of('XYZ'),0,destination.y,null];
      else definition.A={Type:'Action',S:'URI',URI:window.PDFLib.PDFString.of(href.href)};
      var annotation=pdf.context.register(pdf.context.obj(definition));
      pdfPage.node.addAnnot(annotation);
    });
  }
  // The bundled capture engine stretches each bitmap over its content box
  // and ignores object-fit. In the disposable clone only, make the content
  // box match the image and keep the measured outer box in the layout.
  function containRasterImage(image, box) {
    if (image.getAttribute('data-required-image') !== '1' || image.style.objectFit !== 'contain') return;
    var scale = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
    var padX = Math.max(0, (box.width - image.naturalWidth * scale) / 2);
    var padY = Math.max(0, (box.height - image.naturalHeight * scale) / 2);
    image.style.boxSizing = 'border-box';
    image.style.width = box.width + 'px';
    image.style.height = box.height + 'px';
    image.style.padding = padY + 'px ' + padX + 'px';
  }
  async function prepareRasterSvgImages(target) {
    // html2canvas's synchronous SVG capability probe can reject an otherwise
    // decoded SVG and omit it without rejecting the page render. Materialize
    // these images with the browser's decoder on this disposable page only.
    // The original preview/native-print DOM keeps its vector artwork.
    var count = 0;
    for (var image of Array.from(target.querySelectorAll('img'))) {
      var source = image.currentSrc || image.src || '';
      var box = image.getBoundingClientRect();
      if (!(box.width > 0 && box.height > 0)) continue;
      if (!/^data:image\/svg\+xml(?:[;,]|$)/i.test(source) && !/\.svg(?:[?#]|$)/i.test(source)) {
        containRasterImage(image, box);
        continue;
      }
      var canvas;
      try {
        if (!(image.naturalWidth > 0 && image.naturalHeight > 0)) throw new Error('Undecoded SVG');
        // Keep the intrinsic aspect ratio; object-fit remains responsible for
        // any letterboxing in a deliberately constrained image box.
        var scale = Math.min(RASTER_SCALE * Math.max(box.width / image.naturalWidth, box.height / image.naturalHeight), 4096 / image.naturalWidth, 4096 / image.naturalHeight);
        canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.ceil(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.ceil(image.naturalHeight * scale));
        var context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas context unavailable');
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        var png = canvas.toDataURL('image/png');
        if (!/^data:image\/png;base64,/i.test(png)) throw new Error('PNG encoding failed');
        // Pin the measured box before changing intrinsic dimensions. No new
        // page break, margin, or option position is introduced by conversion.
        image.style.width = box.width + 'px'; image.style.height = box.height + 'px';
        image.removeAttribute('srcset'); image.removeAttribute('sizes');
        image.src = png;
        await image.decode();
        if (!(image.naturalWidth > 0 && image.naturalHeight > 0)) throw new Error('Undecoded PNG');
        containRasterImage(image, box);
        image.setAttribute('data-pdf-rasterized-svg', '1');
        count++;
      } catch (error) {
        throw new Error('تعذّر تجهيز رسم في الورقة لملف PDF الصوري. أعد المحاولة أو استخدم PDF النصي؛ لم يُنزّل ملف ناقص.');
      } finally { if (canvas) { canvas.width = 1; canvas.height = 1; } }
    }
    return count;
  }
  function grayValue(red, green, blue) { return Math.round(red * 0.2126 + green * 0.7152 + blue * 0.0722); }
  function grayscaleCanvas(canvas) {
    // html2canvas does not implement CSS filter:grayscale. Convert the final
    // raster instead, including uploaded logos and images. Work in short bands
    // to keep the extra pixel buffer bounded on mobile; alpha stays unchanged.
    try {
      var context=canvas.getContext('2d');
      if(!context)throw new Error('Canvas context unavailable');
      for(var top=0;top<canvas.height;top+=256) {
        var height=Math.min(256,canvas.height-top);
        var image=context.getImageData(0,top,canvas.width,height),pixels=image.data;
        for(var offset=0;offset<pixels.length;offset+=4) {
          var gray=grayValue(pixels[offset],pixels[offset+1],pixels[offset+2]);
          pixels[offset]=gray;pixels[offset+1]=gray;pixels[offset+2]=gray;
        }
        context.putImageData(image,0,top);
      }
    } catch(error) { throw new Error('تعذّر تطبيق الأسود والأبيض على صورة الصفحة. أعد المحاولة أو استخدم طباعة المتصفح؛ لم يُنزّل ملف ملون بدلًا منه.'); }
  }
  async function download() {
    if (busy || window.WisaaPrintBlocked) return;
    var papers = root ? Array.from(root.querySelectorAll('.cp-paper')) : [];
    if (!papers.length) { say('جهّز ورقة الأسئلة أولًا من معالج الإنشاء.'); return; }
    busy = true; if (button) button.disabled = true;
    var workspace;
    try {
      say('نجهّز صفحات PDF على جهازك…');
      if(window.WisaaExamFonts)for(var selectedFont of new Set(papers.map(function(p){return p.getAttribute('data-exam-font')||'majalla';})))await window.WisaaExamFonts.requireRendered(selectedFont);
      await Promise.all([loadScript('/assets/wisaa-visuals/vendor-html2canvas-wisaa.min.js',function(){return typeof window.html2canvas==='function' && window.html2canvas.wisaaArabicRunFix==='same-line-v1';}),loadScript('/vendor/pdf-lib.min.js',function(){return !!window.PDFLib;})]);
      if (document.fonts?.ready) await document.fonts.ready;
      await waitImages(root);
      workspace=document.createElement('div'); workspace.className='cp-pdf-workspace'; workspace.setAttribute('aria-hidden','true'); document.body.appendChild(workspace);
      var pages=[];
      for (var paper of papers) pages=pages.concat(await paginate(paper,workspace));
      numberCollectionPages(pages,root);
      checkPageBounds(pages);
      if (pages.length > MAX_PAGES) throw new Error('تجاوزت النماذج 64 صفحة. صدّر كل نموذج في ملف مستقل.');
      rememberPageCounts(pages,root,true);
      var pdf=await window.PDFLib.PDFDocument.create();
      pdf.setTitle(document.title.replace(/ — طباعة — وِساع$/, '')); pdf.setAuthor('وِساع'); pdf.setCreator('Wisaa local-device print export');
      pdf.setSubject('نسخة للطباعة عالية الدقة. ملف Word المرافق متاح للتحرير.');
      pdf.setKeywords(papers.map(function(p){return p.getAttribute('data-model-id') || '';}).filter(Boolean));
      var landscape=workspace.classList.contains('cp-pdf-landscape');
      var widthPt=landscape?841.89:595.276,heightPt=landscape?595.276:841.89;
      var pdfPages=pages.map(function(){return pdf.addPage([widthPt,heightPt]);}),anchors=new Map();
      pages.forEach(function(page,index){
        var bounds=page.element.getBoundingClientRect();
        [page.element].concat(Array.from(page.element.querySelectorAll('[data-pdf-anchor]'))).forEach(function(node){
          var id=node.getAttribute('data-pdf-anchor');if(!id||anchors.has(id))return;
          anchors.set(id,{page:pdfPages[index],y:heightPt-(node.getBoundingClientRect().top-bounds.top)*heightPt/bounds.height});
        });
      });
      var rasterSvgCount=0;
      for (var p=0;p<pages.length;p++) {
        say('إعداد صفحة '+(p+1)+' من '+pages.length+'…');
        var target=pages[p].element;
        rasterSvgCount+=await prepareRasterSvgImages(target);
        checkPageBounds([pages[p]]);
        if(window.WisaaPrintBlocked)return;
        var monochrome=target.classList.contains('cp-paper--bw') || target.classList.contains('cp-ink-saver');
        var canvas=await window.html2canvas(target,{scale:RASTER_SCALE,backgroundColor:'#ffffff',allowTaint:false,useCORS:false,logging:false,imageTimeout:15000,windowWidth:1280,scrollX:0,scrollY:0});
        if(monochrome)grayscaleCanvas(canvas);
        var blob=await new Promise(function(resolve){canvas.toBlob(resolve,'image/png');});
        if (!blob) throw new Error('تعذّر تجهيز صورة الصفحة. أعد المحاولة.');
        var picture=await pdf.embedPng(await blob.arrayBuffer());
        var pdfPage=pdfPages[p]; pdfPage.drawImage(picture,{x:0,y:0,width:widthPt,height:heightPt});
        // Canvas engines omit CSS outlines. Keep the selected page frame as vector strokes.
        if(target.classList.contains('cp-paper--border')) {
          var frameColor=target.classList.contains('cp-paper--saudi')?'#111827':getComputedStyle(target).getPropertyValue('--cp-accent').trim();
          var frameMatch=/^#([0-9a-f]{6})$/i.exec(frameColor),frameHex=frameMatch?frameMatch[1]:'111827';
          var frameRed=parseInt(frameHex.slice(0,2),16),frameGreen=parseInt(frameHex.slice(2,4),16),frameBlue=parseInt(frameHex.slice(4,6),16);
          if(monochrome)frameRed=frameGreen=frameBlue=grayValue(frameRed,frameGreen,frameBlue);
          var frameRgb=window.PDFLib.rgb(frameRed/255,frameGreen/255,frameBlue/255);
          [14.174,15.724].forEach(function(inset){pdfPage.drawRectangle({x:inset,y:inset,width:widthPt-inset*2,height:heightPt-inset*2,borderColor:frameRgb,borderWidth:.6});});
        }
        addLinks(pdf,pdfPage,target,anchors); canvas.width=1;canvas.height=1;
      }
      var bytes=await pdf.save();
      if (window.WisaaPrintBlocked) return;
      if (bytes.length > 32*1024*1024) throw new Error('حجم PDF كبير. خفّض حجم الصور أو صدّر النماذج في ملفات منفصلة.');
      var url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
      var filename=document.title.replace(/ — طباعة — وِساع$/, '').replace(/[\\/:*?"<>|]/g,'-').trim().slice(0,100)||'wisaa-exam';
      var link=document.createElement('a');link.href=url;link.download=filename+'.pdf';document.body.appendChild(link);link.click();link.remove();setTimeout(function(){URL.revokeObjectURL(url);},60000);
      say('تم تنزيل PDF صوري للطباعة — '+pageCountText(pages.length)+' بحجم A4. للنص القابل للتحديد استخدم طباعة المتصفح، وللتحرير استخدم Word.');
      root.setAttribute('data-pdf-pages',String(pages.length));
      root.setAttribute('data-pdf-bytes',String(bytes.length));
      root.setAttribute('data-pdf-raster-svg-count',String(rasterSvgCount));
    } catch(error) { say(error?.message || 'تعذّر تنزيل PDF. أعد المحاولة أو استخدم طباعة المتصفح.'); }
    finally { if(workspace)workspace.remove();busy=false;if(button)button.disabled=!!window.WisaaPrintBlocked; }
  }
  function releaseText() {
    if(textWorkspace)textWorkspace.remove();
    textWorkspace=null;
    document.body.classList.remove('cp-native-pdf-active');
  }
  async function prepareText() {
    if(window.WisaaPrintBlocked || !root || !root.querySelector('.cp-paper'))throw new Error('جهّز ورقة الأسئلة أولًا من معالج الإنشاء.');
    releaseText();
    var workspace=document.createElement('div');workspace.className='cp-pdf-workspace cp-pdf-text-print';workspace.setAttribute('aria-hidden','true');document.body.appendChild(workspace);
    try {
      if(window.WisaaExamFonts)for(var selectedFont of new Set(Array.from(root.querySelectorAll('.cp-paper')).map(function(p){return p.getAttribute('data-exam-font')||'majalla';})))await window.WisaaExamFonts.requireRendered(selectedFont);
      if(document.fonts?.ready)await document.fonts.ready;
      await waitImages(root);
      var pages=[];
      for(var paper of Array.from(root.querySelectorAll('.cp-paper')))pages=pages.concat(await paginate(paper,workspace));
      numberCollectionPages(pages,root);
      if(window.WisaaPrintBlocked || !pages.length)throw new Error('انتهت جلسة الطباعة. أعد فتح الورقة من المحرر.');
      checkPageBounds(pages);
      if(pages.length>MAX_PAGES)throw new Error('تجاوزت النماذج 64 صفحة. اطبع النماذج على دفعات أصغر.');
      rememberPageCounts(pages,root,true);
      // Keep actual text nodes, native Arabic shaping, links, and SVG vectors.
      // The same measured pages drive the visual PDF and the native print path.
      workspace.removeAttribute('aria-hidden');textWorkspace=workspace;
      document.body.classList.add('cp-native-pdf-active');
      root.setAttribute('data-native-pdf-pages',String(pages.length));
      return {pages:pages.length};
    } catch(error) {workspace.remove();throw error;}
  }
  async function printText() {
    if(busy || window.WisaaPrintBlocked)return;
    busy=true;
    var textButton=document.getElementById('cp-native-text');if(textButton)textButton.disabled=true;
    try {
      say('نجهّز صفحات PDF النصي ونراجع حدود A4…');
      var result=await prepareText();
      say('جاهز: '+pageCountText(result.pages)+'. اختر «حفظ بصيغة PDF» في نافذة الطباعة، حجم A4، مقياس 100٪، وأوقف ترويسات المتصفح. لم يُحفظ الملف حتى تؤكد الحفظ هناك.');
      if (window.WisaaPrintBlocked) {releaseText();return;}
      window.print();
    } catch(error) {releaseText();say(error?.message || 'تعذّر تحضير PDF النصي. راجع الورقة وأعد المحاولة.');}
    finally {busy=false;if(textButton)textButton.disabled=!!window.WisaaPrintBlocked;}
  }
  async function readyText() {
    if(busy || window.WisaaPrintBlocked)return;
    busy=true;
    var textButton=document.getElementById('cp-native-text');if(textButton)textButton.disabled=true;
    try {
      say('نجهّز صفحات PDF النصي ونراجع حدود A4…');
      var result=await prepareText();
      releaseText();
      say('جاهز للطباعة والحفظ: '+pageCountText(result.pages)+' بمقياس A4. اضغط «حفظ PDF نصي / طباعة» لفتح نافذة الطباعة (واختر حفظ بصيغة PDF)، أو «تنزيل PDF صوري» لتنزيل ملف PDF مباشر.');
      if(textButton && !window.WisaaPrintBlocked && typeof textButton.focus==='function')textButton.focus();
    } catch(error) {releaseText();say(error?.message || 'تعذّر تحضير PDF النصي. راجع الورقة وأعد المحاولة.');}
    finally {busy=false;if(textButton)textButton.disabled=!!window.WisaaPrintBlocked;}
  }
  if(button)button.addEventListener('click',download);
  var textButton=document.getElementById('cp-native-text');if(textButton)textButton.addEventListener('click',printText);
  if(typeof window.addEventListener==='function')window.addEventListener('afterprint',releaseText);
  window.WisaaDirectPdf={download:download,printText:printText,prepareText:prepareText,readyText:readyText,releaseText:releaseText};
  window.WisaaPrintPages={paginatePreview:paginatePreview};
  var requestedMode=new URLSearchParams(location.search).get('download');
  if(!window.WisaaPrintBlocked && (requestedMode==='pdf' || requestedMode==='text')) {
    var autoAction=requestedMode==='text'?readyText:download;
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',autoAction,{once:true});else autoAction();
  }
})();
