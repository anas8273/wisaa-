// Local-only, bounded visual extraction. No remote image URLs are fetched.
export const REFERENCE_MEDIA_LIMITS=Object.freeze({images:40,imageBytes:8*1024*1024,totalBytes:12*1024*1024,totalPixels:25000000,inputPixels:25000000,renderPixels:4000000,renderTimeoutMs:45000,attachmentChars:210000,attachmentSide:1600});
const R_NS='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const A_NS='http://schemas.openxmlformats.org/drawingml/2006/main';
const W_NS='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const REL_NS='http://schemas.openxmlformats.org/package/2006/relationships';
export class ReferenceMediaError extends Error{constructor(code,message,details={}){super(message);this.name='ReferenceMediaError';this.code=code;Object.assign(this,details);}}
const fail=(code,message,details)=>{throw new ReferenceMediaError(code,message,details);};
export async function referenceMediaHash(bytes){
  if(!globalThis.crypto?.subtle)fail('media_hash_unavailable','تعذّر تثبيت بصمة أصل الصورة في هذا المتصفح.');
  const hash=await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('');
}
function dataUrl(bytes,mime){let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));return 'data:'+mime+';base64,'+btoa(binary);}
function imageInfo(bytes){
  const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
  if(b.length<12||b.length>REFERENCE_MEDIA_LIMITS.imageBytes)fail('reference_image_size','الصورة فارغة أو أكبر من ٨ ميغابايت؛ اختر قصاصة أصغر.');
  let mime='',width=0,height=0;const v=new DataView(b.buffer,b.byteOffset,b.byteLength);
  if(b.length>=24&&[137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n)){mime='image/png';width=v.getUint32(16);height=v.getUint32(20);}
  else if(b[0]===255&&b[1]===216){
    mime='image/jpeg';let pos=2;
    while(pos+4<b.length){if(b[pos++]!==255)continue;while(b[pos]===255)pos++;const tag=b[pos++];if(tag===217||tag===218)break;if(tag===1||(tag>=208&&tag<=215))continue;const length=v.getUint16(pos);if(length<2||pos+length>b.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(tag)&&length>=7){height=v.getUint16(pos+3);width=v.getUint16(pos+5);break;}pos+=length;}
  }else if(String.fromCharCode(...b.subarray(0,4))==='RIFF'&&String.fromCharCode(...b.subarray(8,12))==='WEBP'){
    mime='image/webp';
    if(b.length>=30&&String.fromCharCode(...b.subarray(12,16))==='VP8X'){width=1+b[24]+(b[25]<<8)+(b[26]<<16);height=1+b[27]+(b[28]<<8)+(b[29]<<16);}
    else if(b.length>=30&&String.fromCharCode(...b.subarray(12,16))==='VP8 '&&b[23]===157&&b[24]===1&&b[25]===42){width=v.getUint16(26,true)&16383;height=v.getUint16(28,true)&16383;}
    else if(b.length>=25&&String.fromCharCode(...b.subarray(12,16))==='VP8L'&&b[20]===47){width=1+(b[21]|((b[22]&63)<<8));height=1+((b[22]>>6)|(b[23]<<2)|((b[24]&15)<<10));}
  }
  if(!mime||!width||!height)fail('unsupported_reference_image','تعذّر قراءة أبعاد الصورة. الصيغ المتاحة PNG وJPG وWebP السليمة.');
  if(width*height>REFERENCE_MEDIA_LIMITS.inputPixels||width>16000||height>16000)fail('reference_image_dimensions','أبعاد الصورة كبيرة جدًا؛ اختر الجزء الخاص بالسؤال.');
  return {mime,width,height,bytes:b.length};
}
export async function imageAssetFromBytes(bytes,source={},extra={}){
  bytes=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
  const info=imageInfo(bytes),hash=await referenceMediaHash(bytes);
  return {id:'img_'+hash.slice(0,20),kind:'embedded_image',src:dataUrl(bytes,info.mime),...info,sha256:hash,
    provenance:{sourceName:String(source.name||source.fileName||'').slice(0,180),sourceSha256:source.sha256||null,mediaSha256:hash,...extra},requiresVisualReview:true};
}
function parseSafeXml(xml,parseXml){
  if(/<!DOCTYPE|<!ENTITY/i.test(xml))fail('unsafe_reference_xml','تتضمن بنية الملف تعريفًا خارجيًا غير مدعوم.');
  const doc=parseXml(xml);if(!doc||doc.getElementsByTagName('parsererror').length)fail('invalid_reference_xml','تعذّر قراءة علاقات الصور في ملف Word.');return doc;
}
export function resolveDocxImageTarget(target){
  let value=String(target||'');try{value=decodeURIComponent(value);}catch{return null;}
  if(!value||value.length>512||/[\\\x00-\x1f?#]/.test(value)||/^[a-z][a-z0-9+.-]*:|^\//i.test(value))return null;
  const parts=value.split('/');if(parts.some(p=>!p||p==='.'||p==='..'))return null;
  return parts[0]==='media'?'word/'+value:null;
}
export async function extractDocxImages(entries,source={},parseXml=value=>new DOMParser().parseFromString(value,'application/xml')){
  const relBytes=entries.get('word/_rels/document.xml.rels'),main=entries.get('word/document.xml');
  if(!relBytes||!main)return {assets:[],warnings:[],unsupported:[]};
  const decoder=new TextDecoder('utf-8',{fatal:true});
  const relDoc=parseSafeXml(decoder.decode(relBytes),parseXml),document=parseSafeXml(decoder.decode(main),parseXml);
  const relationships=new Map(),blockedIds=new Set(),unsupported=[],warnings=[];
  for(const rel of relDoc.getElementsByTagNameNS(REL_NS,'Relationship')){
    if(!/\/image$/.test(rel.getAttribute('Type')||''))continue;
    const id=rel.getAttribute('Id'),target=resolveDocxImageTarget(rel.getAttribute('Target'));
    if(!id||relationships.has(id)||blockedIds.has(id)){relationships.delete(id);blockedIds.add(id);unsupported.push({relationshipId:id,reason:'duplicate_or_missing_relationship'});continue;}
    if(rel.getAttribute('TargetMode')==='External'||!target){unsupported.push({relationshipId:id,reason:'external_or_unsafe_target'});continue;}
    relationships.set(id,target);
  }
  const paragraphs=[...document.getElementsByTagNameNS(W_NS,'p')],refs=[];
  for(const [i,p]of paragraphs.entries()){
    const found=[...p.getElementsByTagNameNS(A_NS,'blip'),...p.getElementsByTagNameNS('urn:schemas-microsoft-com:vml','imagedata')];
    for(const node of found){let deleted=false;for(let ancestor=node.parentNode;ancestor;ancestor=ancestor.parentNode)if(ancestor.namespaceURI===W_NS&&ancestor.localName==='del'){deleted=true;break;}if(deleted)continue;const id=node.getAttributeNS(R_NS,'embed')||node.getAttributeNS(R_NS,'id');if(id)refs.push({id,paragraph:i+1});}
  }
  const assets=[],byPath=new Map();let total=0,totalPixels=0;
  for(const ref of refs){
    const target=relationships.get(ref.id);if(!target){unsupported.push({relationshipId:ref.id,reason:'unresolved_image_relationship',paragraph:ref.paragraph});continue;}
    if(byPath.has(target)){byPath.get(target).provenance.occurrences.push(ref.paragraph);continue;}
    if(assets.length>=REFERENCE_MEDIA_LIMITS.images){warnings.push('بلغ معرض الصور حد ٤٠ صورة؛ اختر مستندًا أقصر لقراءة بقية الصور.');break;}
    const bytes=entries.get(target);if(!bytes){unsupported.push({relationshipId:ref.id,reason:'missing_image_part',paragraph:ref.paragraph});continue;}
    if(total+bytes.length>REFERENCE_MEDIA_LIMITS.totalBytes){warnings.push('بلغت الصور حد ١٢ ميغابايت؛ لم تُدرج بقية الصور.');break;}
    try{const asset=await imageAssetFromBytes(bytes,source,{kind:'docx_embedded_image',packagePath:target,relationshipId:ref.id,paragraph:ref.paragraph,occurrences:[ref.paragraph],page:null,bbox:null});if(totalPixels+asset.width*asset.height>REFERENCE_MEDIA_LIMITS.totalPixels){warnings.push('بلغ المعرض حد دقة الصور المتراكمة؛ افتح جزءًا أقصر من Word لاستخراج الصور المتبقية.');break;}assets.push(asset);byPath.set(target,asset);total+=bytes.length;totalPixels+=asset.width*asset.height;}
    catch(error){unsupported.push({relationshipId:ref.id,reason:error.code||'unsupported_image',paragraph:ref.paragraph});}
  }
  if(unsupported.length)warnings.push('تعذّر استخراج '+unsupported.length+' مرجع صورة أو عنصر غير مدعوم؛ راجع الأصل قبل استخدامه.');
  return {assets,warnings,unsupported};
}
export function validateCrop(crop={x:0,y:0,width:1,height:1}){
  const rect=Object.fromEntries(['x','y','width','height'].map(key=>[key,Number(crop[key])]));
  if(!Object.values(rect).every(Number.isFinite)||rect.x<0||rect.y<0||rect.width<=0||rect.height<=0||rect.x+rect.width>1.000001||rect.y+rect.height>1.000001)fail('invalid_reference_crop','حدد قصاصة داخل حدود الصورة؛ لا يمكن قص مساحة فارغة أو خارج الصفحة.');
  return rect;
}
function makeCanvas(width,height,canvasFactory){
  const canvas=canvasFactory?canvasFactory(width,height):globalThis.document?.createElement('canvas');
  if(!canvas)fail('reference_canvas_unavailable','لا يدعم المتصفح معاينة صور المرجع.');canvas.width=Math.max(1,Math.round(width));canvas.height=Math.max(1,Math.round(height));return canvas;
}
async function canvasBytes(canvas,type='image/png',quality){
  if(canvas.convertToBlob)return new Uint8Array(await (await canvas.convertToBlob({type,quality})).arrayBuffer());
  if(canvas.toBlob){const blob=await new Promise(resolve=>canvas.toBlob(resolve,type,quality));if(blob)return new Uint8Array(await blob.arrayBuffer());}
  const data=canvas.toDataURL?.(type,quality),match=/^data:image\/(?:png|jpeg);base64,(.+)$/.exec(data||'');if(!match)fail('reference_encode_failed','تعذّر تجهيز صورة المرجع.');return Uint8Array.from(atob(match[1]),c=>c.charCodeAt(0));
}
export async function capturePdfPage(reference,pageNumber,{crop,scale=2.6,canvasFactory,isCancelled=()=>false,onProgress=()=>{},renderTimeoutMs=REFERENCE_MEDIA_LIMITS.renderTimeoutMs}={}){
  const number=Number(pageNumber);if(!Number.isInteger(number)||number<1||number>reference.source.totalPages)fail('invalid_pdf_page','اختر صفحة موجودة في المرجع.');
  const rect=validateCrop(crop);let page,renderTask,cancelPoll,renderTimer,canvas,selected,returned=false;
  try{
    if(isCancelled())fail('reference_cancelled','أُلغي استخلاص الصورة.');
    page=await reference.document.getPage(number);const original=page.getViewport({scale:1});
    if(!Number.isFinite(original.width)||!Number.isFinite(original.height)||original.width<=0||original.height<=0)fail('invalid_pdf_page_dimensions','تعذّر قراءة أبعاد صفحة PDF. جرّب نسخة سليمة من الصفحة.');
    const factor=Math.min(Math.max(.5,Number(scale)||2.6),Math.sqrt(REFERENCE_MEDIA_LIMITS.renderPixels/(original.width*original.height)));
    const viewport=page.getViewport({scale:factor});canvas=makeCanvas(Math.floor(viewport.width),Math.floor(viewport.height),canvasFactory);const context=canvas.getContext('2d');
    if(!context)fail('reference_canvas_unavailable','تعذّر تجهيز مساحة رسم الصفحة.');
    context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);onProgress({page:number,status:'rendering'});
    renderTask=page.render({canvasContext:context,viewport,background:'rgb(255,255,255)'});
    const interrupted=new Promise((resolve,reject)=>{
      cancelPoll=setInterval(()=>{if(isCancelled()){try{renderTask.cancel();}catch{}reject(new ReferenceMediaError('reference_cancelled','أُلغي استخلاص الصورة.'));}},100);
      renderTimer=setTimeout(()=>{try{renderTask.cancel();}catch{}reject(new ReferenceMediaError('reference_render_timeout','لم يكتمل رسم الصفحة خلال المهلة. اختر نطاقًا أصغر أو نسخة أبسط من PDF.'));},renderTimeoutMs);
    });
    await Promise.race([renderTask.promise,interrupted]);
    clearInterval(cancelPoll);cancelPoll=null;
    clearTimeout(renderTimer);renderTimer=null;
    if(isCancelled())fail('reference_cancelled','أُلغي استخلاص الصورة.');
    const width=Math.max(1,Math.round(canvas.width*rect.width)),height=Math.max(1,Math.round(canvas.height*rect.height));
    selected=makeCanvas(width,height,canvasFactory);const ctx=selected.getContext('2d');
    if(!ctx)fail('reference_canvas_unavailable','تعذّر تجهيز قصاصة الصفحة.');
    ctx.drawImage(canvas,Math.round(rect.x*canvas.width),Math.round(rect.y*canvas.height),width,height,0,0,width,height);
    canvas.width=canvas.height=1;
    const bytes=await canvasBytes(selected,'image/jpeg',.92),hash=await referenceMediaHash(bytes);
    const asset={id:'page_'+number+'_'+hash.slice(0,16),kind:'page_capture',src:dataUrl(bytes,'image/jpeg'),mime:'image/jpeg',width,height,bytes:bytes.length,sha256:hash,
      provenance:{sourceName:reference.source.name,sourceSha256:reference.source.sha256,page:number,bbox:{...rect,units:'relative',origin:'top_left'},pageSize:{width:original.width,height:original.height,unit:'pt'},mediaSha256:hash,kind:'pdf_page_capture'},requiresVisualReview:true};
    returned=true;return {asset,canvas:selected};
  }catch(error){try{renderTask?.cancel();}catch{}if(isCancelled())fail('reference_cancelled','أُلغي استخلاص الصورة.');throw error;}
  finally{if(cancelPoll)clearInterval(cancelPoll);if(renderTimer)clearTimeout(renderTimer);if(canvas)canvas.width=canvas.height=1;if(!returned&&selected)selected.width=selected.height=1;try{page?.cleanup();}catch{}}
}
async function decodeLocalImage(src){
  if(!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(src||'')))fail('unsafe_reference_image','يُسمح بصور الملف المحلي فقط في معرض المراجع.');
  const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new ReferenceMediaError('invalid_reference_image','تعذّر فتح الصورة المستخرجة؛ راجع الملف الأصلي.'));image.src=src;});
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>REFERENCE_MEDIA_LIMITS.inputPixels)fail('reference_image_dimensions','الصورة كبيرة جدًا لمعالجتها؛ اختر جزءًا أصغر.');return image;
}
export async function referenceImageCanvas(asset,{crop,canvasFactory,imageLoader=decodeLocalImage}={}){
  const image=await imageLoader(asset.src),width=image.naturalWidth||image.width,height=image.naturalHeight||image.height;
  const rect=validateCrop(crop),selectedWidth=width*rect.width,selectedHeight=height*rect.height,scale=Math.min(1,Math.sqrt(REFERENCE_MEDIA_LIMITS.renderPixels/(selectedWidth*selectedHeight)));
  const canvas=makeCanvas(Math.floor(selectedWidth*scale),Math.floor(selectedHeight*scale),canvasFactory),ctx=canvas.getContext('2d');
  if(!ctx)fail('reference_canvas_unavailable','تعذّر تجهيز الصورة للقراءة.');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,rect.x*width,rect.y*height,selectedWidth,selectedHeight,0,0,canvas.width,canvas.height);return canvas;
}
export function referenceCropAnchor(asset,crop){
  const rect=validateCrop(crop),original=asset.provenance?.bbox||{x:0,y:0,width:1,height:1};
  return {...asset.provenance,assetSha256:asset.sha256,bbox:{x:original.x+rect.x*original.width,y:original.y+rect.y*original.height,width:rect.width*original.width,height:rect.height*original.height,units:'relative',origin:'top_left'},extractionReviewed:false};
}
export async function prepareReferenceAttachment(asset,{crop,alt='',caption='',canvasFactory,imageLoader=decodeLocalImage}={}){
  const rect=validateCrop(crop),image=await imageLoader(asset.src),originalWidth=image.naturalWidth||image.width,originalHeight=image.naturalHeight||image.height;
  let maxSide=Math.min(REFERENCE_MEDIA_LIMITS.attachmentSide,Math.max(originalWidth*rect.width,originalHeight*rect.height)),encoded='',width=0,height=0;
  const canvas=makeCanvas(1,1,canvasFactory),context=canvas.getContext('2d');if(!context)fail('reference_canvas_unavailable','تعذّر تجهيز قصاصة الصورة.');
  for(let pass=0;pass<5;pass++){
    const scale=Math.min(1,maxSide/Math.max(originalWidth*rect.width,originalHeight*rect.height));width=canvas.width=Math.max(1,Math.round(originalWidth*rect.width*scale));height=canvas.height=Math.max(1,Math.round(originalHeight*rect.height*scale));
    context.fillStyle='#fff';context.fillRect(0,0,width,height);context.drawImage(image,rect.x*originalWidth,rect.y*originalHeight,rect.width*originalWidth,rect.height*originalHeight,0,0,width,height);
    const bytes=await canvasBytes(canvas,'image/png');encoded=dataUrl(bytes,'image/png');
    if(encoded.length>REFERENCE_MEDIA_LIMITS.attachmentChars)encoded=dataUrl(await canvasBytes(canvas,'image/jpeg',pass<2?.88:.76),'image/jpeg');
    if(encoded.length<=REFERENCE_MEDIA_LIMITS.attachmentChars)break;maxSide=Math.floor(maxSide*.8);
  }
  canvas.width=canvas.height=1;
  if(encoded.length>REFERENCE_MEDIA_LIMITS.attachmentChars)fail('reference_attachment_too_large','تفاصيل القصاصة كثيرة؛ حدد الجزء الخاص بالسؤال بصورة أوضح وأصغر.');
  const attachmentHash=await referenceMediaHash(new TextEncoder().encode(encoded));
  return {id:'ref_'+attachmentHash.slice(0,20),type:'image',src:encoded,alt:String(alt||'رسم من المرجع').slice(0,240),...(caption?{caption:String(caption).slice(0,240)}:{}),width,height,maxW:86,maxH:60,
    provenance:{...referenceCropAnchor(asset,rect),attachmentSha256:attachmentHash,attachmentHashEncoding:'data_url_utf8'},needsVisualVerification:true};
}
export async function cropNormalizedRegion(asset,bbox,{pad=0.018,maxSide=520,canvasFactory,imageLoader=decodeLocalImage}={}){
  const b=validateCrop(bbox);
  const x=Math.max(0,b.x-pad),y=Math.max(0,b.y-pad);
  const width=Math.min(1-x,b.width+pad*2),height=Math.min(1-y,b.height+pad*2);
  const image=await imageLoader(asset.src),iw=image.naturalWidth||image.width,ih=image.naturalHeight||image.height;
  const sw=Math.max(1,Math.round(iw*width)),sh=Math.max(1,Math.round(ih*height));
  const scale=Math.min(2,maxSide/Math.max(sw,sh));
  const canvas=makeCanvas(Math.max(1,Math.round(sw*scale)),Math.max(1,Math.round(sh*scale)),canvasFactory),ctx=canvas.getContext('2d');
  if(!ctx)fail('reference_canvas_unavailable','تعذّر تجهيز قصاصة التحقق.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,Math.round(iw*x),Math.round(ih*y),sw,sh,0,0,canvas.width,canvas.height);
  const bytes=await canvasBytes(canvas,'image/png');canvas.width=canvas.height=1;
  return {src:dataUrl(bytes,'image/png'),bbox:{x,y,width,height}};
}
export async function rotateReferenceCanvas(asset,{angle=0,crop,canvasFactory,imageLoader=decodeLocalImage}={}){
  const deg=Number(angle)||0;
  if(!deg)return referenceImageCanvas(asset,{crop,canvasFactory,imageLoader});
  const base=await referenceImageCanvas(asset,{crop,canvasFactory,imageLoader});
  const rad=deg*Math.PI/180,cos=Math.abs(Math.cos(rad)),sin=Math.abs(Math.sin(rad));
  const nw=Math.max(1,Math.round(base.width*cos+base.height*sin)),nh=Math.max(1,Math.round(base.width*sin+base.height*cos));
  const scale=Math.min(1,Math.sqrt(REFERENCE_MEDIA_LIMITS.renderPixels/(nw*nh)));
  const out=makeCanvas(Math.floor(nw*scale),Math.floor(nh*scale),canvasFactory),ctx=out.getContext('2d');
  if(!ctx)fail('reference_canvas_unavailable','تعذّر تدوير الصورة.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,out.width,out.height);
  ctx.translate(out.width/2,out.height/2);ctx.rotate(rad);ctx.scale(scale,scale);
  ctx.drawImage(base,-base.width/2,-base.height/2);base.width=base.height=1;
  return out;
}
export function splitTwoColumnCrops(gutterX=0.5){
  const g=Math.max(0.25,Math.min(0.75,Number(gutterX)||0.5));
  return [
    {column:1,side:'right',label:'العمود الأيمن',crop:{x:g,y:0,width:1-g,height:1}},
    {column:2,side:'left',label:'العمود الأيسر',crop:{x:0,y:0,width:g,height:1}},
  ];
}
// Normalize and validate AI/OCR-proposed diagram bounding boxes for I03 figure linking.
export function normalizeFigureRegionProposals(regions=[], {maxRegions=10}={}) {
  const out=[];
  for (const r of (Array.isArray(regions)?regions:[])) {
    if (!r || typeof r!=='object') continue;
    const b=r.bbox || r.figureBbox || r;
    const x=Number(b.x), y=Number(b.y), w=Number(b.width ?? b.w), h=Number(b.height ?? b.h);
    if (![x,y,w,h].every(Number.isFinite) || w<0.04 || h<0.04 || x<0 || y<0 || x+w>1.01 || y+h>1.01) continue;
    const qIdx=Number(r.questionIndex ?? r.questionNumber);
    out.push({
      questionIndex: Number.isInteger(qIdx)&&qIdx>=1&&qIdx<=60 ? qIdx : null,
      ambiguous: !(Number.isInteger(qIdx)&&qIdx>=1&&qIdx<=60),
      bbox: {x:Math.max(0,Math.min(0.96,x)), y:Math.max(0,Math.min(0.96,y)), width:Math.min(1-Math.max(0,x),w), height:Math.min(1-Math.max(0,y),h)},
      description: String(r.description || r.alt || '').slice(0,200),
    });
    if (out.length>=maxRegions) break;
  }
  return out;
}

