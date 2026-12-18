import {createHash} from 'node:crypto';
import {parse} from 'acorn';
import {DOCUMENT_STYLE} from './pdf-document-style.mjs';
import {delivery, discardDelivery} from './pdf-delivery.mjs';
import {paginateSheetPages, applySheetMonochrome} from './pdf-sheet-pagination.mjs';
import {worksheetTextLines, addWorksheetTextLayer} from './pdf-worksheet-text.mjs';
import {paginatePortfolioPages} from './pdf-portfolio-pagination.mjs';
import {appendPortfolioNavigation} from './pdf-portfolio-navigation.mjs';
import {addPrintedApprovalFields,addSchoolApprovalFields} from './pdf-portfolio-approval.mjs';
import {encodePortfolioPng} from './pdf-portfolio-png.mjs';
import {portfolioBackgroundKey,withPortfolioPaintMode,renderPortfolioPage,portfolioWordCanvas,createPortfolioBaseForm,appendLargePortfolioPages} from './pdf-portfolio-raster.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
export const PUBLIC81_PDF_BASELINE = Object.freeze({
  moduleSha256: '20b48d3f3077796a14a8259eeb81b04c158ec588d7634682fb7b078f30e0d93b',
  assetSha256: 'a94e8abb961b74ed21c974f4c3d35ac1f8784f1f30600006a861dc398f9565d5',
});

const assetPath = '/easy-export.js';
const eventStatement = "window.dispatchEvent(new CustomEvent('nafs:pdf-prepared',{detail:{id:crypto.randomUUID()}}));";
const isolatedEvent = "if(result){try{const id=globalThis.crypto?.randomUUID?.();if(typeof id==='string'&&id)window.dispatchEvent(new CustomEvent('nafs:pdf-prepared',{detail:{id}}));}catch{/* Optional telemetry cannot invalidate a prepared PDF. */}}";
const propertyName = node => node?.key?.name ?? node?.key?.value;

// This function is inserted into the browser asset. A late font, generated
// logo, or legacy worksheet must not retain the export queue forever. Use the
// existing resource deadline and release its timer on every settled path.
function waitForPdfResource(operation, message, milliseconds = 20000, current) {
  let timer, watcher;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error(message)), milliseconds);
    if (typeof current === 'function') {
      const check = () => {
        let active = false;
        try { active = current() === true; } catch {}
        if (!active) reject(Error('تغيّر المستند؛ أعد فتح المعاينة.'));
      };
      watcher = setInterval(check, 200);
      check();
    }
  });
  return Promise.race([operation, deadline]).finally(() => {
    clearTimeout(timer);
    clearInterval(watcher);
  });
}

// html2canvas's imageTimeout does not cover its cloned iframe load or font
// wait. Bound the whole asynchronous render and own its temporary iframe so
// a stalled render, cancellation or late completion cannot retain the page.
async function renderPdfPage(item, element, options, words) {
  const current = () => validItem(item) && alive(options);
  const capture=async mode=>{
    const attempt=async deadline=>{
      const candidate=mode==='foreground'&&words?[]:undefined;
      const canvas=await renderPdfPageAttempt(element,current,deadline,mode,candidate);
      if(candidate)words.push(...candidate);
      return canvas;
    };
    try {return await attempt(20000);}
    catch(error){if(error?.code!=='pdf_render_timeout'||!current())throw error;}
    return attempt(35000);
  };
  if(element.classList?.contains('nafs-portfolio-pdf-page')&&element.matches('article.np-page')&&element.querySelector('.np-flow'))
    return renderPortfolioPage(item,element,current,capture);
  return capture();
}

function renderPdfPageAttempt(element, current, deadline, mode, words) {
  const owner = element.ownerDocument;
  const existing = new Set(owner.querySelectorAll('.html2canvas-container'));
  const frames = new Set();
  let finished = false, timer, watcher, ownedCanvas;
  const removeFrames = () => {for (const frame of frames) frame.remove();};
  const releaseCanvas = returned => {
    if(!ownedCanvas)return;
    ownedCanvas._nafesReleaseWordCapture?.();
    if(ownedCanvas!==returned)ownedCanvas.width=ownedCanvas.height=1;
    ownedCanvas=null;
  };
  const message = 'تغيّر المستند؛ أعد فتح المعاينة.';
  return new Promise((resolve,reject) => {
    const fail = error => {
      if (finished) return;
      finished = true;
      clearTimeout(timer); clearInterval(watcher);
      removeFrames();
      releaseCanvas();
      reject(error);
    };
    timer = setTimeout(() => {
      const error = Error('تعذّر رسم صفحة المستند خلال المهلة. أعد المحاولة بعد قليل.');
      error.code = 'pdf_render_timeout';
      fail(error);
    }, deadline);
    watcher = setInterval(() => {if (!current()) fail(Error(message));},200);
    if (!current()) {fail(Error(message)); return;}
    let operation;
    try {
      if(words)ownedCanvas=portfolioWordCanvas(element,words);
      operation = html2canvas(element,{...(ownedCanvas?{canvas:ownedCanvas}:{}),scale:2,backgroundColor:mode==='foreground'?null:'#ffffff',logging:false,useCORS:false,allowTaint:false,windowWidth:794,windowHeight:1123,width:794,height:1123,scrollX:0,scrollY:0,imageTimeout:20000,
        // Each numbered school leaf is independent. Copying all 245 sibling
        // leaves for every canvas causes quadratic work and excessive memory.
        ignoreElements:node=>element.classList?.contains('nafs-portfolio-pdf-page')&&node!==element&&node.classList?.contains('nafs-portfolio-pdf-page')});
    } catch (error) {
      for (const frame of owner.querySelectorAll('.html2canvas-container')) if (!existing.has(frame)) frames.add(frame);
      fail(error); return;
    }
    // The shipped renderer appends its clone synchronously before returning
    // its promise. Retain only this render's frames: a late old result must
    // never remove a newer retry's clone in the same document.
    for (const frame of owner.querySelectorAll('.html2canvas-container')) if (!existing.has(frame)) frames.add(frame);
    Promise.resolve(operation).then(canvas => {
      if (finished || !current()) {
        canvas.width = canvas.height = 1;
        if (!finished) fail(Error(message));
        removeFrames();
        return;
      }
      finished = true;
      clearTimeout(timer); clearInterval(watcher);
      removeFrames();
      releaseCanvas(canvas);
      resolve(canvas);
    },error => {if (finished) removeFrames(); else fail(error);});
  });
}

function walk(node, visit) {
  if (!node || typeof node !== 'object') return;
  if (typeof node.type === 'string') visit(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(child => walk(child, visit));
    else if (value && typeof value === 'object') walk(value, visit);
  }
}

// Recovery bytes remain immutable. Replace one verified browser expression in
// a generated module; neither the rendering pipeline nor crypto is substituted.
export function patchPublic81Pdf(source) {
  if (sha(source) !== PUBLIC81_PDF_BASELINE.moduleSha256) throw Error('public81_pdf_module_hash_changed');
  const module = parse(source, {ecmaVersion: 'latest', sourceType: 'module'});
  const exported = module.body.filter(node => node.type === 'ExportNamedDeclaration' && node.declaration?.type === 'VariableDeclaration')
    .flatMap(node => node.declaration.declarations).filter(node => node.id?.name === 'files' && node.init?.type === 'ObjectExpression');
  if (exported.length !== 1) throw Error('public81_pdf_assets_not_unique');
  const assets = exported[0].init.properties.filter(node => node.type === 'Property' && propertyName(node) === assetPath);
  if (assets.length !== 1 || assets[0].value.type !== 'ObjectExpression') throw Error('public81_pdf_asset_not_unique');
  const bodies = assets[0].value.properties.filter(node => propertyName(node) === 'body' && node.value?.type === 'Literal' && typeof node.value.value === 'string');
  if (bodies.length !== 1) throw Error('public81_pdf_body_not_unique');
  const literal = bodies[0].value, original = literal.value;
  if (sha(original) !== PUBLIC81_PDF_BASELINE.assetSha256) throw Error('public81_pdf_asset_hash_changed');
  const browser = parse(original, {ecmaVersion: 'latest'}), functions = [];
  const sourceLinkHosts=[];
  walk(browser,node=>{if(node.type==='VariableDeclarator'&&node.id?.name==='safeUrl')walk(node.init,part=>{
    if(part.type==='ArrayExpression'&&part.elements.every(item=>item?.type==='Literal'&&typeof item.value==='string')&&part.elements.some(item=>item.value==='www.youtube.com')&&part.elements.some(item=>item.value==='wa.me'))sourceLinkHosts.push(part);
  });});
  if(sourceLinkHosts.length!==1)throw Error('public81_pdf_safe_link_hosts_changed');
  walk(browser, node => {if (node.type === 'FunctionDeclaration' && node.id?.name === 'pdf') functions.push(node);});
  if (functions.length !== 1 || !functions[0].async) throw Error('public81_pdf_function_not_unique');
  const deliveryNodes = [], discardNodes = [];
  walk(browser, node => {
    if (node.type === 'FunctionDeclaration' && node.id?.name === 'delivery') deliveryNodes.push(node);
    if (node.type === 'FunctionDeclaration' && node.id?.name === 'discardDelivery') discardNodes.push(node);
  });
  if (deliveryNodes.length !== 1 || discardNodes.length !== 1) throw Error('public81_pdf_delivery_not_unique');
  const attempts = functions[0].body.body.filter(node => node.type === 'TryStatement');
  if (attempts.length !== 1) throw Error('public81_pdf_try_changed');
  const statements = attempts[0].block.body;
  const targets = statements.filter(node => node.type === 'ExpressionStatement' && original.slice(node.start, node.end) === eventStatement);
  if (targets.length !== 1 || original.split(eventStatement).length !== 2) throw Error('public81_pdf_event_not_unique');
  const target = targets[0], index = statements.indexOf(target);
  if (original.slice(statements[index - 2]?.start, statements[index - 2]?.end) !== 'const result=delivery(bytes,options,item,status);'
      || original.slice(statements[index - 1]?.start, statements[index - 1]?.end) !== 'status=null;'
      || original.slice(statements[index + 1]?.start, statements[index + 1]?.end) !== 'return result;') throw Error('public81_pdf_delivery_boundary_changed');
  const styles=[];
  walk(browser,node=>{if(node.type==='VariableDeclarator'&&node.id?.name==='CSS'&&node.init?.type==='Literal'&&typeof node.init.value==='string')styles.push(node.init);});
  if(styles.length!==1||!styles[0].value.includes('.nafs-pdf-content')||!styles[0].value.includes('@page{size:A4 portrait;margin:0}'))throw Error('public81_pdf_shared_style_changed');
  const preparations = [];
  walk(browser, node => {if (node.type === 'FunctionDeclaration' && node.id?.name === 'prepare') preparations.push(node);});
  if (preparations.length !== 1 || !preparations[0].async) throw Error('public81_pdf_prepare_not_unique');
  const frames = [], printers = [], paginators = [], rasterizers = [],pageImageFunctions=[];
  walk(browser, node => {
    if (node.type === 'FunctionDeclaration' && node.id?.name === 'renderFrame') frames.push(node);
    if (node.type === 'FunctionDeclaration' && node.id?.name === 'printDocument') printers.push(node);
    if (node.type === 'FunctionDeclaration' && node.id?.name === 'paginate') paginators.push(node);
    if (node.type === 'FunctionDeclaration' && node.id?.name === 'rasters') rasterizers.push(node);
    if (node.type === 'FunctionDeclaration' && node.id?.name === 'pageImages') pageImageFunctions.push(node);
  });
  if (frames.length !== 1 || printers.length !== 1 || paginators.length !== 1 || rasterizers.length !== 1) throw Error('public81_pdf_resource_boundary_changed');
  if(pageImageFunctions.length!==1)throw Error('public81_pdf_preview_boundary_changed');
  const imageMarker=`direction:rtl"><img src="'+r.image`;
  const oldPageImages=original.slice(pageImageFunctions[0].start,pageImageFunctions[0].end);
  if(oldPageImages.split(imageMarker).length!==2)throw Error('public81_pdf_preview_image_changed');
  const layeredPageImages=oldPageImages.replace(imageMarker,`direction:rtl">'+(r.background?'<img src="'+r.background+'" alt="" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%">':'')+'<img src="'+r.image`)
    .replace('style="display:block;width:100%;height:auto"','style="position:relative;display:block;width:100%;height:auto"');
  const sheetHook = 'const portfolioPages=await paginatePortfolioPages({doc,source,inlineSvg});if(portfolioPages)return portfolioPages;const sheetPages=await paginateSheetPages({doc,source,pages,newPage,getState:()=>state,inlineSvg,maxHeight:CONTENT_H});if(sheetPages)return sheetPages;';
  const legacyPagination = original.slice(paginators[0].start,paginators[0].end);
  const flowStart = 'newPage();for(const child of source.children)walk(child);';
  if(legacyPagination.split(flowStart).length!==2)throw Error('public81_pdf_pagination_boundary_changed');
  const sheetPagination = paginatePortfolioPages.toString()+'\n'+paginateSheetPages.toString()+'\n'+legacyPagination.replace('function paginate(', 'async function paginate(').replace(flowStart, sheetHook+'\n  '+flowStart);
  function replaceExact(scope, type, expected, value) {
    const matches = [];
    walk(scope, node => {
      if (node.type === type && original.slice(node.start, node.end) === expected) matches.push(node);
    });
    if (matches.length !== 1) throw Error('public81_pdf_prepare_boundary_changed: ' + expected);
    return {start: matches[0].start, end: matches[0].end, value};
  }
  const prepare = preparations[0];
  const pageLoops=[];
  walk(functions[0],node=>{if(node.type==='ForStatement'&&original.slice(node.start,node.end).includes('pdfDoc.embedPng(item.rasters[i].image)'))pageLoops.push(node);});
  if(pageLoops.length!==1)throw Error('public81_pdf_page_loop_changed');
  const progressOptions = `if (typeof options?.appendPages === 'function' && !options?.html?.trim()) {
    status.textContent = 'جارٍ تجهيز صفحات PDF…';
    const directPdf = await PDFLib.PDFDocument.create();
    directPdf.setTitle(String(options.title || 'مستند نافس'));
    directPdf.setAuthor('منصة الترقية الإلكترونية Upgrade');
    directPdf.setCreator('Nafes local PDF parity v3.1');
    await options.appendPages(directPdf, () => alive(options));
    if (!alive(options)) return null;
    const directCount = directPdf.getPageCount();
    if (directCount < 1) throw Error('لا يوجد محتوى جاهز للتنزيل.');
    const directBytes = await directPdf.save();
    if (!alive(options) || !await authorize(options)) return null;
    const directItem = { pages: Array.from({ length: directCount }, () => ({})) };
    const directResult = await delivery(directBytes, options, directItem, status);
    status = null;
    if (directResult?.error) throw Error(directResult.error);
    if (directResult) {
      try {
        const id = globalThis.crypto?.randomUUID?.();
        if (typeof id === 'string' && id) window.dispatchEvent(new CustomEvent('nafs:pdf-prepared', { detail: { id } }));
      } catch { /* Optional telemetry cannot invalidate a prepared PDF. */ }
    }
    return directResult;
  }
  const exportOptions = {
    ...options,
    onProgress(value) {
      if (status) {
        const labels = {frame: 'جارٍ تجهيز محتوى المستند…', pagination: 'جارٍ توزيع المحتوى على الصفحات…', resources: 'جارٍ تحميل صور الصفحات وخطوطها…', logo: 'جارٍ تجهيز ترويسة المستند…'};
        if (labels[value.stage]) status.textContent = labels[value.stage];
        else if (value.stage === 'render') status.textContent = 'جارٍ تجهيز الصفحات · ' + Math.min(value.completed + 1, value.total).toLocaleString('ar-SA') + ' من ' + value.total.toLocaleString('ar-SA');
      }
      try {options.onProgress?.(value);} catch { /* Optional UI callback cannot interrupt export. */ }
    }
  }; const item = await prepare(exportOptions);`;
  const preparationEdits = [
    {start:pageLoops[0].start,end:pageLoops[0].start,value:'if(largePortfolio){await appendLargePortfolioPages(pdfDoc,item,exportOptions);}else '},
    {start:sourceLinkHosts[0].start,end:sourceLinkHosts[0].end,value:JSON.stringify([...sourceLinkHosts[0].elements.map(item=>item.value),'drive.google.com','etec.gov.sa','www.etec.gov.sa'])},
    replaceExact(functions[0], 'VariableDeclaration', 'const bytes=await pdfDoc.save();',
      "if(item.pages[0]?.classList?.contains('nafs-portfolio-pdf-page')){const navigation=appendPortfolioNavigation(pdfDoc,item.pages);if(navigation.unresolved||navigation.invalidRects)throw Error('تعذّر ربط فهرس ملف نافس بصفحاته. أعد تجهيز الملف.');if(item.pages.at(-1)?.dataset?.section==='approval')await addPrintedApprovalFields(pdfDoc,item.pages);}const bytes=await pdfDoc.save();"),
    replaceExact(functions[0], 'VariableDeclaration', 'const pdfDoc=await PDFLib.PDFDocument.create();',
      'const pdfDoc=await PDFLib.PDFDocument.create();const portfolioEmbeddedBackgrounds=new Map();'),
    replaceExact(functions[0], 'VariableDeclaration', 'const image=await pdfDoc.embedPng(item.rasters[i].image);',
      "const raster=item.rasters[i].image;const image=await (raster.startsWith('data:image/jpeg;')?pdfDoc.embedJpg(raster):pdfDoc.embedPng(raster));if(item.pages[i]?.classList?.contains('nafs-portfolio-pdf-page')){await image.embed();if(!alive(options)||!validItem(item))return null;}"),
    replaceExact(functions[0], 'ExpressionStatement', 'page.drawImage(image,{x:0,y:0,width:595.28,height:841.89});',
      "if(item.rasters[i].background){const source=item.rasters[i].background;let background=portfolioEmbeddedBackgrounds.get(source);if(!background){background=await pdfDoc.embedJpg(source);await background.embed();if(!alive(options)||!validItem(item))return null;portfolioEmbeddedBackgrounds.set(source,background);}page.drawImage(background,{x:0,y:0,width:595.28,height:841.89});}page.drawImage(image,{x:0,y:0,width:595.28,height:841.89});"),
    replaceExact(rasterizers[0], 'VariableDeclaration', 'const result=[];', 'const result=[],countedPortfolioBackgrounds=new Set();'),
    replaceExact(rasterizers[0], 'ExpressionStatement', 'bytes+=image.length;',
      'const background=el._nafesPortfolioBackground;bytes+=image.length;if(background&&!countedPortfolioBackgrounds.has(background)){bytes+=background.length;countedPortfolioBackgrounds.add(background);}'),
    replaceExact(rasterizers[0], 'ExpressionStatement', 'result.push({image,links,text:el.innerText});',
      'result.push({image,...(background?{background}:{}),links,text:el.innerText});'),
    replaceExact(rasterizers[0], 'IfStatement', "if(bounds.width!==794||!el.classList.contains('nafs-legacy-page')&&(!cb||!footer||cb.bottom>footer.top-10||content.scrollWidth>731))throw Error('يحتاج أحد عناصر المستند إلى إعادة توزيع. لم يُنشأ ملف مقصوص.');",
      "if(bounds.width!==794||!el.classList.contains('nafs-legacy-page')&&!el.classList.contains('nafs-portfolio-pdf-page')&&(!cb||!footer||cb.bottom>footer.top-10||content.scrollWidth>731))throw Error('يحتاج أحد عناصر المستند إلى إعادة توزيع. لم يُنشأ ملف مقصوص.');"),
    replaceExact(prepare, 'VariableDeclaration', "const key=JSON.stringify([options.html,options.styles||[],options.title||'',options.legacyPages||[]]);",
      "const key=JSON.stringify([options.html,options.styles||[],options.title||'',options.legacyPages||[],(()=>{try{return localStorage.getItem('nafs-official-header-v1')==='1';}catch{return false;}})()]);"),
    replaceExact(functions[0], 'VariableDeclaration', 'const result=delivery(bytes,options,item,status);',
      'const result=await delivery(bytes,options,item,status);'),
    replaceExact(functions[0], 'ExpressionStatement', 'addLinks(pdfDoc,page,item.pages[i]);',
      'addWorksheetTextLayer(pdfDoc,page,item.pages[i]);addLinks(pdfDoc,page,item.pages[i]);'),
    replaceExact(functions[0], 'ExpressionStatement', 'status=null;',
      'status=null;if(result?.error)throw Error(result.error);'),
    replaceExact(browser, 'Property', 'preview:printDocument', 'preview'),
    replaceExact(browser, 'Property', 'clear', 'clear,dismissDownloads:()=>{for(const record of [...deliveries])discardDelivery(record);}'),
    {start:paginators[0].start,end:paginators[0].end,value:sheetPagination},
    {start:pageImageFunctions[0].start,end:pageImageFunctions[0].end,value:layeredPageImages},
    {start: prepare.start, end: prepare.start, value: [waitForPdfResource, renderPdfPage, renderPdfPageAttempt, applySheetMonochrome, worksheetTextLines, addWorksheetTextLayer, appendPortfolioNavigation, addSchoolApprovalFields, addPrintedApprovalFields, portfolioBackgroundKey, withPortfolioPaintMode, renderPortfolioPage, portfolioWordCanvas, createPortfolioBaseForm, appendLargePortfolioPages, encodePortfolioPng].map(fn => fn.toString()).join('\n') + '\n'},
    // A model/session change must also release waits before rasterization and
    // inside the print iframe, rather than holding the export lock for 20s.
    {start:frames[0].start,end:frames[0].body.start,value:'async function renderFrame(html,styles,current=()=>true)'},
    replaceExact(frames[0], 'VariableDeclaration', "const loaded=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('لم تكتمل تهيئة صفحات التقرير. أعد المحاولة.')),20000);frame.onload=()=>{clearTimeout(timer);resolve();};});",
      "const loaded=waitForPdfResource(new Promise(resolve=>{frame.onload=resolve;}),'لم تكتمل تهيئة صفحات التقرير. أعد المحاولة.',20000,current).finally(()=>{frame.onload=null;});"),
    replaceExact(printers[0], 'VariableDeclaration', "const loaded=new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('تعذّر تجهيز الطباعة.')),20000);frame.onload=()=>{clearTimeout(t);resolve();};});",
      "const loaded=waitForPdfResource(new Promise(resolve=>{frame.onload=resolve;}),'تعذّر تجهيز الطباعة.',20000,()=>alive(options)&&validItem(item)).finally(()=>{frame.onload=null;});"),
    replaceExact(rasterizers[0], 'VariableDeclaration', "const image=canvas.toDataURL('image/png');",
      "let image;try{await applySheetMonochrome(canvas,el,()=>validItem(item)&&alive(options));image=el._nafesPortfolioBackground?await encodePortfolioPng(canvas,()=>validItem(item)&&alive(options)):el.classList.contains('nafs-portfolio-pdf-page')?canvas.toDataURL('image/jpeg',0.92):canvas.toDataURL('image/png');}finally{canvas.width=canvas.height=1;}"),
    replaceExact(rasterizers[0], 'AwaitExpression', "await html2canvas(el,{scale:2,backgroundColor:'#ffffff',logging:false,useCORS:false,allowTaint:false,windowWidth:794,windowHeight:1123,width:794,height:1123,scrollX:0,scrollY:0,imageTimeout:20000})", 'await renderPdfPage(item,el,options)'),
    replaceExact(functions[0], 'VariableDeclaration', 'const item=await prepare(options);', progressOptions),
    replaceExact(functions[0], 'ExpressionStatement', 'await rasters(item,options);', "const largePortfolio=item.pages.length>=80&&item.pages.every(el=>el.classList?.contains('nafs-portfolio-pdf-page'));if(!largePortfolio)await rasters(item,exportOptions);"),
    replaceExact(prepare, 'VariableDeclaration', 'const frame=await renderFrame(options.html,options.styles);',
      "progress(options,'frame',0,0);await delay();const frame=await renderFrame(options.html,options.styles,()=>requestedGeneration===generation&&alive(options));"),
    replaceExact(prepare, 'VariableDeclaration', "const pages=paginate(doc,String(options.title||'مستند نافس'));",
      "progress(options,'pagination',0,0);await delay();const pages=await paginate(doc,String(options.title||'مستند نافس'));progress(options,'resources',0,pages.length);"),
    replaceExact(frames[0], 'AwaitExpression', "await Promise.race([doc.fonts.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('تعذّر تحميل الخط العربي للتقرير.')),20000))])",
      "await waitForPdfResource(doc.fonts.ready,'تعذّر تحميل الخط العربي للتقرير. أعد المحاولة.',20000,current)"),
    replaceExact(frames[0], 'AwaitExpression', 'await Promise.all(Array.from(doc.images,img=>img.complete?Promise.resolve():new Promise(resolve=>{img.onload=img.onerror=resolve;setTimeout(resolve,10000);})))',
      "await waitForPdfResource(Promise.all(Array.from(doc.images,img=>img.complete?img.naturalWidth?Promise.resolve():Promise.reject(Error('تعذّر تحميل صورة في المستند.')):img.decode())),'لم يكتمل تحميل صور المستند. أعد المحاولة.',10000,current)"),
    replaceExact(prepare, 'AwaitExpression', 'await doc.fonts.ready',
      "await waitForPdfResource(doc.fonts.ready,'تعذّر تحميل الخط العربي للتقرير. أعد المحاولة.',20000,()=>requestedGeneration===generation&&alive(options))"),
    replaceExact(prepare, 'AwaitExpression', "await Promise.all([...doc.images].map(img=>img.complete?img.naturalWidth?Promise.resolve():Promise.reject(Error('تعذّر تحميل صورة في المستند.')):img.decode()))",
      "await waitForPdfResource(Promise.all([...doc.images].map(img=>img.complete?img.naturalWidth?Promise.resolve():Promise.reject(Error('تعذّر تحميل صورة في المستند.')):img.decode())),'لم يكتمل تحميل صور المستند. أعد المحاولة.',20000,()=>requestedGeneration===generation&&alive(options))"),
    replaceExact(prepare, 'AwaitExpression', 'await Promise.all(imgs.map(i=>i.decode()))',
      "await waitForPdfResource(Promise.all(imgs.map(i=>i.decode())),'لم يكتمل تجهيز شعار المستند. أعد المحاولة.',20000,()=>requestedGeneration===generation&&alive(options))"),
    replaceExact(printers[0], 'AwaitExpression', 'await Promise.all([...frame.contentDocument.images].map(i=>i.decode()))',
      "await waitForPdfResource(Promise.all([...frame.contentDocument.images].map(i=>i.decode())),'لم يكتمل تحميل صفحات الطباعة. أعد المحاولة.',20000,()=>alive(options)&&validItem(item))"),
    replaceExact(prepare, 'VariableDeclaration', "const img=imgs[0],canvas=doc.createElement('canvas');",
      "progress(options,'logo',0,0);await delay();const img=imgs[0],canvas=doc.createElement('canvas');"),
    // Scan at twice the maximum final logo resolution. A 4500px source formerly
    // allocated an 81 MB pixel buffer just to locate its whitespace boundary.
    replaceExact(prepare, 'ExpressionStatement', 'canvas.width=img.naturalWidth;',
      'const sampleScale=Math.min(1,832/img.naturalWidth,832/img.naturalHeight);canvas.width=Math.max(1,Math.ceil(img.naturalWidth*sampleScale));'),
    replaceExact(prepare, 'ExpressionStatement', 'canvas.height=img.naturalHeight;',
      'canvas.height=Math.max(1,Math.ceil(img.naturalHeight*sampleScale));'),
    replaceExact(prepare, 'ExpressionStatement', 'ctx.drawImage(img,0,0);',
      'ctx.drawImage(img,0,0,canvas.width,canvas.height);'),
  ];
  // Keep the original source immutable and append the same typography rules
  // for test papers, reports, remedial plans, activities and weekly plans.
  const edits=[{start:deliveryNodes[0].start,end:deliveryNodes[0].end,value:delivery.toString()},{start:discardNodes[0].start,end:discardNodes[0].end,value:discardDelivery.toString()},{start:target.start,end:target.end,value:isolatedEvent},{start:styles[0].start,end:styles[0].end,value:JSON.stringify(styles[0].value+'\n'+DOCUMENT_STYLE)},...preparationEdits].sort((a,b)=>b.start-a.start);
  let patched=original;
  for(const edit of edits)patched=patched.slice(0,edit.start)+edit.value+patched.slice(edit.end);
  parse(patched, {ecmaVersion: 'latest'});
  const code = source.slice(0, literal.start) + JSON.stringify(patched) + source.slice(literal.end);
  parse(code, {ecmaVersion: 'latest', sourceType: 'module'});
  return {code, manifest: {
    id: 'public81-pdf-unified-document-v2', assetPath,
    inputSha256: sha(source), outputSha256: sha(code),
    originalAssetSha256: sha(original), patchedAssetSha256: sha(patched),
    target: 'FunctionDeclaration:pdf/post-delivery-notification', targetCount: 1,
    edits: ['isolate-optional-notification-after-successful-delivery','unify-generated-document-typography','show-layout-and-per-page-rendering-progress','bound-logo-pixel-scan-to-832px','bound-font-image-and-print-waits-with-timer-cleanup','user-activated-local-pdf-delivery','open-exact-page-preview-without-print-dialog','convert-whole-monochrome-sheet-raster-in-128-row-strips','bound-native-context-wait-and-release-native-download-handlers','reject-native-files-above-24MiB-before-attachment-submission','bound-page-render-with-clone-ownership-cancellation-and-late-canvas-disposal','cancel-stale-frame-font-image-and-print-waits-without-blocking-retry','await-native-download-readiness-before-reporting-success'],
    originalModulesModified: false, cryptoPolyfill: false,
    renderingAndDeliveryChanged: true,
    renderingChange: 'shared A4 document typography; measured worksheets; numbered school leaves with 2x lossless PNG text over cached JPEG template backgrounds; same layers for preview/print/PDF; internal PDF navigation; original generic PNG fallback; authenticated download controls',
    portfolioRaster:{scale:2,foregroundMime:'image/png',cachedForegroundEncoding:'native deflate; exact RGBA; legacy PNG fallback',backgroundMime:'image/jpeg',backgroundQuality:0.92,otherDocumentsMime:'image/png',cloneScope:'current school leaf',deduplicatedBackgrounds:true},
    logoScanMaxDimensionPixels:832,logoScanMaxBufferBytes:2768896,
    monochromeAppliesTo:'whole shared preview/print/PDF page raster, including header, footer and diagrams',monochromeStripRows:128,monochromeYieldBudgetMilliseconds:8,
    resourceDeadlineMilliseconds:20000,resourceCancellationPollMilliseconds:200,
    mainTextPixels:17,tableTextPixels:15.5,metadataTextPixels:14,
  }};
}
