// Local/optional service-binding renderer. The caller owns school/session auth.
// No account cookies, database bindings or application secrets belong here.
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {addSchoolApprovalFields} from '../cloudflare/published81/pdf-portfolio-approval.mjs';

const INPUT_LIMIT=16*1024*1024,PDF_LIMIT=24*1024*1024,JOB_MS=120000,RESOURCE_MS=20000;
const HEADERS={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const fault=(code,status=422)=>Object.assign(Error(code),{code,status});
const errorResponse=error=>Response.json({error:error.code||'native_render_failed'}, {status:error.status||502,headers:HEADERS});

// Measurements are relative to the actual final sheet after print fonts have loaded.
function schoolApprovalBoxes(){
  const book=document.querySelector('body > .np-book.np-office');
  if(!book||book.dataset.edition==='learner')return [];
  const page=book.lastElementChild;
  if(!page?.matches('.np-page[data-section="approval"]'))throw Error('portfolio_approval_page_missing');
  const paper=page.getBoundingClientRect();
  const fields=[];
  for(const space of page.querySelectorAll('.np-approval-fields dd[data-approval-field]')){
    const name=space.dataset.approvalField;
    if(name==='signature')continue;
    const box=space.getBoundingClientRect();
    fields.push({name,label:space.previousElementSibling.textContent.trim(),
      x:(box.left-paper.left)/paper.width,y:(paper.bottom-box.bottom)/paper.height,
      width:box.width/paper.width,height:box.height/paper.height});
  }
  if(fields.length!==8||new Set(fields.map(field=>field.name)).size!==8)throw Error('portfolio_approval_fields_missing');
  return fields;
}

/** Resolve dependencies before starting the HTTP server; one isolated job at a time.
 * @returns {Promise<(request: Request) => Promise<Response>>}
 */
export async function createNativePortfolioRenderer({playwrightModule=process.env.NAFES_PLAYWRIGHT_MODULE,executablePath=process.env.CHROME_BIN,onPhase}={}) {
  const phase=value=>{try{onPhase?.(value);}catch{}};
  let chromium;
  try {
    const specifier=playwrightModule&&(path.isAbsolute(playwrightModule)||/^[A-Za-z]:[\\/]/.test(playwrightModule))?pathToFileURL(playwrightModule).href:playwrightModule||'playwright-core';
    const module=await import(specifier);chromium=module.chromium||module.default?.chromium;
    if(typeof chromium?.launch!=='function')throw Error();
  } catch {throw Object.assign(Error('تعذّر تحميل Playwright. حدد NAFES_PLAYWRIGHT_MODULE قبل تشغيل خدمة PDF.'),{code:'native_renderer_dependency'});}
  executablePath=executablePath||chromium.executablePath();
  try {if(!(await fs.stat(executablePath)).isFile())throw Error();}
  catch {throw Object.assign(Error('تعذّر العثور على Chromium. حدد CHROME_BIN قبل تشغيل خدمة PDF.'),{code:'native_renderer_browser'});}
  const vendor=await fs.readFile(new URL('../static-snapshot/assets/vendor/pdf-lib.min.js',import.meta.url),'utf8');
  const lib={};new Function('exports','module',vendor)(lib,{exports:lib});
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const approvalFont=await fs.readFile(new URL('../cloudflare/published81/fonts/portfolio-form-ar.pdf',import.meta.url));
  let busy=false;
  return async function nativePortfolioResponse(request) {
    if(request.method!=='POST')return new Response(null,{status:405,headers:{...HEADERS,Allow:'POST'}});
    if(busy)return Response.json({error:'native_renderer_busy'},{status:429,headers:{...HEADERS,'Retry-After':'2'}});
    if(request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')return errorResponse(fault('json_required',415));
    if(Number(request.headers.get('Content-Length')||0)>INPUT_LIMIT)return errorResponse(fault('request_too_large',413));
    busy=true;
    let browser,context,reader,launching,closePromise,stopped,timer,pdfTask;
    const until=Date.now()+JOB_MS;
    let rejectStopped;const interrupted=new Promise((_,reject)=>{rejectStopped=reject;});interrupted.catch(()=>{});
    const close=()=>closePromise||(closePromise=browser?browser.close().catch(()=>{}):Promise.resolve());
    const stop=error=>{if(stopped)return;stopped=error;rejectStopped(error);void reader?.cancel().catch(()=>{});if(browser)void close();};
    const abort=()=>stop(fault('native_render_cancelled',499));
    const check=()=>{if(stopped)throw stopped;if(request.signal.aborted){abort();throw stopped;}};
    const wait=operation=>Promise.race([operation,interrupted]);
    request.signal.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>stop(fault('native_render_timeout',504)),JOB_MS);
    try {
      phase('read-input');check();reader=request.body?.getReader();if(!reader)throw fault('invalid_json',400);
      const decoder=new TextDecoder('utf-8',{fatal:true});let size=0,text='';
      for(;;){const part=await wait(reader.read());if(part.done)break;size+=part.value.byteLength;if(size>INPUT_LIMIT)throw fault('request_too_large',413);text+=decoder.decode(part.value,{stream:true});}
      text+=decoder.decode();let input;try{input=JSON.parse(text);}catch{throw fault('invalid_json',400);}
      if(!input||Array.isArray(input)||typeof input!=='object'||Object.keys(input).length!==2||typeof input.html!=='string'||!input.html.trim()||!Number.isSafeInteger(input.pages)||input.pages<1||input.pages>600||!Object.hasOwn(input,'html')||!Object.hasOwn(input,'pages'))throw fault('invalid_portfolio_input',400);
      phase('launch-browser');check();
      launching=chromium.launch({headless:true,executablePath,chromiumSandbox:true,timeout:Math.max(1,until-Date.now()),handleSIGINT:false,handleSIGTERM:false,handleSIGHUP:false,args:['--disable-extensions','--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run']}).then(async value=>{browser=value;if(stopped){await value.close().catch(()=>{});throw stopped;}return value;});
      await wait(launching);check();context=await wait(browser.newContext({javaScriptEnabled:false,serviceWorkers:'block',acceptDownloads:false}));
      await context.route('**/*',route=>{let allowed=false;try{const url=new URL(route.request().url());allowed=['data:','blob:'].includes(url.protocol)&&!url.username&&!url.password;}catch{}return allowed?route.continue():route.abort('blockedbyclient');});
      const page=await wait(context.newPage());
      // Parse in an inert document with network already denied, then remove
      // refresh/base/script directives before inserting the printable document.
      phase('sanitize-document');const markup=await wait(page.evaluate(html=>{
        const doc=new DOMParser().parseFromString(html,'text/html');
        doc.querySelectorAll('script,base,meta,iframe,frame,frameset,object,embed,link').forEach(node=>node.remove());
        for(const node of doc.querySelectorAll('*'))for(const attr of Array.from(node.attributes))if(/^on/i.test(attr.name)||['srcdoc','formaction'].includes(attr.name.toLowerCase()))node.removeAttribute(attr.name);
        const csp=doc.createElement('meta');csp.httpEquiv='Content-Security-Policy';csp.content="default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
        const charset=doc.createElement('meta');charset.setAttribute('charset','utf-8');doc.head.prepend(charset,csp);
        return '<!doctype html>\n'+doc.documentElement.outerHTML;
      },input.html));
      phase('load-document');await wait(page.setContent(markup,{waitUntil:'domcontentloaded',timeout:Math.max(1,until-Date.now())}));
      await wait(page.emulateMedia({media:'print'}));
      phase('wait-resources');await wait(page.evaluate(async milliseconds=>{
        let timer;
        try {await Promise.race([Promise.all([document.fonts.ready,...Array.from(document.images,image=>image.decode())]),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('portfolio_resources_timeout')),milliseconds);})]);}
        finally{clearTimeout(timer);}
        if(Array.from(document.fonts).some(face=>face.status==='error')||Array.from(document.images).some(image=>!image.complete||!image.naturalWidth))throw Error('portfolio_resources_failed');
      },Math.min(RESOURCE_MS,Math.max(1,until-Date.now()))));
      const approvalBoxes=await wait(page.evaluate(schoolApprovalBoxes));
      phase('print-pdf');check();let bytes=await wait(page.pdf({format:'A4',preferCSSPageSize:true,printBackground:true,tagged:true,outline:true,displayHeaderFooter:false,margin:{top:0,right:0,bottom:0,left:0},timeout:Math.max(1,until-Date.now())}));
      if(bytes.byteLength>PDF_LIMIT)throw fault('pdf_too_large',413);
      phase('verify-pdf');pdfTask=getDocument({data:new Uint8Array(bytes),disableFontFace:true,isEvalSupported:false,useSystemFonts:false});
      const verified=await wait(pdfTask.promise);
      if(verified.numPages!==input.pages)throw fault('pdf_page_count_changed');
      for(let i=1;i<=verified.numPages;i++){
        const page=await wait(verified.getPage(i)),view=page.getViewport({scale:1});
        if(Math.abs(view.width-595.28)>1||Math.abs(view.height-841.89)>1)throw fault('pdf_not_a4');
      }
      if(approvalBoxes.length){
        const pdf=await wait(lib.PDFDocument.load(bytes,{updateMetadata:false}));
        const sheet=pdf.getPages().at(-1),width=sheet.getWidth(),height=sheet.getHeight();
        const fields=approvalBoxes.map(box=>({...box,x:box.x*width,y:box.y*height,width:box.width*width,height:box.height*height}));
        await wait(addSchoolApprovalFields(pdf,fields,lib,approvalFont));
        bytes=await wait(pdf.save({updateFieldAppearances:false}));
        if(bytes.byteLength>PDF_LIMIT)throw fault('pdf_too_large',413);
      }
      check();return new Response(bytes,{headers:{...HEADERS,'Content-Type':'application/pdf','Content-Length':String(bytes.byteLength),'X-Nafes-Pdf-Pages':String(input.pages)}});
    } catch(error) {
      phase('failed:'+(stopped?.code||error.code||error.message));return errorResponse(stopped||error);
    } finally {
      clearTimeout(timer);request.signal.removeEventListener('abort',abort);await reader?.cancel().catch(()=>{});
      // Keep the single-job lease through a late launch and its cleanup, so an
      // aborted launch cannot overlap a later request's isolated browser.
      await pdfTask?.destroy().catch(()=>{});if(launching)await launching.catch(()=>{});await context?.close().catch(()=>{});await close();busy=false;phase('closed');
    }
  };
}
