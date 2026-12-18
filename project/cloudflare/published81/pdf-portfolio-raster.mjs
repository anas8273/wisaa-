// The browser helpers have no module state/imports. Inject their function
// declarations, in this order, when embedding them into the pinned PDF asset.
export function portfolioBackgroundKey(element) {
  const view=element?.ownerDocument?.defaultView;
  if(!view||typeof view.getComputedStyle!=='function')throw Error('تعذّر قراءة تنسيق صفحة ملف المدرسة.');
  const book=element.closest('.np-book'),bounds=element.getBoundingClientRect();
  const properties=['backgroundImage','backgroundColor','backgroundSize','backgroundPosition','backgroundRepeat','backgroundOrigin','backgroundClip','backgroundAttachment','borderTopColor','borderRightColor','borderBottomColor','borderLeftColor','borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth','borderTopStyle','borderRightStyle','borderBottomStyle','borderLeftStyle','borderRadius','boxShadow','boxSizing','width','height','top','right','bottom','left','transform','transformOrigin','opacity','display','visibility','content','zIndex','filter','clipPath','mixBlendMode','isolation'];
  const style=pseudo=>{const computed=view.getComputedStyle(element,pseudo);return properties.map(name=>computed[name]||'');};
  return JSON.stringify(['portfolio-background-v1',book?.dataset?.template||'',book?.dataset?.assetRevision||'',element.dataset?.section||'',bounds.width,bounds.height,style(null),style('::before'),style('::after')]);
}

// Change the owned source DOM before html2canvas clones pseudo-elements.
// onclone is too late: its generated pseudo nodes are already ordinary children.
export async function withPortfolioPaintMode(element,mode,current,operation) {
  if(!['background','foreground'].includes(mode)||typeof current!=='function'||typeof operation!=='function')throw Error('تعذّر تحديد طبقة صفحة ملف المدرسة.');
  const check=()=>{let active=false;try{active=current()===true;}catch{}if(!active){const error=Error('تغيّر المستند؛ أعد فتح المعاينة.');error.code='portfolio_cancelled';throw error;}};
  check();
  const originals=[],doc=element.ownerDocument;
  let sheet,originalStyle,originalClass,result;
  const restore=(node,name,value)=>value===null?node.removeAttribute(name):node.setAttribute(name,value);
  try{
    if(mode==='background'){
      for(const child of Array.from(element.children)){
        originals.push([child,child.getAttribute('style')]);
        child.style.setProperty('visibility','hidden','important');
      }
    }else{
      originalStyle=element.getAttribute('style');originalClass=element.getAttribute('class');
      element.classList.add('nafs-portfolio-foreground-capture');
      element.style.setProperty('background','transparent','important');
      sheet=doc.createElement('style');
      sheet.textContent='.nafs-portfolio-foreground-capture::before,.nafs-portfolio-foreground-capture::after{content:none!important;background:none!important}';
      doc.head.append(sheet);
    }
    check();result=await operation(mode);check();return result;
  }catch(error){
    // A cancellation detected after the renderer resolves still owns its canvas.
    if(result)try{result.width=result.height=1;}catch{}
    throw error;
  }finally{
    if(mode==='background')for(const [child,value]of originals)restore(child,'style',value);
    else{
      sheet?.remove();
      // Snapshotting precedes every foreground mutation, including failures.
      restore(element,'style',originalStyle);restore(element,'class',originalClass);
    }
  }
}

// Caller guards this path to school article leaves with .np-flow and supplies
// the existing 2x renderer as renderAttempt(mode). Other documents keep their
// current raster path. PNG encoding of the returned foreground remains caller-owned.
export async function renderPortfolioPage(item,element,current,renderAttempt) {
  if(!item||!element||typeof current!=='function'||typeof renderAttempt!=='function')throw Error('تعذّر تجهيز طبقات صفحة ملف المدرسة.');
  delete element._nafesPortfolioBackground;
  const check=()=>{let active=false;try{active=current()===true;}catch{}if(!active){const error=Error('تغيّر المستند؛ أعد فتح المعاينة.');error.code='portfolio_cancelled';throw error;}};
  const dispose=canvas=>{if(canvas)try{canvas.width=canvas.height=1;}catch{}};
  const valid=canvas=>canvas&&Number.isInteger(canvas.width)&&canvas.width>0&&Number.isInteger(canvas.height)&&canvas.height>0&&typeof canvas.toDataURL==='function';
  check();
  const key=portfolioBackgroundKey(element);
  if(!(item._nafesPortfolioBackgrounds instanceof Map))item._nafesPortfolioBackgrounds=new Map();
  const cache=item._nafesPortfolioBackgrounds;
  let background=cache.get(key),foreground;
  if(background&&(!/^data:image\/jpeg;base64,/.test(background.image)||!Number.isInteger(background.width)||background.width<1||!Number.isInteger(background.height)||background.height<1)){
    cache.delete(key);background=null;
  }
  try{
    if(!background){
      let canvas;
      try{
        canvas=await withPortfolioPaintMode(element,'background',current,renderAttempt);check();
        if(!valid(canvas))throw Error('لم يكتمل رسم خلفية ملف المدرسة.');
        const image=canvas.toDataURL('image/jpeg',0.92);
        if(!/^data:image\/jpeg;base64,/.test(image))throw Error('تعذّر تجهيز خلفية ملف المدرسة.');
        background={image,width:canvas.width,height:canvas.height};check();
      }finally{dispose(canvas);}
    }
    foreground=await withPortfolioPaintMode(element,'foreground',current,renderAttempt);check();
    if(!valid(foreground)||foreground.width!==background.width||foreground.height!==background.height){
      cache.delete(key);throw Error('تغيّر قياس طبقات ملف المدرسة. أعد تجهيز الملف.');
    }
    if(portfolioBackgroundKey(element)!==key)throw Error('تغيّر تنسيق ملف المدرسة أثناء التجهيز. أعد المحاولة.');
    check();
    // Neither the page marker nor a newly rendered cache entry is published
    // until foreground rendering and the final source/current checks succeed.
    cache.set(key,background);element._nafesPortfolioBackground=background.image;
    return foreground;
  }catch(error){dispose(foreground);throw error;}
}

// Match the canvas document used by the supplied html2canvas implementation.
// Solid text is omitted in this auxiliary render so the finished page can
// supply only the ink actually visible after clipping and later paint.
export function portfolioWordCanvas(element,words){
  const canvas=document.createElement('canvas');
  canvas.width=1588;canvas.height=2246;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx){canvas.width=canvas.height=1;throw Error('تعذّر تجهيز مساحة الرسم.');}
  const draw=ctx.fillText.bind(ctx);
  canvas._nafesReleaseWordCapture=()=>{ctx.fillText=draw;delete canvas._nafesReleaseWordCapture;};
  ctx.fillText=function(text,x,y,maxWidth){
    const paint=()=>{if(maxWidth===undefined)draw(text,x,y);else draw(text,x,y,maxWidth);};if(!/^#[a-f0-9]{6}$/i.test(ctx.fillStyle)){paint();return;}
    if(typeof text!=='string'||!text.trim()||maxWidth!==undefined){paint();return;}
    const matrix=ctx.getTransform();
    if(matrix.a!==2||matrix.d!==2||matrix.b||matrix.c){paint();return;}
    const metrics=ctx.measureText(text),px=matrix.a*x+matrix.e,py=matrix.d*y+matrix.f;
    const left=Math.max(0,Math.floor(px-2*metrics.actualBoundingBoxLeft)-1),top=Math.max(0,Math.floor(py-2*metrics.actualBoundingBoxAscent)-1);
    const right=Math.min(canvas.width,Math.ceil(px+2*metrics.actualBoundingBoxRight)+1),bottom=Math.min(canvas.height,Math.ceil(py+2*metrics.actualBoundingBoxDescent)+1);
    const width=right-left,height=bottom-top;
    if(width>0&&height>0&&width<=1022&&height<=512)words.push({left,top,width,height,ink:ctx.fillStyle});else paint();
  };
  return canvas;
}

// Reuse native backgrounds, render the complete page and recover visible ink.
// The same 2x page coordinates apply to image layers and link rectangles.
export async function createPortfolioBaseForm(pdf,width,height,readStrip,cache,check,track){
  const lib=PDFLib,context=pdf.context,refs=context.obj({}),operators=[];
  const rowCount=128;
  for(let y=0;y<height;y+=rowCount){
    check();
    const rows=Math.min(rowCount,height-y),rgba=readStrip(y,rows);
    let visible=false;
    for(let k=3;k<rgba.length;k+=4)if(rgba[k]){visible=true;break;}
    if(!visible)continue;
    const hash=await crypto.subtle.digest('SHA-256',rgba);
    const key=width+'x'+rows+':'+Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
    let ref=cache.get(key);
    if(!ref){
      const rgb=new Uint8Array(width*rows*3),alpha=new Uint8Array(width*rows);
      for(let i=0;i<alpha.length;i++){
        const k=i*4,d=i*3;rgb[d]=rgba[k];rgb[d+1]=rgba[k+1];rgb[d+2]=rgba[k+2];alpha[i]=rgba[k+3];
      }
      const attrs={Type:'XObject',Subtype:'Image',Width:width,Height:rows,BitsPerComponent:8};
      const mask=context.register(context.flateStream(alpha,{...attrs,ColorSpace:'DeviceGray'}));track(mask);
      ref=context.register(context.flateStream(rgb,{...attrs,ColorSpace:'DeviceRGB',SMask:mask}));track(ref);
      cache.set(key,ref);
    }
    const name=lib.PDFName.of('Band'+y);refs.set(name,ref);
    operators.push(lib.pushGraphicsState(),lib.concatTransformationMatrix(width,0,0,rows,0,height-y-rows),lib.drawObject(name),lib.popGraphicsState());
  }
  check();
  const dict=context.obj({Type:'XObject',Subtype:'Form',FormType:1,BBox:[0,0,width,height],Matrix:[1/width,0,0,1/height,0,0],Resources:{XObject:refs}});
  const form=lib.PDFContentStream.of(dict,operators);
  return form;
}

export async function appendLargePortfolioPages(pdf,item,options){
  const lib=PDFLib,context=pdf.context,backgrounds=new Map(),covers=new Map(),baseStrips=new Map(),tints=new Map();
  let retained=0;
  const check=()=>{if(!validItem(item)||!alive(options))throw Error('تغيّر المستند؛ أعد فتح المعاينة.');};
  function bound(ref){retained+=context.lookup(ref).getContentsSize();if(retained>60000000)throw Error('حجم المستند كبير؛ اختر نطاقًا أصغر.');}
  const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  function place(page,ref,x,y,w,h){
    const name=page.node.newXObject('Ink',ref),sx=page.getWidth()/1588,sy=page.getHeight()/2246;
    page.pushOperators(lib.pushGraphicsState(),lib.concatTransformationMatrix(w*sx,0,0,h*sy,x*sx,page.getHeight()-(y+h)*sy),lib.drawObject(name),lib.popGraphicsState());
  }
  function stream(bytes,attrs){const ref=context.register(context.flateStream(bytes,attrs));bound(ref);return ref;}
  async function drawJpeg(page,source,cache){
    const id=await digest(new TextEncoder().encode(source));let image=cache.get(id);
    if(!image){image=await pdf.embedJpg(source);await image.embed();bound(image.ref);cache.set(id,image);}
    check();page.drawImage(image,{x:0,y:0,width:595.28,height:841.89});
  }
  function add(map,key,x,y,a){
    let row=map.get(key);if(!row){row={x0:x,x1:x,y0:y,y1:y,dots:[]};map.set(key,row);}
    row.x0=Math.min(row.x0,x);row.x1=Math.max(row.x1,x);row.y0=Math.min(row.y0,y);row.y1=Math.max(row.y1,y);
    row.dots.push((y*1588+x)*256+a);
  }
  function alphaOver(final,base,k,colour){
    const fa=final[k+3],ba=base[k+3];
    if(fa<ba-1)return -1;
    let sample;
    if(ba<244){sample=255*(fa-ba)/(255-ba);}
    else{
      let diff=0,pick=0;
      for(let c=0;c<3;c++){const value=Math.abs(colour[c]-base[k+c]*ba/255);if(value>diff){diff=value;pick=c;}}
      if(diff<3)return -1;
      sample=(final[k+pick]*fa-base[k+pick]*ba)/(colour[pick]-base[k+pick]*ba/255);
    }
    const a=Math.max(0,Math.min(255,Math.round(sample))),rest=(255-a)/255;
    if(Math.abs(a+ba*rest-fa)>1.5)return -1;
    for(let c=0;c<3;c++)if(Math.abs((colour[c]*a+base[k+c]*ba*rest-final[k+c]*fa)/255)>1.5)return -1;
    return a;
  }
  async function extract(complete,blank,words){
    const w=complete.width,h=complete.height,fullContext=complete.getContext('2d'),baseContext=blank.getContext('2d');
    const original=fullContext.getImageData(0,0,w,h).data,baseImage=baseContext.getImageData(0,0,w,h),base=baseImage.data;
    const handled=new Uint8Array(w*h),ink=new Map(),correction=new Map();let replaced=false;
    for(const [index,r] of words.entries()){
      if(index&&index%80===0){await delay();check();}
      const colour=[1,3,5].map(i=>parseInt(r.ink.slice(i,i+2),16));
      for(let y=r.top;y<r.top+r.height;y++)for(let x=r.left;x<r.left+r.width;x++){
        const j=y*w+x,k=j*4;if(handled[j])continue;
        if(original[k+3]===base[k+3]&&original[k]===base[k]&&original[k+1]===base[k+1]&&original[k+2]===base[k+2])continue;
        const a=alphaOver(original,base,k,colour);
        if(a>=0){handled[j]=1;if(a)add(ink,r.ink,x,y,a);}
      }
    }
    for(let y=0;y<h;y++){
      if(y%160===0){await delay();check();}
      for(let x=0;x<w;x++){
        const j=y*w+x,k=j*4;if(handled[j])continue;
        const fa=original[k+3],ba=base[k+3];if(fa===ba&&(fa===0||original[k]===base[k]&&original[k+1]===base[k+1]&&original[k+2]===base[k+2]))continue;
        // A missed or unusual opaque mark can be restored exactly above the
        // original base. A partial-alpha mismatch stays in the original raster.
        if(fa===255){
          const key=original[k]*65536+original[k+1]*256+original[k+2];add(correction,key,x,y,255);
        }else{for(let c=0;c<4;c++)base[k+c]=original[k+c];replaced=true;}
      }
    }
    if(replaced)baseContext.putImageData(baseImage,0,0);
    return {ink,correction};
  }
  async function drawTints(page,ink){
    for(const [key,r] of ink){
      const x0=Math.max(0,r.x0-2),y0=Math.max(0,r.y0-2),w=Math.min(1588,r.x1+3)-x0,h=Math.min(2246,r.y1+3)-y0;
      const alpha=new Uint8Array(w*h);
      for(const dot of r.dots){const pixel=Math.floor(dot/256);alpha[(Math.floor(pixel/1588)-y0)*w+pixel%1588-x0]=dot&255;}
      const id=key+'/'+w+'x'+h+':'+await digest(alpha);let ref=tints.get(id);
      if(!ref){
        const attrs={Type:'XObject',Subtype:'Image',Width:w,Height:h};
        const mask=stream(alpha,{...attrs,ColorSpace:'DeviceGray',BitsPerComponent:8});
        ref=stream(new Uint8Array(Math.ceil(w/8)*h),{...attrs,ColorSpace:['Indexed','DeviceRGB',0,lib.PDFHexString.of(key.slice(1))],BitsPerComponent:1,SMask:mask});tints.set(id,ref);
      }
      place(page,ref,x0,y0,w,h);
    }
  }
  function correct(page,rows){
    if(!rows.size)return;
    let x0=1588,y0=2246,x1=0,y1=0;
    for(const r of rows.values()){x0=Math.min(x0,r.x0);y0=Math.min(y0,r.y0);x1=Math.max(x1,r.x1);y1=Math.max(y1,r.y1);}
    const w=x1-x0+1,h=y1-y0+1,rgb=new Uint8Array(w*h*3),alpha=new Uint8Array(w*h);
    for(const [key,r] of rows)for(const dot of r.dots){const px=Math.floor(dot/256),j=(Math.floor(px/1588)-y0)*w+px%1588-x0;rgb[j*3]=key>>>16;rgb[j*3+1]=key>>>8&255;rgb[j*3+2]=key&255;alpha[j]=255;}
    const attrs={Type:'XObject',Subtype:'Image',Width:w,Height:h,BitsPerComponent:8};
    const mask=stream(alpha,{...attrs,ColorSpace:'DeviceGray'}),ref=stream(rgb,{...attrs,ColorSpace:'DeviceRGB',SMask:mask});
    place(page,ref,x0,y0,w,h);
  }
  for(let i=0;i<item.pages.length;i++){
    check();progress(options,'render',i,item.pages.length);
    const element=item.pages[i],complete=await renderPdfPage(item,element,options);let blank;
    try{
      const page=pdf.addPage([595.28,841.89]),bg=element._nafesPortfolioBackground;
      if(bg){
        await drawJpeg(page,bg,backgrounds);
        const words=[];blank=await renderPdfPage(item,element,options,words);check();
        const {ink,correction}=await extract(complete,blank,words);
        const base=blank.getContext('2d'),width=blank.width,height=blank.height;
        const form=await createPortfolioBaseForm(pdf,width,height,(y,rows)=>base.getImageData(0,y,width,rows).data,baseStrips,check,bound);
        const formRef=context.register(form);bound(formRef);place(page,formRef,0,0,width,height);
        await drawTints(page,ink);correct(page,correction);
      }else await drawJpeg(page,complete.toDataURL('image/jpeg',.92),covers);
      addLinks(pdf,page,element);
    }finally{complete.width=complete.height=1;if(blank)blank.width=blank.height=1;}
    progress(options,'render',i+1,item.pages.length);await delay();
  }
  check();
}
