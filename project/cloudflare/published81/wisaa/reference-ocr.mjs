// OCR stays in a dedicated local worker. Only application-owned engine/model
// files are downloaded; page images and extracted text never leave the device.
export const REFERENCE_OCR_ASSETS=Object.freeze({version:'7.0.0',root:'/assets/wisaa-visuals/vendor-ocr/7.0.0',module:'/assets/wisaa-visuals/vendor-ocr/7.0.0/tesseract.esm.min.js',worker:'/assets/wisaa-visuals/vendor-ocr/7.0.0/worker.min.js'});
export const REFERENCE_OCR_LIMITS=Object.freeze({pixels:4000000,characters:200000,initTimeoutMs:60000,pageTimeoutMs:90000,pages:60});
const makeTraceId=()=>'ocr_'+Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-4);
export class ReferenceOcrError extends Error{constructor(code,message,extra={}){super(message);this.name='ReferenceOcrError';this.code=code;this.traceId=extra.traceId||makeTraceId();this.stage=extra.stage||'ocr_reader';Object.assign(this,extra);}}
const cancelled=stage=>new ReferenceOcrError('reference_cancelled','أُلغيت قراءة الصور. لم تُعتمد نتيجة متأخرة.',{stage:stage||'ocr_reader'});
let runtimePromise;
async function loadRuntime(){
  if(!runtimePromise)runtimePromise=import(REFERENCE_OCR_ASSETS.module).then(mod=>mod.createWorker?mod:mod.default).catch(()=>{runtimePromise=null;throw new ReferenceOcrError('ocr_runtime_unavailable','تعذّر تحميل قارئ الصور المحلي. أعد المحاولة بعد اكتمال الاتصال.',{stage:'ocr_runtime'});});
  return runtimePromise;
}
export function normalizeOcrLanguage(language){const value=String(language||'ara+eng');if(!['ara','eng','ara+eng'].includes(value))throw new ReferenceOcrError('unsupported_ocr_language','اختر العربية أو الإنجليزية أو كلتيهما.',{stage:'ocr_config'});return value;}
function extractNormalizedWords(data,imgW,imgH){
  if(!imgW||!imgH)return [];
  const raw=[];
  if(Array.isArray(data?.words))raw.push(...data.words);
  else if(Array.isArray(data?.blocks)){
    for(const b of data.blocks)for(const p of b?.paragraphs||[])for(const l of p?.lines||[])for(const w of l?.words||[])raw.push(w);
  }
  const out=[];
  for(const w of raw){
    const text=String(w?.text||'').trim(),bb=w?.bbox;
    if(!text||!bb||!Number.isFinite(bb.x0)||!Number.isFinite(bb.y0)||!Number.isFinite(bb.x1)||!Number.isFinite(bb.y1))continue;
    const x=Math.max(0,Math.min(1,bb.x0/imgW)),y=Math.max(0,Math.min(1,bb.y0/imgH));
    const width=Math.max(0.002,Math.min(1-x,(bb.x1-bb.x0)/imgW)),height=Math.max(0.002,Math.min(1-y,(bb.y1-bb.y0)/imgH));
    out.push({text,confidence:Math.round((Number(w.confidence)||0)*100)/100,bbox:{x,y,width,height}});
    if(out.length>=4000)break;
  }
  return out;
}
export function ocrResult(data,meta={}){
  const text=String(data?.text||'').replace(/\r\n?/g,'\n').trim();
  if(text.length>REFERENCE_OCR_LIMITS.characters)throw new ReferenceOcrError('ocr_text_too_large','النص المقروء أكبر من ٢٠٠ ألف محرف؛ اختر صفحات أقل.',{stage:'ocr_recognize'});
  const confidence=Number.isFinite(Number(data?.confidence))?Math.max(0,Math.min(100,Number(data.confidence))):0;
  const words=extractNormalizedWords(data,Number(meta.imageWidth)||0,Number(meta.imageHeight)||0);
  return {...meta,text,confidence:Math.round(confidence*100)/100,lowConfidence:confidence<75,requiresReview:true,engine:'tesseract.js',engineVersion:'7.0.0',...(words.length?{words}:{})};
}
// Measure ink bands, bounding box, luminance contrast, blur, and optional skew.
function analyzeImage(image){
  const {width,height}=image;
  if(width<200||height<100||typeof image.getContext!=='function')return null;
  let pixels;
  try{pixels=image.getContext('2d')?.getImageData(0,0,width,height)?.data;}
  catch{return null;}
  if(!pixels)return null;
  const hist=new Uint32Array(256);
  let samples=0;
  for(let y=0;y<height;y+=2){
    const row=y*width*4;
    for(let x=0;x<width;x+=4){
      const i=row+x*4;
      if(pixels[i+3]<=128)continue;
      hist[(pixels[i]*77+pixels[i+1]*150+pixels[i+2]*29)>>8]++;
      samples++;
    }
  }
  if(samples<100)return null;
  let acc=0,inkLum=-1,bgLum=255;
  const p90=samples*0.90;
  for(let v=0;v<256;v++){
    acc+=hist[v];
    if(inkLum<0&&acc>=8)inkLum=v;
    if(acc>=p90){bgLum=v;break;}
  }
  if(inkLum<0)inkLum=0;
  const contrast=Math.max(0,bgLum-inkLum);
  const inkThresh=Math.min(200,Math.max(70,bgLum-Math.max(28,contrast*0.35)));
  const inkSumThresh=inkThresh*3;
  let minX=width,minY=height,maxX=-1,maxY=-1,darkPx=0,midPx=0;
  const bands=[];
  let first=-1,last=-1;
  for(let y=0;y<height;y++){
    let ink=0;
    for(let x=0,i=y*width*4;x<width;x+=2,i+=8){
      if(pixels[i+3]<=128)continue;
      const s=pixels[i]+pixels[i+1]+pixels[i+2];
      if(s<inkSumThresh){
        ink++;darkPx++;
        if(x<minX)minX=x;if(x>maxX)maxX=x;
        if(y<minY)minY=y;if(y>maxY)maxY=y;
      }else if(s<inkSumThresh+160&&s>inkSumThresh)midPx++;
    }
    if(ink<2)continue;
    if(first<0||y-last>6){
      if(first>=0&&last-first>=12)bands.push([first,last]);
      first=y;
    }
    last=y;
  }
  if(first>=0&&last-first>=12)bands.push([first,last]);
  const heights=bands.map(([a,b])=>b-a+1).sort((a,b)=>a-b);
  const typical=heights.length>=3?heights[Math.floor(heights.length/2)]:heights.length?heights[Math.floor(heights.length/2)]:0;
  const lowContrast=contrast<165||bgLum<215;
  const blurry=darkPx>60&&(midPx/darkPx)>0.42;
  return {width,height,inkLum,bgLum,contrast,inkThresh,lowContrast,blurry,bands,bandCount:bands.length,typical,minX,minY,maxX,maxY,pixels};
}

// Fast projection-profile skew estimator on a small subsampled binary grid.
function estimateSkew(info){
  if(!info||info.maxX<=info.minX||info.maxY<=info.minY)return 0;
  const {width,height,pixels,inkThresh}=info;
  const maxDim=180,step=Math.max(1,Math.ceil(Math.max(width,height)/maxDim));
  const gw=Math.floor(width/step),gh=Math.floor(height/step);
  if(gw<30||gh<20)return 0;
  const pts=[];
  const sumT=inkThresh*3;
  for(let gy=0;gy<gh;gy++){
    const row=gy*step*width*4;
    for(let gx=0;gx<gw;gx++){
      const i=row+gx*step*4;
      if(pixels[i+3]>128&&pixels[i]+pixels[i+1]+pixels[i+2]<sumT)pts.push(gx-gw/2,gy-gh/2);
    }
  }
  if(pts.length<80||pts.length>40000)return 0;
  const scoreAngle=deg=>{
    const rad=deg*Math.PI/180,s=Math.sin(rad),c=Math.cos(rad);
    const bins=new Int32Array(gh+40),off=Math.floor(gh/2)+20;
    for(let i=0;i<pts.length;i+=2){
      const ry=Math.round(pts[i]*s+pts[i+1]*c)+off;
      if(ry>=0&&ry<bins.length)bins[ry]++;
    }
    let e=0;for(let i=0;i<bins.length;i++)e+=bins[i]*bins[i];
    return e;
  };
  const zero=scoreAngle(0);
  let bestDeg=0,bestScore=zero;
  for(const deg of [-6,-4.5,-3,-2,-1,1,2,3,4.5,6]){
    const sc=scoreAngle(deg);
    if(sc>bestScore){bestScore=sc;bestDeg=deg;}
  }
  return bestScore>zero*1.08?bestDeg:0;
}

// Compute Otsu global threshold on grayscale luminance [0..255] for crisp Arabic print binarization.
function otsuThreshold(gray) {
  const hist = new Uint32Array(256);
  const n = gray.length;
  for (let i = 0; i < n; i++) hist[gray[i] < 0 ? 0 : gray[i] > 255 ? 255 : (gray[i] | 0)]++;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0, wB = 0, maxVar = -1, best = 160;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = n - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > maxVar) { maxVar = v; best = t; }
  }
  return Math.max(90, Math.min(220, best));
}

// Detect vertical whitespace gutter between 2 RTL columns (returns normalized x in [0.35..0.65] or null).
export function detectTwoColumnGutter(image) {
  const info = analyzeImage(image);
  if (!info || info.width < 400 || info.height < 200) return null;
  const { width, height, pixels, inkThresh } = info;
  const sumT = inkThresh * 3;
  const xStart = Math.floor(width * 0.35), xEnd = Math.ceil(width * 0.65);
  const colInk = new Uint32Array(xEnd - xStart);
  for (let y = Math.floor(height * 0.1); y < Math.floor(height * 0.9); y += 2) {
    const row = y * width * 4;
    for (let x = xStart; x < xEnd; x++) {
      const i = row + x * 4;
      if (pixels[i + 3] > 128 && pixels[i] + pixels[i + 1] + pixels[i + 2] < sumT) colInk[x - xStart]++;
    }
  }
  const win = Math.max(6, Math.floor(width * 0.015));
  let bestSum = Infinity, avgInk = 0;
  for (let k = 0; k < colInk.length; k++) avgInk += colInk[k];
  avgInk /= Math.max(1, colInk.length);
  if (avgInk < 4) return null;
  const sums = new Uint32Array(Math.max(0, colInk.length - win + 1));
  for (let k = 0; k < sums.length; k++) {
    let s = 0;
    for (let j = 0; j < win; j++) s += colInk[k + j];
    sums[k] = s;
    if (s < bestSum) bestSum = s;
  }
  if (!sums.length || (bestSum / win) > avgInk * 0.22) return null;
  const bandThresh = Math.max(bestSum, Math.floor(avgInk * win * 0.1));
  let bestStart = -1, bestLen = 0, curStart = -1;
  for (let k = 0; k < sums.length; k++) {
    if (sums[k] <= bandThresh) {
      if (curStart < 0) curStart = k;
      const len = k - curStart + 1;
      if (len > bestLen) { bestLen = len; bestStart = curStart; }
    } else curStart = -1;
  }
  const centerK = bestStart >= 0 ? bestStart + Math.floor((bestLen - 1) / 2) : sums.indexOf(bestSum);
  const bestX = xStart + centerK + Math.floor(win / 2);
  return Math.round((bestX / width) * 1000) / 1000;
}

// Detect Latin-gibberish OCR misfires on dense Arabic exam PNGs (e.g. "lal Aras", "Slat", "Blo").
export function looksLikeArabicMisfire(text, language) {
  if (language === 'eng') return false;
  const s = String(text || '').trim();
  if (!s) return true;
  const ar = (s.match(/[ء-ي]/g) || []).length;
  const lat = (s.match(/[A-Za-z]/g) || []).length;
  return ar < 10 && lat >= 8;
}

// Apply grayscale contrast normalization, gamma, unsharp mask, and optional Otsu binarization in place.
export function enhancePixels(ctx,w,h,{inkLum=0,bgLum=255,stretch=false,gamma=1,contrast=1,sharpen=0,binarize=false}={}){
  if(typeof ctx.getImageData!=='function'||typeof ctx.putImageData!=='function')return;
  const img=ctx.getImageData(0,0,w,h),d=img.data,n=w*h;
  const gray=new Float32Array(n);
  const lo=Math.max(0,inkLum-4),hi=Math.min(255,Math.max(lo+32,bgLum-4)),inv=255/(hi-lo);
  const doStretch=stretch&&(lo>18||hi<236);
  for(let p=0,i=0;p<n;p++,i+=4){
    let v=0.299*d[i]+0.587*d[i+1]+0.114*d[i+2];
    if(doStretch)v=Math.max(0,Math.min(255,(v-lo)*inv));
    if(gamma!==1)v=Math.pow(v/255,gamma)*255;
    if(contrast!==1)v=(v-128)*contrast+128;
    gray[p]=v<0?0:v>255?255:v;
  }
  let fin=gray;
  if(sharpen>0){
    fin=new Float32Array(n);
    for(let y=0;y<h;y++){
      const row=y*w;
      for(let x=0;x<w;x++){
        const idx=row+x;
        if(!x||!y||x===w-1||y===h-1){fin[idx]=gray[idx];continue;}
        const blur=(gray[idx-w]+gray[idx+w]+gray[idx-1]+gray[idx+1]+4*gray[idx])*0.125;
        const v=gray[idx]+sharpen*(gray[idx]-blur);
        fin[idx]=v<0?0:v>255?255:v;
      }
    }
  }
  const thresh = binarize ? otsuThreshold(fin) : -1;
  for(let p=0,i=0;p<n;p++,i+=4){
    const v = thresh >= 0 ? (fin[p] <= thresh ? 0 : 255) : Math.round(fin[p]);
    d[i]=d[i+1]=d[i+2]=v;d[i+3]=255;
  }
  ctx.putImageData(img,0,0);
}

// Render one preprocessed canvas stage and return coordinate mapping to original image.
function renderStage(image,canvas,info,stage){
  const {width,height}=image;
  const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  const rich=typeof ctx.fillRect==='function'&&typeof ctx.getImageData==='function'&&typeof ctx.putImageData==='function';
  if(!rich){
    const s=stage.scale||0.5;
    canvas.width=Math.max(1,Math.round(width*s));canvas.height=Math.max(1,Math.round(height*s));
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    return {sx:0,sy:0,sw:width,sh:height,pad:0,dw:canvas.width,dh:canvas.height,scale:s};
  }
  const pad=stage.pad??36;
  const crop=stage.crop&&info&&info.maxX>info.minX&&info.maxY>info.minY;
  const sx=crop?Math.max(0,info.minX-10):0,sy=crop?Math.max(0,info.minY-10):0;
  const sw=crop?Math.min(width-sx,(info.maxX-info.minX)+20):width;
  const sh=crop?Math.min(height-sy,(info.maxY-info.minY)+20):height;
  let scale=stage.scale||1;
  const maxScale=Math.sqrt((REFERENCE_OCR_LIMITS.pixels*0.85)/Math.max(1,(sw+pad*2)*(sh+pad*2)));
  scale=Math.min(scale,maxScale);
  const dw=Math.max(1,Math.round(sw*scale)),dh=Math.max(1,Math.round(sh*scale));
  canvas.width=dw+pad*2;canvas.height=dh+pad*2;
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  if(stage.angle&&Math.abs(stage.angle)>=1&&typeof ctx.translate==='function'&&typeof ctx.rotate==='function'){
    ctx.save();
    ctx.translate(canvas.width/2,canvas.height/2);
    ctx.rotate(stage.angle*Math.PI/180);
    ctx.drawImage(image,sx,sy,sw,sh,-dw/2,-dh/2,dw,dh);
    ctx.restore();
  }else{
    ctx.drawImage(image,sx,sy,sw,sh,pad,pad,dw,dh);
  }
  if(stage.enhance){
    enhancePixels(ctx,canvas.width,canvas.height,{inkLum:info?.inkLum??0,bgLum:info?.bgLum??255,stretch:Boolean(info?.lowContrast),...stage.enhance});
  }
  return {sx,sy,sw,sh,pad,dw,dh,scale};
}

function remapWords(words,map,origW,origH,stageW,stageH){
  if(!Array.isArray(words)||!words.length||!map||!origW||!origH)return words;
  if(!map.pad&&map.sx===0&&map.sy===0&&map.sw===origW&&map.sh===origH)return words;
  return words.map(w=>{
    const x0=w.bbox.x*stageW,y0=w.bbox.y*stageH,x1=(w.bbox.x+w.bbox.width)*stageW,y1=(w.bbox.y+w.bbox.height)*stageH;
    const ox0=Math.max(0,Math.min(origW,map.sx+((x0-map.pad)/map.dw)*map.sw));
    const oy0=Math.max(0,Math.min(origH,map.sy+((y0-map.pad)/map.dh)*map.sh));
    const ox1=Math.max(ox0+1,Math.min(origW,map.sx+((x1-map.pad)/map.dw)*map.sw));
    const oy1=Math.max(oy0+1,Math.min(origH,map.sy+((y1-map.pad)/map.dh)*map.sh));
    return {...w,bbox:{x:ox0/origW,y:oy0/origH,width:Math.max(0.002,(ox1-ox0)/origW),height:Math.max(0.002,(oy1-oy0)/origH)}};
  });
}

// Build ordered, budgeted local preprocessing stages based on measured image properties.
export function buildRecoveryStages(image,info,original,rich){
  const {width,height}=image;
  const stages=[];
  const largeText=info&&width>=500&&height>=250&&info.bandCount>=3&&info.typical>=36&&info.typical<=150;
  const skew=rich&&info?estimateSkew(info):0;
  if(!rich){
    if(!largeText)return stages;
    const scale=Math.max(.3,Math.min(.7,Math.round(235/info.typical)/10));
    stages.push({name:'downscale',scale});
    return stages;
  }
  if(largeText){
    const s1=Math.max(.3,Math.min(.7,Math.round(235/info.typical)/10));
    const s2=Math.max(.3,Math.min(.7,Math.round((s1>=.4?s1-.05:s1+.05)*20)/20));
    stages.push({name:'pad_gamma_scale',scale:s1,pad:36,angle:skew,enhance:{gamma:0.75,contrast:1,sharpen:0}});
    stages.push({name:'crop_sharpen_scale',scale:s1,pad:36,crop:true,angle:skew,enhance:{gamma:1,contrast:1,sharpen:0.8}});
    stages.push({name:'alt_scale_sharpen',scale:s2,pad:36,angle:skew,enhance:{gamma:0.85,contrast:1,sharpen:0.6}});
    return stages;
  }
  if(info&&(skew||info.lowContrast||info.blurry||original.confidence<70||shape(original.text).questions>0||looksLikeArabicMisfire(original.text,'ara+eng'))){
    const up=info.typical>0&&info.typical<20&&width*height<1000000?Math.min(1.6,Math.round((24/Math.max(10,info.typical))*10)/10):1;
    stages.push({name:'binarize_otsu_deskew',scale:Math.max(1,up),pad:36,crop:true,angle:skew,enhance:{stretch:true,gamma:0.85,contrast:1.3,sharpen:0.7,binarize:true}});
    stages.push({name:'deskew_contrast',scale:up,pad:32,angle:skew,enhance:{stretch:true,gamma:info.lowContrast?0.85:1,contrast:info.lowContrast?1.35:1.1,sharpen:info.blurry?1.1:0.6}});
    stages.push({name:'crop_crisp',scale:Math.min(1.8,up*1.15),pad:32,crop:true,angle:skew,enhance:{stretch:true,gamma:0.8,contrast:1.35,sharpen:0.9}});
  }
  return stages;
}

// Compare only the structure of whole, unedited OCR results. Never splice
// lines, change the wording, infer a key, or supply missing alternatives.
function shape(text){
  const lines=text.replace(/[\u200e\u200f]/g,'').split(/\n+/).map(s=>s.trim()).filter(Boolean);
  const question=/^(?:س(?:ؤال)?\s*)?(?:[٠-٩0-9]{1,3}\s*[.)\-:،]|\.[٠-٩0-9]{1,3}\s)/;
  const option=/^[أابجدABCD]\s*[.)\-:،]/;
  const questions=lines.filter(line=>question.test(line)).length;
  const options=lines.filter(line=>option.test(line)).length;
  return {questions,options,lines:lines.length,complete:questions>0&&options===questions*4&&lines.length===questions+options};
}

function isBetterCandidate(before,after,orig,cand,allowAlt){
  if(!cand.text||!allowAlt(cand.text))return false;
  const retain=after.questions>=before.questions&&after.options>=before.options&&
    after.lines>=Math.floor(before.lines*.75)&&cand.text.length>=orig.text.length*.72;
  if(retain&&after.questions+after.options>before.questions+before.options&&(after.complete||cand.confidence>=orig.confidence))return true;
  if(before.questions===0&&after.questions===0&&cand.text.length>=Math.max(12,orig.text.length*.8)&&cand.confidence>=orig.confidence+8&&orig.confidence<72)return true;
  return false;
}

export async function createReferenceOcr({language='ara+eng',signal,onProgress=()=>{},workerFactory,canvasFactory,allowAlternative,initTimeoutMs=REFERENCE_OCR_LIMITS.initTimeoutMs,pageTimeoutMs=REFERENCE_OCR_LIMITS.pageTimeoutMs}={}){
  language=normalizeOcrLanguage(language);let worker=null,nativeWorker=null,stopped=false,active=false,abortReject;
  const abortPromise=new Promise((resolve,reject)=>{abortReject=reject;});abortPromise.catch(()=>{});
  const stop=async()=>{if(stopped)return;stopped=true;abortReject(cancelled('ocr_abort'));if(worker){try{await worker.terminate();}catch{}}else if(nativeWorker){try{nativeWorker.terminate();}catch{}}nativeWorker=null;};
  const onAbort=()=>{void stop();};
  if(signal?.aborted)throw cancelled('ocr_init');signal?.addEventListener('abort',onAbort,{once:true});
  const bounded=async(promise,milliseconds,code,message,stage='ocr_reader')=>{
    let timer;const timeout=new Promise((resolve,reject)=>{timer=setTimeout(()=>{reject(new ReferenceOcrError(code,message,{stage}));void stop();},milliseconds);});
    try{return await Promise.race([promise,timeout,abortPromise]);}finally{clearTimeout(timer);}
  };
  try{
    const runtime=workerFactory?null:await bounded(loadRuntime(),initTimeoutMs,'ocr_initialization_timeout','استغرق تحميل أداة OCR وقتًا طويلًا. أعد المحاولة؛ لم يُرسل الملف خارج جهازك.','ocr_runtime');
    if(stopped)throw cancelled('ocr_init');
    const create=workerFactory||runtime.createWorker;
    const creation=Promise.resolve(create(language,1,{workerPath:REFERENCE_OCR_ASSETS.worker,workerBlobURL:false,corePath:REFERENCE_OCR_ASSETS.root,langPath:REFERENCE_OCR_ASSETS.root+'/lang',gzip:false,cachePath:'wisaa-ocr-7-fast-8741641',cacheMethod:'write',legacyCore:false,legacyLang:false,onWorkerCreated:raw=>{nativeWorker=raw;if(stopped){try{raw.terminate();}catch{}nativeWorker=null;}},logger:event=>{if(!stopped)onProgress({status:event.status,progress:Math.max(0,Math.min(1,Number(event.progress)||0))});},errorHandler:()=>{}})).then(async ready=>{worker=ready;if(stopped){try{await ready.terminate();}catch{}throw cancelled('ocr_init');}return ready;});
    await bounded(creation,initTimeoutMs,'ocr_initialization_timeout','لم يكتمل تحميل محرك OCR خلال المهلة. أعد المحاولة أو اقرأ نطاقًا أصغر.','ocr_init');
    // Tesseract 7's preserved-gap output merged Arabic words in the recorded
    // same-image probe. The default spacing preserves those words without edits.
    await bounded(worker.setParameters({preserve_interword_spaces:'0',tessedit_pageseg_mode:'3',user_defined_dpi:'200'}),initTimeoutMs,'ocr_initialization_timeout','تعذّر تجهيز إعدادات القراءة خلال المهلة. أعد المحاولة.','ocr_init');
  }catch(error){signal?.removeEventListener('abort',onAbort);await stop();if(error instanceof ReferenceOcrError)throw error;throw new ReferenceOcrError('ocr_initialization_failed','تعذّر تشغيل قارئ الصور المحلي. تحقق من دعم المتصفح ثم أعد المحاولة.',{stage:'ocr_init'});}
  return {
    async recognize(image,meta={}){
      if(stopped||signal?.aborted)throw cancelled('ocr_recognize');if(active)throw new ReferenceOcrError('ocr_busy','انتظر انتهاء الصفحة الحالية قبل بدء قراءة أخرى.',{stage:'ocr_recognize'});
      const width=Number(image?.width||image?.naturalWidth),height=Number(image?.height||image?.naturalHeight);
      if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0||width*height>REFERENCE_OCR_LIMITS.pixels)throw new ReferenceOcrError('ocr_image_too_large','أبعاد الصورة غير صالحة أو كبيرة على OCR؛ اختر قصاصة أصغر.',{stage:'ocr_recognize'});
      active=true;const began=Date.now();
      try{
        const read=async (input,timeout)=>{
          const result=await bounded(worker.recognize(input,{}, {text:true,blocks:true,hocr:false,tsv:false}),timeout,'ocr_page_timeout','لم تنته قراءة الصفحة خلال المهلة. جرب قصاصة أصغر؛ بقي النص السابق دون تغيير.','ocr_recognize');
          if(stopped||signal?.aborted)throw cancelled('ocr_recognize');
          return ocrResult(result?.data,{language,...meta,imageWidth:input.width||width,imageHeight:input.height||height,elapsedMs:Date.now()-began});
        };
        const original=await read(image,pageTimeoutMs);
        if(typeof allowAlternative!=='function')return original;
        const before=shape(original.text);
        const hasArabic=/[ء-ي]/.test(original.text);
        const misfire=looksLikeArabicMisfire(original.text,language);
        const nonArabic=language==='eng'||(original.text&&!hasArabic&&!misfire);
        const retryNonArabic=nonArabic&&(original.confidence<70||original.text.length<8||(before.questions>0&&!before.complete));
        if(nonArabic&&!retryNonArabic)return original;
        if((before.complete&&original.confidence>=75)||Date.now()-began>pageTimeoutMs*0.6||!allowAlternative(original.text))return original;
        const info=analyzeImage(image);
        if(!info)return original;
        const largeText=width>=500&&height>=250&&info.bandCount>=3&&info.typical>=36&&info.typical<=150;
        const needsEnhancement=misfire||largeText||info.lowContrast||info.blurry||original.confidence<70||info.bandCount<3||info.typical>85||(before.questions>0&&!before.complete);
        if(!needsEnhancement)return original;
        const resized=canvasFactory?.()||globalThis.document?.createElement('canvas');
        if(!resized||resized===image)return original;
        let best=original,bestShape=before,bestMeta=null,lastAlt=null,stagesTried=0;
        try{
          const probeCtx=resized.getContext('2d');
          const rich=Boolean(probeCtx&&typeof probeCtx.fillRect==='function'&&typeof probeCtx.getImageData==='function'&&typeof probeCtx.putImageData==='function');
          if(nonArabic&&!rich)return original;
          const stages=buildRecoveryStages(image,info,original,rich);
          if(!stages.length)return original;
          for(const stage of stages){
            const budget=pageTimeoutMs-(Date.now()-began);
            if(budget<=200||signal?.aborted||stopped){
              if(stopped||signal?.aborted)throw cancelled('ocr_recognize');
              break;
            }
            const map=renderStage(image,resized,info,stage);
            if(!map)continue;
            stagesTried++;
            const rawAlt=await read(resized,budget);
            const alt=rawAlt.words?.length?{...rawAlt,words:remapWords(rawAlt.words,map,width,height,resized.width,resized.height),imageWidth:width,imageHeight:height}:rawAlt;
            lastAlt=alt;
            const after=shape(alt.text);
            if(isBetterCandidate(bestShape,after,best,alt,allowAlternative)){
              best=alt;bestShape=after;bestMeta={scale:map.scale,stage:stage.name,angle:stage.angle||0};
              if(bestShape.complete)break;
            }
          }
          if(!stagesTried)return original;
          const selected=best!==original;
          const refAlt=selected?best:lastAlt;
          return {...best,elapsedMs:Date.now()-began,
            secondaryRead:{scale:bestMeta?.scale??stages[0].scale,stage:bestMeta?.stage??stages[0].name,stagesTried,
              ...(bestMeta?.angle?{deskewDeg:bestMeta.angle}:{}),selected,different:refAlt.text!==original.text,
              originalConfidence:original.confidence,alternateConfidence:refAlt.confidence}};
        }finally{resized.width=resized.height=1;}
      }catch(error){if(error instanceof ReferenceOcrError)throw error;throw new ReferenceOcrError('ocr_recognition_failed','تعذّر قراءة الصورة آليًا. راجع وضوحها أو حدد جزءًا أصغر.',{stage:'ocr_recognize'});}
      finally{active=false;}
    },
    async terminate(){signal?.removeEventListener('abort',onAbort);await stop();},
  };
}
