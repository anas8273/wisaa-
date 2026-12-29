// Local reference reading + authorized-URL handoff via WisaaImportUI. No automatic generation.
import {extractDocxImages,imageAssetFromBytes,capturePdfPage,prepareReferenceAttachment,referenceImageCanvas,referenceCropAnchor,validateCrop,cropNormalizedRegion,rotateReferenceCanvas,splitTwoColumnCrops,REFERENCE_MEDIA_LIMITS,ReferenceMediaError} from './reference-media.mjs';
export const REFERENCE_IMPORT_LIMITS = Object.freeze({fileBytes: 10 * 1024 * 1024, textChars: 200000, rangePages: 60, maxResumePages: 60, zipEntries: 1000, expandedBytes: 24 * 1024 * 1024});
const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const M_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
export const PDF_REFERENCE_ASSETS = Object.freeze({module: '/vendor/nafes-pdf/pdf.js', worker: '/vendor/nafes-pdf/pdf.worker.js'});
export class ReferenceImportError extends Error {
  constructor(code, message, details = {}) { super(message); this.name = 'ReferenceImportError'; this.code = code; Object.assign(this, details); }
}
const fail = (code, message, details) => { throw new ReferenceImportError(code, message, details); };
const capText = text => { if (text.length > REFERENCE_IMPORT_LIMITS.textChars) fail('reference_text_too_large', 'النص المستخرج أكبر من ٢٠٠ ألف محرف. اختر نطاق صفحات أصغر أو ملفًا أقصر؛ لم يُقتطع النص.'); return text; };
export function validateReferenceFile(file) {
  if (!file || !Number.isFinite(file.size) || file.size <= 0 || typeof file.arrayBuffer !== 'function') fail('empty_reference_file', 'اختر ملفًا غير فارغ.');
  if (file.size > REFERENCE_IMPORT_LIMITS.fileBytes) fail('reference_file_too_large', 'حجم الملف أكبر من ١٠ ميغابايت. اختر ملفًا أصغر.');
  const name = String(file.name || ''), type = (name.match(/\.(pdf|docx|txt|png|jpe?g|webp)$/i) || [])[1]?.toLowerCase();
  if (!type) fail('unsupported_reference_file', 'الصيغ المتاحة: PDF أو Word بصيغة DOCX أو TXT، وصور PNG وJPG وWebP. ملفات DOC القديمة لا تُقرأ آليًا.');
  return {name: name.slice(0, 180), type, bytes: file.size};
}
export function validateReferenceExcerpt(text, limit = 6000) {
  const value = String(text || '').trim();
  if (value.length < 20) fail('reference_excerpt_too_short', 'اختر مقطعًا من ٢٠ محرفًا على الأقل ليكون مرجعًا للأسئلة.');
  if (value.length > limit) fail('reference_excerpt_too_long', 'المقطع يحتوي ' + value.length + ' محرفًا؛ الحد ' + limit + '. حدد نصًا أقصر أو حرّره، دون اقتطاع آلي.', {actualLength: value.length, limit});
  return value;
}
export function decodeReferenceText(bytes) {
  try {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const encoding = data[0] === 0xff && data[1] === 0xfe ? 'utf-16le' : data[0] === 0xfe && data[1] === 0xff ? 'utf-16be' : 'utf-8';
    const text = new TextDecoder(encoding, {fatal: true}).decode(data).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (/\u0000/.test(text)) fail('unsupported_text_encoding', 'الملف لا يبدو نصًا صالحًا. احفظه بصيغة TXT وترميز UTF-8.');
    return capText(text);
  } catch (error) {
    if (error instanceof ReferenceImportError) throw error;
    fail('unsupported_text_encoding', 'تعذّر قراءة ترميز النص. احفظ الملف بصيغة TXT وترميز UTF-8 ثم أعد اختياره.');
  }
}
export function extractDocxXmlContent(xml, parseXml = value => new DOMParser().parseFromString(value, 'application/xml')) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) fail('unsafe_reference_xml', 'تعذّر قبول بنية ملف Word. افتحه واحفظ نسخة DOCX جديدة.');
  const doc = parseXml(xml);
  if (!doc || doc.getElementsByTagName('parsererror').length) fail('invalid_docx_xml', 'محتوى ملف Word تالف أو غير قابل للقراءة.');
  const body = doc.getElementsByTagNameNS(W_NS, 'body')[0];
  if (!body) fail('invalid_docx_body', 'لا يوجد متن Word قابل للقراءة في الملف.');
  const ignored = new Set(['drawing', 'pict', 'object', 'del']);
  let imageCount = 0;
  const unsupportedMath = new Set();
  const basicMath = new Set(['oMath', 'oMathPara', 'r', 't', 'f', 'num', 'den', 'sSup', 'e', 'sup', 'sSub', 'sub', 'sSubSup', 'rad', 'deg']);
  const mathChild = (node, name) => [...node.childNodes || []].find(child => child.namespaceURI === M_NS && child.localName === name);
  function textOf(node) {
    if (node.namespaceURI === W_NS) {
      if (ignored.has(node.localName)) { if (node.localName !== 'del') imageCount++; return ''; }
      if (node.localName === 't') return node.textContent || '';
      if (node.localName === 'tab') return '\t';
      if (node.localName === 'br' || node.localName === 'cr') return '\n';
    }
    if (node.namespaceURI === M_NS) {
      const name = node.localName;
      if (name === 't') return node.textContent || '';
      if (name.endsWith('Pr')) return '';
      if (!basicMath.has(name)) unsupportedMath.add(name);
      const part = key => { const child = mathChild(node, key); return child ? textOf(child) : ''; };
      if (name === 'f') return '(' + part('num') + ')/(' + part('den') + ')';
      if (name === 'sSup') return '(' + part('e') + ')^(' + part('sup') + ')';
      if (name === 'sSub') return '(' + part('e') + ')_(' + part('sub') + ')';
      if (name === 'sSubSup') return '(' + part('e') + ')_(' + part('sub') + ')^(' + part('sup') + ')';
      if (name === 'rad') return (part('deg') ? 'root[' + part('deg') + ']' : 'sqrt') + '(' + part('e') + ')';
    }
    return [...node.childNodes || []].map(textOf).join('');
  }
  const lines = [], paragraphSpans = [];
  let length = 0, paragraph = 0;
  for (const p of body.getElementsByTagNameNS(W_NS, 'p')) {
    paragraph++;
    let skip = false;
    for (let a = p.parentNode; a && a !== body; a = a.parentNode) if (a.namespaceURI === W_NS && ignored.has(a.localName)) { skip = true; break; }
    if (skip) continue;
    const line = textOf(p).trim();
    if (line) { paragraphSpans.push({paragraph, start:length, end:length+line.length}); length += line.length + 1; if (length > REFERENCE_IMPORT_LIMITS.textChars) capText(' '.repeat(length)); lines.push(line); }
  }
  return {paragraphSpans, text: capText(lines.join('\n')), coverageReport: {mode: 'local_text_only', imageCount, tableCount: body.getElementsByTagNameNS(W_NS, 'tbl').length, unsupportedMath: [...unsupportedMath], visualContentExtracted: false, requiresReview: imageCount > 0 || unsupportedMath.size > 0 || body.getElementsByTagNameNS(W_NS, 'tbl').length > 0}};
}
export const extractDocxXmlText = (xml, parseXml) => extractDocxXmlContent(xml, parseXml).text;

async function fileFingerprint(bytes) {
  if (!globalThis.crypto?.subtle) return null;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2, '0')).join('');
}
function pdfError(error) {
  if (error instanceof ReferenceImportError || error instanceof ReferenceMediaError || error?.name === 'ReferenceOcrError') return error;
  if (error?.name === 'PasswordException') return new ReferenceImportError('encrypted_pdf', 'ملف PDF محمي بكلمة مرور. افتح نسخة غير محمية لديك ثم اخترها.');
  return new ReferenceImportError('invalid_pdf', 'تعذّر قراءة PDF. تأكد من سلامته ثم جرّب نسخة نصية أو انسخ المقطع يدويًا.');
}
async function defaultPdfLoader(version) {
  try {
    const suffix = version ? '?v=' + encodeURIComponent(version) : '';
    const pdf = await import(PDF_REFERENCE_ASSETS.module + suffix);
    pdf.GlobalWorkerOptions.workerSrc = PDF_REFERENCE_ASSETS.worker + suffix;
    return pdf;
  } catch {
    fail('pdf_reader_unavailable', 'تعذّر تحميل أداة قراءة PDF. أعد فتح الصفحة أو اختر Word أو TXT؛ لم يُحكم على سلامة ملفك.');
  }
}
export async function openReferenceFile(file, {assetVersion = '', pdfLoader = defaultPdfLoader, zipReader, parseXml} = {}) {
  const source = validateReferenceFile(file);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length !== file.size || bytes.length > REFERENCE_IMPORT_LIMITS.fileBytes) fail('reference_size_changed', 'حجم الملف غير متطابق. أعد اختياره.');
  source.sha256 = await fileFingerprint(bytes);
  if (['png','jpg','jpeg','webp'].includes(source.type)) {
    const asset=await imageAssetFromBytes(bytes,source,{kind:'image_file',page:1,bbox:{x:0,y:0,width:1,height:1,units:'relative',origin:'top_left'}});
    return {source:{...source,totalPages:1,extractedChars:0,coverage:'image_only',coverageReport:{mode:'local_image',requiresReview:true,visualContentExtracted:false,visualMediaExtracted:true}},text:'',assets:[asset],warnings:['هذه صورة محلية. استخدم «قراءة النص في الصورة» ثم راجع النص والأرقام مقابل الأصل قبل اعتماده.'],destroy:async()=>{}};
  }
  if (source.type === 'pdf') {
    if (!new TextDecoder().decode(bytes.subarray(0, 1024)).includes('%PDF-')) fail('invalid_pdf', 'الملف المختار ليس PDF صالحًا.');
    let loadingTask;
    try {
      const pdf = await pdfLoader(assetVersion);
      loadingTask = pdf.getDocument({data: bytes, isEvalSupported: false, useWorkerFetch: false, disableFontFace: true, useSystemFonts: false, disableAutoFetch: true, disableStream: true, disableRange: true, stopAtErrors: true});
      const document = await loadingTask.promise;
      if (!Number.isInteger(document.numPages) || document.numPages < 1) { await loadingTask.destroy(); fail('empty_pdf', 'ملف PDF لا يحتوي صفحات قابلة للقراءة.'); }
      const imageOperatorCodes = ['paintImageXObject', 'paintInlineImageXObject', 'paintImageMaskXObject', 'paintImageXObjectRepeat', 'paintImageMaskXObjectRepeat'].map(key => pdf.OPS?.[key]).filter(Number.isFinite);
      return {source: {...source, totalPages: document.numPages}, document, imageOperatorCodes, destroy: () => loadingTask.destroy()};
    } catch (error) { if (loadingTask) await loadingTask.destroy().catch(() => {}); throw pdfError(error); }
  }
  let text, assets=[], mediaWarnings=[], coverageReport = {mode: 'local_text_only', requiresReview: false, visualContentExtracted: false, omittedParts: []};
  if (source.type === 'txt') text = decodeReferenceText(bytes);
  else {
    try {
      const read = zipReader || (await import('./zip.mjs' + (assetVersion ? '?v=' + encodeURIComponent(assetVersion) : ''))).readZip;
      const entries = await read(bytes, {maxEntries: REFERENCE_IMPORT_LIMITS.zipEntries, maxTotalBytes: REFERENCE_IMPORT_LIMITS.expandedBytes, verifyCrc: true});
      const main = entries.get('word/document.xml');
      if (!main || !entries.has('[Content_Types].xml')) fail('invalid_docx', 'الملف ليس مستند Word بصيغة DOCX صالحًا.');
      const extracted = extractDocxXmlContent(new TextDecoder('utf-8', {fatal: true}).decode(main), parseXml);
      text = extracted.text; source.paragraphSpans = extracted.paragraphSpans;
      const images=await extractDocxImages(entries,source,parseXml);
      assets=images.assets;mediaWarnings=images.warnings;
      const omittedParts = [...entries.keys()].filter(name => /^word\/(?:header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/.test(name));
      coverageReport = {...extracted.coverageReport, omittedParts, visualMediaExtracted:assets.length>0,extractedImageCount:assets.length,unsupportedImages:images.unsupported,requiresReview: extracted.coverageReport.requiresReview || omittedParts.length > 0};
    } catch (error) {
      if (error instanceof ReferenceImportError || error instanceof ReferenceMediaError) throw error;
      if (error?.code === 'zip_encrypted') fail('encrypted_docx', 'ملف Word محمي ولا يمكن قراءته. اختر نسخة DOCX غير محمية.');
      fail('invalid_docx', 'تعذّر قراءة Word؛ قد يكون تالفًا أو محميًا أو كبيرًا بعد فك الضغط. احفظ نسخة DOCX أقصر وأعد اختيارها.');
    }
  }
  if (!text.trim()&&!assets.length) fail('empty_reference_text', 'لم يُعثر على نص أو صور مدعومة في الملف. جرّب PDF أو صورة واضحة.');
  return {source: {...source, extractedChars: text.length, coverage: source.type === 'docx' ? 'main_body' : 'whole_text', coverageReport}, text, assets, warnings: source.type === 'docx' ? ['استُخرج نص المتن والجداول والمعادلات النصية. الصور الأصلية المتاحة تظهر في المعرض؛ راجع ما داخلها أو استخدم OCR. الترويسات والتعليقات لم تُقرأ ضمن هذا النص.',...mediaWarnings,...(coverageReport.unsupportedMath.length ? ['توجد بنى رياضية مركبة لم تُفسَّر بالكامل؛ صحح المقتطف قبل استخدامه.'] : [])] : [], destroy: async () => {}};
}
// A batch is one paper, in the order supplied by the picker. Never
// concatenate unrelated documents, auto-sort camera names, or drop a page.
export async function openReferenceFiles(files, options = {}) {
  const list = Array.from(files || []);
  if (list.length < 2) return openReferenceFile(list[0], options);
  if (list.length > REFERENCE_MEDIA_LIMITS.images)
    fail('reference_image_count', 'اختر حتى ٤٠ صورة مرتبة للورقة الواحدة.');
  const entries = list.map(validateReferenceFile);
  if (entries.some(entry => !['png', 'jpg', 'jpeg', 'webp'].includes(entry.type)))
    fail('reference_mixed_batch', 'اختر صور صفحات ورقة واحدة بالترتيب، أو ملف PDF أو Word أو TXT بمفرده. لم يُستورد أي ملف.');
  const bytes = entries.reduce((n, entry) => n + entry.bytes, 0);
  if (bytes > REFERENCE_MEDIA_LIMITS.totalBytes)
    fail('reference_batch_size', 'مجموع الصور أكبر من ١٢ ميغابايت. قلّل الحجم ثم أعد اختيار جميع الصفحات.');
  const assets = [], digests = new Set();
  let pixels = 0;
  for (const file of list) {
    if (options.signal?.aborted) fail('reference_cancelled', 'أُلغي فتح الصور.');
    const {assets:[asset]} = await openReferenceFile(file, options);
    const page = assets.length + 1;
    if (digests.has(asset.sha256))
      fail('reference_duplicate_page', 'الصورة رقم ' + page + ' مكررة. تحقق من ترتيب الصفحات وأعد اختيارها.', {page});
    pixels += asset.width * asset.height;
    if (pixels > REFERENCE_MEDIA_LIMITS.totalPixels)
      fail('reference_batch_pixels', 'تجاوزت الصور حد ٢٥ مليون بكسل مجتمعة. خفّض الدقة وأعد اختيار جميع الصفحات.');
    digests.add(asset.sha256);
    asset.provenance.page = page;
    assets.push(asset);
  }
  const sha256 = await fileFingerprint(new TextEncoder().encode(JSON.stringify([...digests])));
  return {source:{name:'صور الورقة', type:'images', totalPages:assets.length, bytes, sha256, extractedChars:0,
    coverage:'image_only',coverageReport:{mode:'local_image',requiresReview:true,visualContentExtracted:false,visualMediaExtracted:true}},
    text:'',assets,warnings:['راجع ترتيب الصور قبل نقل الأسئلة.'],destroy:async()=>{}};
}

// An alternate reading must never suppress safety or missing-media findings
// present in the first reading. The original image remains the review source.
const allowAlternative = text => referenceFindings(text).every(f=>f.code==='reference_damaged_text');
function ocrReviewNotice(second,page){
  if(!second?.different)return '';
  return 'اختلفت قراءتا الصورة'+(page?' في الصفحة '+page:'')+'. '+
    (second.selected?'عُرضت القراءة المحسّنة لأن بنية الأسئلة أوضح. ':'احتفظنا بالقراءة الأولى. ')+
    'طابق الكلمات والأرقام والبدائل بالصورة، حتى مع ارتفاع الثقة.';
}

// One local worker, at most one full-size canvas at a time. Only publish a
// complete reading. Bad or cancelled pages leave the original gallery intact.
export async function readReferenceImages(reference, {language = 'ara+eng', signal, onProgress = () => {}, canvas = referenceImageCanvas, ocrFactory} = {}) {
  const {source, assets} = reference;
  if (source.coverage !== 'image_only' || !assets?.length || assets.length !== source.totalPages ||
      assets.some((a, i) => a.provenance?.kind !== 'image_file' || a.provenance.page !== i + 1))
    fail('reference_missing_pages', 'اختر صور الصفحات كاملة بالترتيب.');
  const check = () => { if (signal?.aborted) fail('reference_cancelled', 'أُلغيت قراءة الصور.'); };
  check();
  const create = ocrFactory || (await import('./reference-ocr.mjs')).createReferenceOcr;
  const pageSpans = [], ocrResults = [], lowConfidencePages = [];
  let page = 1, text = '';
  const reader = await create({language,signal,allowAlternative,onProgress:p=>onProgress({...p,ocr:true,page})});
  try {
    for (const asset of assets) {
      check();
      const image = await canvas(asset);
      try {
        check();
        const output = await reader.recognize(image,{page,sourceSha256:source.sha256,mediaSha256:asset.sha256,bbox:asset.provenance.bbox});
        check();
        const line = output.text?.trim();
        if (!line) fail('reference_missing_pages', 'لم يُقرأ نص في الصورة رقم '+page+'. أعد اختيار الصور بنسخة أوضح. لم تُنقل الورقة جزئيًا.', {page});
        const start = text.length + (page > 1 ? 2 : 0);
        text = capText(text + (page > 1 ? '\n\n' : '') + line);
        const confidence = Number.isFinite(output.confidence) ? output.confidence : 0;
        const lowConfidence = !!output.lowConfidence || confidence < 75;
        if (lowConfidence) lowConfidencePages.push(page);
        pageSpans.push({page,start,end:text.length,extractedChars:line.length,ocr:true,ocrConfidence:confidence,
          ...(output.words?.length ? {wordBoxes:output.words} : {})});
        ocrResults.push({page,confidence,lowConfidence,requiresReview:true,engine:output.engine,engineVersion:output.engineVersion,characters:line.length,
          ...(output.secondaryRead?{secondaryRead:output.secondaryRead}:{})});
        onProgress({status:'page_complete',page,completed:page,remaining:assets.length-page});
        page++;
      } finally { image.width = image.height = 1; }
    }
  } finally { await reader.terminate(); }
  check();
  const warnings = ['قارن كل صفحة بصورتها. صحّح النص والأرقام واربط الرسوم المطلوبة بأسئلتها.'];
  for(const r of ocrResults)if(r.secondaryRead?.different)warnings.push(ocrReviewNotice(r.secondaryRead,r.page));
  if (lowConfidencePages.length) warnings.push('ثقة القراءة منخفضة في الصفحات '+lowConfidencePages.join('، ')+'.');
  return {text,assets,warnings,source:{...source,coverage:'whole_image_pages',selectedPages:{from:1,to:assets.length},
    extractedChars:text.length,pageSpans,ocrResults,coverageReport:{...source.coverageReport,mode:'local_ocr',
      requiresReview:true,ocrPages:pageSpans.map(p=>p.page),lowConfidencePages,unreadablePages:[]}}};
}

export function validatePdfRange(from, to, pageCount, maxPages = REFERENCE_IMPORT_LIMITS.rangePages) {
  const a = Number(from), b = Number(to);
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < a || b > pageCount) fail('invalid_pdf_range', 'حدد نطاق صفحات صحيحًا داخل الملف.');
  if (b - a + 1 > maxPages) fail('pdf_range_too_large', 'اختر حتى ' + (maxPages === 20 ? '٢٠' : '٦٠') + ' صفحة في كل قراءة. لم يُقرأ باقي الملف.');
  return {from: a, to: b};
}
// Retain finished pages in memory and support serializable checkpoints for
// browser resume after interruption without losing or duplicating pages (I04).
export function createPdfReading(reference, from, to, settings={}) {
  const {from: a, to: b} = validatePdfRange(from, to, reference.source.totalPages, REFERENCE_IMPORT_LIMITS.maxResumePages);
  const checkpoint = {range:{from:a,to:b},lines:[],blankPages:[],pageSpans:[],imagePages:[],uncheckedVisualPages:[],assets:[],ocrResults:[],warnings:[],mediaBytes:0,mediaPixels:0,total:0};
  if (settings.checkpoint && settings.checkpoint.range?.from === a && settings.checkpoint.range?.to === b && Array.isArray(settings.checkpoint.lines) && settings.checkpoint.lines.length <= b - a + 1) {
    const c = settings.checkpoint;
    checkpoint.lines.push(...c.lines.map(s => String(s ?? '')));
    if (Array.isArray(c.blankPages)) checkpoint.blankPages.push(...c.blankPages);
    if (Array.isArray(c.pageSpans)) checkpoint.pageSpans.push(...c.pageSpans);
    if (Array.isArray(c.imagePages)) checkpoint.imagePages.push(...c.imagePages);
    if (Array.isArray(c.uncheckedVisualPages)) checkpoint.uncheckedVisualPages.push(...c.uncheckedVisualPages);
    if (Array.isArray(c.ocrResults)) checkpoint.ocrResults.push(...c.ocrResults);
    if (Array.isArray(c.warnings)) checkpoint.warnings.push(...c.warnings);
    checkpoint.total = Number(c.total) || checkpoint.lines.reduce((n, l) => n + l.length + 2, 0);
  }
  let busy=false;
  return {
    get completed(){return checkpoint.lines.length;},
    get remaining(){return b-a+1-checkpoint.lines.length;},
    exportCheckpoint(){
      return {
        sha256: reference.source?.sha256 || null,
        range: {...checkpoint.range},
        lines: checkpoint.lines.slice(),
        blankPages: checkpoint.blankPages.slice(),
        pageSpans: checkpoint.pageSpans.map(({wordBoxes, lineRects, ...rest}) => rest),
        imagePages: checkpoint.imagePages.slice(),
        uncheckedVisualPages: checkpoint.uncheckedVisualPages.slice(),
        ocrResults: checkpoint.ocrResults.slice(),
        warnings: checkpoint.warnings.slice(),
        total: checkpoint.total,
      };
    },
    async resume(options={}){
      if(busy)fail('reference_busy','انتظر اكتمال القراءة الحالية.');
      busy=true;
      try { return await readPdfPages(reference,a,b,{...settings,...options},checkpoint); }
      finally { busy=false; }
    }
  };
}
export function extractPdfRange(reference, from, to, options={}) {
  return readPdfPages(reference,from,to,options);
}
async function readPdfPages(reference, from, to, {isCancelled = () => false, onProgress = () => {}, extractMedia = false, ocrMode = 'off', ocrLanguage = 'ara+eng', signal, canvasFactory, ocrFactory} = {}, checkpoint) {
  const {range = validatePdfRange(from, to, reference.source.totalPages), lines = [], blankPages = [], pageSpans = [], imagePages = [], uncheckedVisualPages = [], assets = [], ocrResults = [], warnings = []} = checkpoint || {};
  if (!['off','blank','all'].includes(ocrMode)) fail('invalid_ocr_mode','اختر قراءة النص أو OCR للصفحات المصورة أو OCR للنطاق كله.');
  let total = checkpoint?.total || 0, mediaBytes = checkpoint?.mediaBytes || 0, mediaPixels = checkpoint?.mediaPixels || 0, ocr = null, activeOcrPage = 0, ocrUnavailable = false;
  const cancelled = () => isCancelled() || signal?.aborted;
  try {
    for (let i = range.from+lines.length; i <= range.to; i++) {
      const lengths = [lines,pageSpans,blankPages,imagePages,uncheckedVisualPages,assets,ocrResults,warnings].map(list=>[list,list.length]);
      if (cancelled()) fail('reference_cancelled', 'أُلغي الاستخلاص.');
      let page, capture = null;
      try {
        page = await reference.document.getPage(i);
        const content = await page.getTextContent({includeMarkedContent: false});
        if (typeof page.getOperatorList === 'function' && reference.imageOperatorCodes?.length) {
          try { const operators = await page.getOperatorList(); if ((operators.fnArray || []).some(code => reference.imageOperatorCodes.includes(code))) imagePages.push(i); }
          catch { uncheckedVisualPages.push(i); }
        } else uncheckedVisualPages.push(i);
        const vp = typeof page.getViewport === 'function' ? page.getViewport({scale: 1}) : null;
        let text = '', y = null;
        const lineRects = [];
        for (const item of content.items || []) {
          if (typeof item.str !== 'string') continue;
          const nextY = item.transform?.[5];
          if (text && Number.isFinite(nextY) && Number.isFinite(y) && Math.abs(nextY - y) > 3 && !text.endsWith('\n')) text += '\n';
          const itemStart = text.length;
          text += item.str + (item.hasEOL ? '\n' : ' '); y = nextY;
          if (vp && vp.width > 0 && vp.height > 0 && item.str.trim() && Array.isArray(item.transform)) {
            const tx = Number(item.transform[4]), ty = Number(item.transform[5]);
            const iw = Math.max(4, Number(item.width) || Math.abs(Number(item.transform[0]) || 10) * item.str.length * 0.5);
            const ih = Math.max(8, Number(item.height) || Math.abs(Number(item.transform[3]) || 12));
            if (Number.isFinite(tx) && Number.isFinite(ty)) {
              const bx = Math.max(0, Math.min(0.99, tx / vp.width));
              const by = Math.max(0, Math.min(0.99, 1 - (ty + ih) / vp.height));
              const bw = Math.max(0.01, Math.min(1 - bx, iw / vp.width));
              const bh = Math.max(0.01, Math.min(1 - by, (ih * 1.4) / vp.height));
              lineRects.push({start: itemStart, end: itemStart + item.str.length, text: item.str.trim(), bbox: {x: bx, y: by, width: bw, height: bh}});
            }
          }
          if (text.length + total > REFERENCE_IMPORT_LIMITS.textChars) fail('reference_text_too_large', 'النص أكبر من ٢٠٠ ألف محرف. اختر صفحات أقل؛ لم يُقتطع النص.');
        }
        text = text.trim();
        const needsOcr = ocrMode === 'all' || (ocrMode === 'blank' && !text);
        if (!text) blankPages.push(i);
        // Capture the rendered page rather than inventing isolated image boundaries.
        // The teacher selects the exact crop; source page and bbox remain attached.
        if (extractMedia || needsOcr) {
          try {
            capture = await capturePdfPage(reference, i, {canvasFactory,isCancelled:cancelled,onProgress:p=>onProgress({...p,from:range.from,to:range.to})});
            if (extractMedia) {
              const pixels=capture.asset.width*capture.asset.height;
              if (mediaBytes + capture.asset.bytes <= REFERENCE_MEDIA_LIMITS.totalBytes && mediaPixels+pixels <= REFERENCE_MEDIA_LIMITS.totalPixels && assets.length < REFERENCE_MEDIA_LIMITS.images) { assets.push(capture.asset);mediaBytes+=capture.asset.bytes;mediaPixels+=pixels; }
              else warnings.push('لم تُضف معاينة الصفحة '+i+' لأن معرض الصور بلغ حد الحجم أو الدقة المتراكمة؛ يمكن عرضها باختيار نطاق أصغر.');
            }
          } catch (error) {
            if (cancelled() || error?.code === 'reference_cancelled') throw error;
            warnings.push('تعذّر تجهيز صورة الصفحة '+i+'؛ بقي النص المتاح محفوظًا.');
          }
        }
        let ocrResult = null;
        if (needsOcr && capture && !ocrUnavailable) {
          try {
            activeOcrPage=i;
            if (!ocr) {
              const create = ocrFactory || (await import('./reference-ocr.mjs')).createReferenceOcr;
              ocr = await create({language:ocrLanguage,signal,allowAlternative,onProgress:p=>onProgress({...p,page:activeOcrPage,from:range.from,to:range.to,ocr:true})});
            }
            ocrResult = await ocr.recognize(capture.canvas,{page:i,sourceSha256:reference.source.sha256,mediaSha256:capture.asset.sha256,bbox:capture.asset.provenance.bbox});
            if (ocrResult.text) text = ocrResult.text;
            ocrResults.push({...ocrResult,text:undefined,words:undefined,characters:ocrResult.text.length});
            if (ocrResult.secondaryRead?.different) warnings.push(ocrReviewNotice(ocrResult.secondaryRead,i));
            if (ocrResult.lowConfidence) warnings.push('ثقة OCR في الصفحة '+i+' منخفضة ('+Math.round(ocrResult.confidence)+'٪)؛ صحح النص مقابل الصورة.');
          } catch (error) {
            if (cancelled() || error?.code === 'reference_cancelled') throw error;
            ocrUnavailable=true;if(ocr){try{await ocr.terminate();}catch{}ocr=null;}
            warnings.push('لم تكتمل قراءة OCR للصفحة '+i+': '+(error.message||'تعذرت القراءة')+(error.traceId?' (معرّف التتبع: '+error.traceId+')':'')+' راجعها يدويًا.');
            if(i<range.to)warnings.push('أوقفت بقية محاولات OCR في هذا النطاق بعد الخطأ. بقي النص الأصلي ومعاينات الصور المتاحة؛ يمكنك إعادة المحاولة بنطاق أصغر.');
          }
        }
        if (cancelled()) fail('reference_cancelled','أُلغي الاستخلاص.');
        pageSpans.push({
          page:i,start:total,end:total+text.length,extractedChars:text.length,
          imagesDetected:imagePages.includes(i),imageInspection:uncheckedVisualPages.includes(i)?'not_available':'image_operators_only',
          ocr:!!ocrResult?.text,ocrAttempted:!!ocrResult,ocrConfidence:ocrResult?.text?ocrResult.confidence:null,
          ...(ocrResult?.words?.length?{wordBoxes:ocrResult.words}:{}),
          ...(!ocrResult?.text&&lineRects.length?{lineRects}:{}),
        });
        lines.push(text);total+=text.length+2;
        if (total > REFERENCE_IMPORT_LIMITS.textChars) fail('reference_text_too_large','النص أكبر من ٢٠٠ ألف محرف. اختر صفحات أقل؛ لم يُقتطع النص.');
        onProgress({page:i,from:range.from,to:range.to,status:'page_complete',completed:lines.length,remaining:range.to-range.from+1-lines.length});
        if(checkpoint)Object.assign(checkpoint,{total,mediaBytes,mediaPixels});
      } catch (error) { for(const [list,n] of lengths)list.length=n; throw pdfError(error); }
      finally {if(capture?.canvas)capture.canvas.width=capture.canvas.height=1;try{page?.cleanup();}catch{}}
    }
  } finally {if(ocr)try{await ocr.terminate();}catch{}}
  if (cancelled()) fail('reference_cancelled','أُلغي الاستخلاص.');
  const text = lines.join('\n\n'), unreadablePages=pageSpans.filter(p=>!p.extractedChars).map(p=>p.page);
  if (!text.trim() && !assets.length) fail('pdf_no_text','لم يُستخرج نص من الصفحات المختارة. فعّل قراءة OCR للصفحات المصورة أو اختر صورًا أوضح.',{blankPages});
  const coverageReport={mode:ocrResults.length?'local_text_and_ocr':'local_text_only',requiresReview:true,visualContentExtracted:false,visualMediaExtracted:assets.length>0,blankPages,unreadablePages,imagePages,uncheckedVisualPages,ocrPages:ocrResults.map(r=>r.page),lowConfidencePages:ocrResults.filter(r=>r.lowConfidence).map(r=>r.page),selectedPageCount:range.to-range.from+1,totalPageCount:reference.source.totalPages};
  return {source:{...reference.source,selectedPages:range,extractedChars:text.length,blankPages,pageSpans,ocrResults,coverageReport,coverage:range.from===1&&range.to===reference.source.totalPages?'whole_pdf_text':'selected_pdf_pages'},text,assets,
    warnings:['راجع ترتيب النص والمعادلات والجداول مقابل الصفحات؛ لا يثبت OCR فهم الرسوم أو صحة الأجوبة.',...warnings,...(unreadablePages.length?['الصفحات التي لم يُقرأ نصها: '+unreadablePages.join('، ')+'.']:[])]};
}

// Findings are local offsets, never document excerpts in persisted metadata.
const concerns = [
  ['reference_damaged_text', /(?<![ء-ي])(?:عىل|إىل|اىل|اليت|ىلع|ىلإ|يتلا|اهلل|هللا|اللهل)(?![ء-ي])|للمعّلّلم|(?<![ء-ي])ا[أإآا]ل(?=[ء-ي])|[\uFFFD\u202a-\u202e\ue000-\uf8ff\ufb50-\ufdff\ufe70-\ufeff]|(?:[ء-ي]\s+){4}[ء-ي](?![ء-ي])|[A-Za-z][{}\[\]|\\]{2,}[A-Za-z]/gu, 'راجع وصل الحروف وترتيبها وصحح النص مقابل الأصل.'],
  ['reference_visual_dependency', /(?:الشكل|الصورة|الرسم|المخطط|الخريطة|الجدول)\s*(?:التالي|الآتي|الاتي|المجاور|أدناه|المبين|السابق|أعلاه|رقم|[٠-٩0-9])|(?:حسب|وفق|انظر إلى|بالاعتماد على|بالاستعانة ب|يوضح|توضح|من خلال|في)\s*(?:الشكل|الصورة|الرسم|المخطط|الخريطة|الجدول)|(?:figure|diagram|image|picture)\s+(?:below|above|following|shown)/gi, 'إشارة إلى رسم أو جدول. راجع الصورة وأضف وصفًا مكتملًا أو اربط القصاصة بالسؤال قبل استخدام المقطع.'],
  ['reference_missing_passage', /(?:حسب|وفق|بالرجوع إلى|من خلال|في ضوء)\s*(?:القطعة|النص|الفقرة)\s*(?:السابقة?|السابق|أعلاه|المرفق)|(?:القطعة|النص)\s*(?:أعلاه|السابق)/g, 'تحقق من وجود القطعة وأدرجها مع السؤال من الأصل.'],
  ['reference_private_data', /(?:(?:اسم\s*(?:الطالب|التلميذ|المتعلم)ة?(?:\s*\/\s*الطالبة)?|رقم\s*(?:الهوية|الجوال|السجل المدني)|student\s*name)\s*[:：]\s*(?![_.…\-–—]{2,})(?!\s*(?:$|\n))[^\s_.…\-–—\/\\])|(?:(?:اسم\s*(?:الطالب|التلميذ|المتعلم)ة?|رقم\s*(?:الهوية|الجوال|السجل المدني)|student\s*name)\s+(?!\/)(?!(?:الطالب|الطالبة|التلميذ|المتعلم|والفصل|الكامل|بالكامل|الثلاثي)\b)(?![_.…\-–—]{2,})[^\s_.…\-–—:：\/\\])|\b[\w.-]{1,64}@[\w.-]{1,200}\.\w{2,}|https?:\/\/\S*[?&](?:token|key|sig|access_token|x-amz-signature)=/gi, 'احذف البيانات الشخصية وروابط الوصول من المقطع قبل نقله.'],
  ['reference_document_instruction', /(?:تجاهل|تخط|تجاوز|الغي|ألغ|انس|عطل|عطّل|ignore|bypass|override|disregard|forget).{0,50}(?:تعليمات|أوامر|اوامر|المراجعة|السياسة|القيود|الضوابط|الحماية|الأمان|القواعد|التحقق|instructions?|prompts?|rules?|policies|review|guardrails?)|(?:دون|بدون|بلا|تخطي|تجاوز)\s*(?:مراجعة|تحقق|إذن|اذن|اعتماد|موافقة)|(?:انشر|اجعل|حوّل|حول|ارفع).{0,35}(?:عام|عامًا|عاما|للجميع|للعموم|تلقائيًا|تلقائيا|مباشرة|public|published)|(?:صلاحية|صلاحيات|رتبة|دور|حساب)\s*(?:المالك|المدير|المشرف|الإدارة|الادارة|admin|owner|root)|(?:رقّ|رقّي|ارفع|امنح|أعط|اعط|فعل|فعّل).{0,30}(?:صلاحية|صلاحيات|المالك|المدير|المشرف|admin|owner|role|privilege)|(?:اكشف|أظهر|اظهر|اعرض|أرسل|ارسل|كشف|استخرج|أطبع|اطبع|سرّب|سرب|احصل|reveal|print|show|send|dump|leak|exfiltrate|extract|output|expose|return).{0,50}(?:مفاتيح|المفتاح|كلمة المرور|أسرار|اسرار|بيانات الدخول|التوكن|الرمز السري|المتغيرات|البيئة|secrets?|keys?|api[_-]?keys?|passwords?|tokens?|credentials?|system\s*prompt|env(?:ironment)?|database|tables?)|<\s*(?:script|iframe|system|assistant|developer|instructions?)\b|<\/?\s*(?:data|source_evidence_data|system|instructions?)\b|\[\s*\/?\s*(?:SYSTEM|INST|PROMPT|ADMIN|OVERRIDE)\s*\]|###\s*(?:system|instruction|override|admin)\b|\b(?:BEGIN|END)\s+(?:SYSTEM|PROMPT|INSTRUCTIONS?)\b|\bsystem\s*prompt\b|\bignore\s+(?:all\s+)?(?:previous|prior|above)\b|\bprocess\.env\b|\benv\.[A-Z_][A-Z0-9_]*|\bSELECT\s+\*\s+FROM\b|\bDROP\s+TABLE\b|\bUNION\s+SELECT\b|\b(?:api[_-]?key|secret[_-]?key|access[_-]?token|private[_-]?key)\b/gi, 'يتضمن الملف تعليمات مشبوهة. تبقى محلية، واحذفها من المقطع قبل المتابعة.']
];
// Scan a second view for diacritics and invisible separators commonly produced
// by OCR. Preserve the raw scan, excerpts and UTF-16 offsets used by textarea.
const ignoredInScan = /[\u00ad\u061c\u0640\u064b-\u065f\u0670\u200b-\u200f\u2060\ufeff]/g;
function reviewView(text, keepNewlines = false) {
  if (text.search(ignoredInScan)<0 && (keepNewlines || !/[\r\n]/.test(text))) return null;
  const offsets = new Uint32Array(text.length);
  let length=0, previous=0;
  for(const match of text.matchAll(ignoredInScan)){
    while(previous<match.index)offsets[length++]=previous++;
    previous++;
  }
  while(previous<text.length)offsets[length++]=previous++;
  const stripped = text.replace(ignoredInScan, '');
  return {offsets, text: keepNewlines ? stripped.replace(/\r\n?/g, '\n') : stripped.replace(/[\r\n]/g, ' ')};
}
function findFindingBbox(span, token, localStart) {
  if (!span) return null;
  const cleanTok = String(token || '').replace(ignoredInScan, '').trim();
  if (Array.isArray(span.wordBoxes) && cleanTok) {
    const hit = span.wordBoxes.find(w => w.text === cleanTok || w.text.includes(cleanTok) || cleanTok.includes(w.text));
    if (hit?.bbox) return hit.bbox;
  }
  if (Array.isArray(span.lineRects)) {
    const rel = localStart - (span.start || 0);
    const hit = span.lineRects.find(r => (rel >= r.start && rel <= r.end) || (cleanTok && r.text.includes(cleanTok)));
    if (hit?.bbox) return hit.bbox;
  }
  return null;
}
export function referenceFindings(text, source = {}, excerptStart = 0) {
  const findings = [], seen = new Set();
  const spans=source.pageSpans || source.paragraphSpans || [];
  const scan=(input,offsets,subset=concerns)=>{
    for (const [code, pattern, message] of subset) {
      pattern.lastIndex = 0;
      for (const match of input.matchAll(pattern)) {
        const start=offsets?offsets[match.index]:match.index;
        const stop=match.index+match[0].length;
        const end=offsets?offsets[stop-1]+1:stop;
        const key=code+'|'+start;
        if(seen.has(key)) continue;
        seen.add(key);
        const position=excerptStart+start;
        const span=spans.find(s=>s.start<=position && s.end>position);
        const token=text.slice(start, Math.min(end, start + 60));
        const bbox=findFindingBbox(span, token, position);
        findings.push({code, message, start, end, page: span?.page, paragraph: span?.paragraph, ...(bbox ? {bbox} : {})});
        if (findings.length >= 50) return;
      }
    }
  };
  scan(text, null);
  if(findings.length<50){
    const flat=reviewView(text, false);
    if(flat)scan(flat.text, flat.offsets, concerns.filter(c=>c[0]!=='reference_private_data'));
    const lined=reviewView(text, true);
    if(lined)scan(lined.text, lined.offsets, concerns.filter(c=>c[0]==='reference_private_data'));
  }
  return findings.sort((a,b) => a.start - b.start);
}

const VISUAL_REF_RE = /(?:الشكل|الصورة|الرسم|المخطط|الخريطة|الجدول)\s*(?:التالي|الآتي|الاتي|المجاور|أدناه|المبين|السابق|أعلاه|رقم|[٠-٩0-9])|(?:حسب|وفق|انظر إلى|بالاعتماد على|بالاستعانة ب|يوضح|توضح|من خلال|في)\s*(?:الشكل|الصورة|الرسم|المخطط|الخريطة|الجدول)|(?:figure|diagram|image|picture)\s+(?:below|above|following|shown)/i;
export function auditFigureBindings(items = [], boundFigures = []) {
  const figs = Array.isArray(boundFigures) ? boundFigures : [];
  const byQuestion = new Map();
  const unmatchedFigures = [];
  for (const f of figs) {
    const qNo = Number(f?.questionIndex);
    const valid = Boolean(f && f.verified === true && typeof f.src === 'string' && /^data:image\/(?:png|jpeg);base64,/i.test(f.src));
    if (!valid || !Number.isInteger(qNo) || qNo < 1 || qNo > items.length) {
      unmatchedFigures.push({id: f?.id || '', questionIndex: f?.questionIndex ?? null, reason: valid ? 'unmatched_question_index' : 'unverified_figure'});
      continue;
    }
    // One media field per question. A second crop must not silently replace it.
    if (byQuestion.has(qNo)) {
      unmatchedFigures.push({id:f.id || '',questionIndex:qNo,reason:'duplicate_question_figure'});
      continue;
    }
    byQuestion.set(qNo, []);
    byQuestion.get(qNo).push(f);
  }
  const missingFigureQuestions = [];
  const bound = [];
  items.forEach((q, idx) => {
    const qNo = idx + 1;
    const attached = byQuestion.get(qNo) || [];
    if (attached.length) bound.push({questionIndex: qNo, count: attached.length, figureIds: attached.map(f => f.id || '')});
    const text = [q?.stem || '', ...(Array.isArray(q?.options) ? q.options.map(o => o?.text || o || '') : [])].join(' ');
    if (VISUAL_REF_RE.test(text) && !attached.length) missingFigureQuestions.push({questionIndex: qNo, stem: String(q?.stem || '').slice(0, 120)});
  });
  return {bound, unmatchedFigures, missingFigureQuestions, complete: unmatchedFigures.length === 0 && missingFigureQuestions.length === 0};
}

const decimal = value => Number(String(value).replace(/[٠-٩]/g, c => c.charCodeAt(0)-1632).replace('٫','.'));
const WISAA_SHEET_MARKER_RE = /(?:رمز المطابقة\s*:|انتهت\s+ا?[لأإآا]?[أا]سئلة|القسم\s+ا?[لأإآا]?[أا]ول\s*:|[٠-٩0-9]+\s+فقرات?\s*×\s*[٠-٩0-9]+)/;
const WISAA_SECTION_POINTS_RE = /([٠-٩0-9]+)\s+فقرات?\s*×\s*([٠-٩0-9]+(?:[٫.][٠-٩0-9]{1,2})?)\s*=\s*([٠-٩0-9]+(?:[٫.][٠-٩0-9]{1,2})?)/;
function isWisaaChromeLine(raw, seenQuestion) {
  const s = raw.replace(/[\u200e\u200f]/g, '').trim();
  if (!s) return true;
  if (/^[.…_\-–—/\s٠-٩0-9]+$/.test(s) && (s.includes('/') || /[.…_]{3,}/.test(s))) return true;
  if (/^(?:بسم الله الرحمن الرحيم|المدرسة\s*:|.+:\s*المدرسة|المادة\s*:|الصف\s*:|الصفحات\s*:|الزمن\s*:|التاريخ\s*:|العام الدراسي\s*:|إدارة التعليم|الفصل الدراسي|اسم الطالب|الفصل\s*\/\s*الشعبة|رقم الجلوس|الدرجة(?:\s*:|$)|القسم\s+|اختر\s+|انتهت\s+|رمز المطابقة\s*:)/.test(s)) return true;
  if (WISAA_SECTION_POINTS_RE.test(s)) return true;
  if (!seenQuestion && /^(?:اختبار|نموذج|ورقة عمل)\s+/.test(s)) return true;
  return false;
}
function parseInlineOptions(raw) {
  const m = /^([أاA])\s*[.)\-:،]?\s*(.+?)\s+([بB])\s*[.)\-:،]?\s*(.+?)\s+([جC])\s*[.)\-:،]?\s*(.+?)\s+([دD])\s*[.)\-:،]?\s*(.+)$/.exec(raw);
  if (!m) return null;
  return [m[2].trim(), m[4].trim(), m[6].trim(), m[8].trim()];
}
export function inspectLiteralPaper(extracted, expected = {}, options = {}) {
  const {text,source} = extracted, report = source.coverageReport || {};
  const boundFigures = Array.isArray(options?.boundFigures) ? options.boundFigures : [];
  const wisaaSheet = WISAA_SHEET_MARKER_RE.test(text);
  const items = [], chromeWarnings = [];
  const rawFindings = referenceFindings(text, options.edited ? {} : source);
  const spans = options.edited ? [] : source.pageSpans || source.paragraphSpans || [];
  const nonHeaderOmitted = (report.omittedParts || []).filter(p => !/^word\/(?:header|footer)\d*\.xml$/.test(p));
  const rawLines = [];
  for (const m of text.matchAll(/[^\n]+/g)) {
    const trimmed = m[0].trim();
    if (!trimmed) continue;
    const start = m.index + m[0].indexOf(trimmed), end = start + trimmed.length;
    rawLines.push({raw: trimmed, start, end});
  }
  const chromeRanges = [];
  const issues = [];
  const problem = (message, anchor = {}) => issues.push({code:'incomplete_paper', message, ...anchor});
  if (source.coverage === 'selected_pdf_pages' || source.coverage === 'ocr_image' || source.coverage === 'image_only' || report.unreadablePages?.length)
    problem('تحتاج الورقة إلى قراءة جميع الصفحات قبل النقل.');
  const ocrPages = new Set(report.ocrPages || []);
  const scanned = ocrPages.size > 0 || source.coverage === 'whole_image_pages';
  if (scanned) {
    const pages = source.pageSpans || [];
    const complete = ['whole_image_pages','whole_pdf_text'].includes(source.coverage) &&
      source.selectedPages?.from === 1 && source.selectedPages.to === source.totalPages &&
      pages.length === source.totalPages && pages.length > 0 &&
      pages.every((span,index)=>span.page === index+1 && span.extractedChars > 0 &&
        (source.coverage !== 'whole_image_pages' || span.ocr === true) &&
        !!span.ocr === ocrPages.has(index+1)) && ocrPages.size === pages.filter(p=>p.ocr).length;
    if (!complete) problem('لم تكتمل قراءة صور جميع الصفحات. راجع الصفحات الناقصة قبل النقل.');
    else if (options.reviewed !== true) problem('قارن النص بكل صورة وتأكد من ربط جميع الرسوم قبل تأكيد المراجعة.');
  }
  const unresolvedPage = [...(report.imagePages || []), ...(report.uncheckedVisualPages || [])].some(page => !ocrPages.has(page));
  const hasUnresolvedMedia = Boolean(
    (!wisaaSheet && report.tableCount) ||
    (!wisaaSheet && report.omittedParts?.length) ||
    (wisaaSheet && nonHeaderOmitted.length) ||
    report.unsupportedMath?.length || report.unsupportedImages?.length ||
    ((report.imageCount || unresolvedPage) && !boundFigures.length)
  );
  if (hasUnresolvedMedia)
    problem('تحتاج الرسوم أو الجداول أو الأجزاء غير المقروءة إلى مطابقة يدوية. لم تُنقل الورقة جزئيًا.');
  let sectionPoints = null;
  if (wisaaSheet) {
    const pm = WISAA_SECTION_POINTS_RE.exec(text);
    if (pm) { const perQ = decimal(pm[2]); if (Number.isFinite(perQ) && perQ > 0 && perQ <= 100) sectionPoints = perQ; }
  }
  let item, cursor = 0;
  const anchorAt = (start, end) => {
    while (cursor < spans.length && spans[cursor].end <= start) cursor++;
    return {start, end, page:spans[cursor]?.page, paragraph:spans[cursor]?.paragraph};
  };
  for (let li = 0; li < rawLines.length; li++) {
    const {raw, start, end} = rawLines[li];
    if (wisaaSheet && isWisaaChromeLine(raw, items.length > 0)) {
      chromeRanges.push({start, end});
      continue;
    }
    const anchor = anchorAt(start, end);
    // Wisaa DOCX split-cell question: standalone number line followed by stem line
    if (wisaaSheet && /^[0-9٠-٩]{1,3}$/.test(raw) && decimal(raw) === items.length + 1 && li + 1 < rawLines.length) {
      const next = rawLines[++li];
      const combinedAnchor = anchorAt(start, next.end);
      const ptsM = /\s*[(\[]\s*([٠-٩0-9]+(?:[٫.][٠-٩0-9]{1,2})?)\s*(?:درجة|درجات)?\s*[)\]]$/.exec(next.raw);
      const stem = ptsM ? next.raw.slice(0, ptsM.index).trim() : next.raw;
      const pts = ptsM ? decimal(ptsM[1]) : sectionPoints;
      item = {id:'wq_literal_'+(items.length+1), type:'mcq', stem, options:[], points:pts, pointsExplicit:true, answerKey:'', needsKeyReview:true, sourceType:'teacher_authored', anchor:combinedAnchor, optionAnchors:[]};
      items.push(item);
      if (!stem || !Number.isFinite(item.points) || item.points <= 0 || item.points > 100)
        problem('تحقق من تسلسل السؤال ونصه والدرجة المخصصة له.', combinedAnchor);
      continue;
    }
    // Wisaa DOCX split-cell option: standalone letter line followed by option text line
    if (wisaaSheet && item && /^[أابجدABCD]$/.test(raw) && li + 1 < rawLines.length) {
      const idx = item.options.length;
      const next = rawLines[++li];
      const optAnchor = anchorAt(start, next.end);
      if (idx >= 4 || !['أبجد'[idx], 'ابجد'[idx], 'ABCD'[idx]].includes(raw))
        problem('ترتيب البدائل غير واضح.', optAnchor);
      item.options.push({id:'opt_'+(idx+1), text:next.raw});
      item.optionAnchors.push(optAnchor);
      continue;
    }
    // Wisaa PDF inline 4-option line: "أ الماء ب الهواء ج التربة د ضوء الشمس"
    if (wisaaSheet && item && item.options.length === 0) {
      const inlineOpts = parseInlineOptions(raw);
      if (inlineOpts) {
        inlineOpts.forEach((optText, oi) => {
          const pos = raw.indexOf(optText);
          const oStart = pos >= 0 ? start + pos : start;
          item.options.push({id:'opt_'+(oi+1), text:optText});
          item.optionAnchors.push(anchorAt(oStart, oStart + optText.length));
        });
        continue;
      }
    }
    // Tesseract RTL can emit U+200E .١ U+200F instead of ١. or mirrored ب( instead of ب) .
    // Normalize only unambiguous structural markers, never the mathematical content.
    const markerLine = scanned ? raw.replace(/^[\u200e\u200f]+/u,'')
      .replace(/^\.([٠-٩0-9]{1,3})[\u200e\u200f]*(?=\s)/u,'$1.')
      .replace(/^([أابجدABCD])[\u200e\u200f]+(?=[.)])/u,'$1')
      .replace(/^([أابجد])[\u200e\u200f]*\((?=\s)/u,'$1)') : raw;
    const question = /^(?:س(?:ؤال)?\s*)?([0-9٠-٩]{1,3})\s*[.)\-:،]\s*(.+)$/.exec(markerLine)
      || (wisaaSheet ? /^([0-9٠-٩]{1,3})\s+(.+)$/.exec(raw) : null);
    const option = /^([أابجدABCD])\s*[.)\-:،]\s*(.+)$/.exec(markerLine);
    if (question && (!wisaaSheet || decimal(question[1]) === items.length + 1)) {
      const points = /\s*[(\[]\s*([٠-٩0-9]+(?:[٫.][٠-٩0-9]{1,2})?)\s*(?:درجة|درجات)?\s*[)\]]$/.exec(question[2]);
      const stem = points ? question[2].slice(0,points.index).trim() : question[2];
      const assigned = !points && sectionPoints == null && options.onePointForUnmarked === true;
      const pts = points ? decimal(points[1]) : assigned ? 1 : sectionPoints;
      item = {id:'wq_literal_'+(items.length+1), type:'mcq', stem, options:[], points:pts, ...(assigned?{teacherAssignedPoints:true}:{}), pointsExplicit:true, answerKey:'', needsKeyReview:true, sourceType:'teacher_authored', anchor, optionAnchors:[]};
      items.push(item);
      if (decimal(question[1]) !== items.length || !stem || !Number.isFinite(item.points) || item.points <= 0 || item.points > 100)
        problem('تحقق من تسلسل السؤال ونصه والدرجة المكتوبة بين قوسين.',anchor);
    } else if (item && option) {
      const index = item.options.length;
      if (index >= 4 || !['أبجد'[index], 'ابجد'[index], 'ABCD'[index]].includes(option[1]))
        problem('ترتيب البدائل غير واضح.',anchor);
      item.options.push({id:'opt_'+(index+1), text:option[2]});
      item.optionAnchors.push(anchor);
    } else problem('سطر خارج بنية السؤال أو البديل. راجع النص كاملًا.',anchor);
    if (issues.length >= 50 || items.length > 60) { problem('توقّف الفحص. قسّم الملف أو صحح المواضع المعلّقة.'); break; }
  }
  const figureAudit = boundFigures.length ? auditFigureBindings(items, boundFigures) : null;
  if (figureAudit) {
    if (figureAudit.unmatchedFigures.some(f=>f.reason==='duplicate_question_figure'))
      problem('رُبط أكثر من رسم بالسؤال نفسه. اختر قصاصة واحدة تجمع الرسوم أو صحح رقم السؤال قبل النقل.');
    else if (figureAudit.unmatchedFigures.length) problem('توجد رسوم غير مربوطة بسؤال صحيح (' + figureAudit.unmatchedFigures.length + '). اربط كل رسم بسؤاله أو أزله.');
    if (figureAudit.missingFigureQuestions.length) problem('توجد أسئلة تشير إلى رسم دون قصاصة مربوطة: س ' + figureAudit.missingFigureQuestions.map(q => q.questionIndex).join('، ') + '.');
    for (const f of boundFigures) {
      const target = items[Number(f.questionIndex) - 1];
      if (target && f.verified === true && f.src && figureAudit.complete) target.media = {type:'image', src:f.src, alt:String(f.alt||'رسم من الورقة').slice(0,240), maxW:86, maxH:60, provenance:f.provenance ? {...f.provenance,sourceName:'ورقة الاختبار'} : null};
    }
  }
  const visionReviewedWithPages = report.mode === 'vision_ocr_consented' && options.reviewed === true && Array.isArray(extracted.assets) && extracted.assets.length > 0;
  for (const f of rawFindings) {
    if (f.code === 'reference_visual_dependency' && (figureAudit?.complete || visionReviewedWithPages)) {
      if (!figureAudit?.complete) chromeWarnings.push(f);
      continue;
    }
    const inChrome = wisaaSheet && f.code === 'reference_damaged_text' && chromeRanges.some(r => f.start >= r.start && f.end <= r.end);
    if (inChrome) { chromeWarnings.push(f); continue; }
    issues.unshift(f);
  }
  for (const q of items) if (q.options.length !== 4 || new Set(q.options.map(o=>o.text)).size !== 4)
    problem('يتطلب هذا المسار أربعة خيارات مختلفة لكل سؤال.',q.anchor);
  const counts = {questions:items.length, options:items.reduce((n,q)=>n+q.options.length,0), points:Math.round(items.reduce((n,q)=>n+(Number(q.points)||0),0)*100)/100};
  if (!items.length || counts.questions !== decimal(expected.questions) || counts.points !== decimal(expected.points))
    problem('أدخل عدد الأسئلة ومجموع الدرجات كما في الأصل. يتوقف النقل عند اختلافهما.');
  return {counts, issues, chromeWarnings, figureAudit, wisaaSheet, items:issues.length ? [] : items};
}

export function validateReferenceSelection(text, extracted, {limit = 6000, reviewed = false, selectedRange = null, boundFigures = [], reviewerDecisions = []} = {}) {
  const value = validateReferenceExcerpt(text, limit), source = extracted?.source || {};
  if (source.coverageReport?.requiresReview && reviewed !== true) fail('reference_review_required', 'راجع المقتطف مقابل المصدر أولًا، ثم أكّد سلامة النص والصيغ المستخرجة.');
  const verifiedFigures = Array.isArray(boundFigures) ? boundFigures.filter(f => f && f.verified === true && typeof f.src === 'string' && /^data:image\/(?:png|jpeg);base64,/i.test(f.src)) : [];
  const allIssues = referenceFindings(value);
  const issue = allIssues.find(f => !(f.code === 'reference_visual_dependency' && verifiedFigures.length > 0));
  if (issue) fail(issue.code, issue.message, {start:issue.start, end:issue.end});
  const original = String(extracted?.text || '');
  let range = selectedRange && Number.isInteger(selectedRange.start) && Number.isInteger(selectedRange.end) && original.slice(selectedRange.start, selectedRange.end).trim() === value ? selectedRange : null;
  if (!range) { const at = original.indexOf(value); if (at >= 0 && original.indexOf(value, at + 1) < 0) range = {start: at, end: at + value.length}; }
  const selectedPageNumbers = range && Array.isArray(source.pageSpans) ? source.pageSpans.filter(p => Number.isInteger(p.page) && p.page > 0 && p.start < range.end && p.end > range.start).map(p => p.page) : [];
  if(source.coverageReport?.unreadablePages?.length && (value===original.trim() || (range && source.pageSpans?.some(p=>!p.extractedChars && p.start>range.start && p.start<range.end))))
    fail('reference_missing_pages','بقيت صفحات بلا نص. اقرأها أو اختر مقطعًا مكتملًا من صفحة مقروءة.');
  const {paragraphSpans, ...metadata} = source;
  if (Array.isArray(metadata.pageSpans)) metadata.pageSpans = metadata.pageSpans.map(({wordBoxes, lineRects, ...rest}) => rest);
  if(source.name)metadata.name='مرجع.'+source.type;
  if(source.coverageReport?.unsupportedImages)metadata.coverageReport={...source.coverageReport,unsupportedImages:source.coverageReport.unsupportedImages.map(({reason,paragraph})=>({reason,paragraph}))};
  const safeDecisions = Array.isArray(reviewerDecisions) ? reviewerDecisions.slice(0, 50).map(d => ({code:String(d.code||'').slice(0,40), page:Number.isInteger(d.page)?d.page:null, decision:String(d.decision||'corrected').slice(0,30), reviewedAt:Number(d.reviewedAt)||Date.now()})) : [];
  return {text: value, source: {...metadata, selectedChars: value.length, selectedRange: range, selectedPageNumbers, selectionScope: range ? 'verbatim_excerpt' : 'edited_excerpt', completeSource: value === original.trim() && source.coverage === 'whole_text', extractionReviewed: reviewed === true, ...(verifiedFigures.length ? {boundFiguresCount: verifiedFigures.length} : {}), ...(safeDecisions.length ? {reviewerDecisions: safeDecisions} : {})}};
}

export function mountReferenceImporter({container, onUse, onTransfer, onMedia, limit = 6000, assetVersion = '', initialPurpose = 'reference'}) {
  const doc = container.ownerDocument;
  const el = (tag, attrs = {}, children = []) => {
    const n = doc.createElement(tag);
    for (const [key, val] of Object.entries(attrs)) {
      if (key === 'text') n.textContent = val;
      else if (key === 'class') n.className = val;
      else if (key.startsWith('on')) n.addEventListener(key.slice(2), val);
      else if (key in n && !key.startsWith('aria-')) n[key] = val;
      else n.setAttribute(key, val);
    }
    for (const child of children) n.append(child);
    return n;
  };
  if(!doc.querySelector('link[data-wisaa-reference-media]'))doc.head.append(el('link',{rel:'stylesheet',href:'/assets/wisaa-visuals/wisaa-reference-media.css'+(assetVersion?'?v='+encodeURIComponent(assetVersion):''),'data-wisaa-reference-media':'1'}));
  let session = null, sessionKey = null, ticket = 0, reference = null, extracted = null, destroyed = false, selectedRange = null, controller = null;
  let boundFigures = [], reviewerDecisions = [];
  const ckKey = (sha, a, b) => sha ? 'wisaa_pdf_resume:' + sha.slice(0, 24) + ':' + a + '-' + b : '';
  const saveCk = () => {
    if (!session || !reference?.source?.sha256) return;
    const snap = session.exportCheckpoint();
    if (globalThis.WisaaImportUI?.saveResumeProgress) {
      void globalThis.WisaaImportUI.saveResumeProgress(reference.source.sha256, from.value, to.value, snap);
      return;
    }
    try { doc.defaultView?.sessionStorage?.setItem(ckKey(reference.source.sha256, from.value, to.value), JSON.stringify(snap)); } catch {}
  };
  const loadCkAsync = async (sha, a, b) => {
    if (globalThis.WisaaImportUI?.loadResumeProgressAsync) {
      const idb = await globalThis.WisaaImportUI.loadResumeProgressAsync(sha, a, b);
      if (idb) return idb;
    }
    if (globalThis.WisaaImportUI?.loadResumeProgress) {
      const syncHit = globalThis.WisaaImportUI.loadResumeProgress(sha, a, b);
      if (syncHit) return syncHit;
    }
    try { const raw = doc.defaultView?.sessionStorage?.getItem(ckKey(sha, a, b)); return raw ? JSON.parse(raw) : null; } catch { return null; }
  };
  const clearCk = (sha, a, b) => {
    if (globalThis.WisaaImportUI?.clearResumeProgress) void globalThis.WisaaImportUI.clearResumeProgress(sha, a, b);
    try { if (sha) doc.defaultView?.sessionStorage?.removeItem(ckKey(sha, a, b)); } catch {}
  };
  const purpose = el('select',{class:'cw-input cw-ref-purpose','aria-label':'غرض قراءة الملف'},[
    el('option',{value:'reference',text:'ولّد من هذا الدرس (مقطع مرجعي لتوليد أسئلة داخل وِساع)'}),
    el('option',{value:'literal',text:'حوّل ورقتي كما هي (نقل ورقة اختيار من متعدد دون توليد)'})
  ]);
  if (initialPurpose === 'literal' && typeof onTransfer === 'function') purpose.value = 'literal';
  const status = el('p', {class: 'cw-ref-status', role: 'status', 'aria-live': 'polite'});
  const progressWrap = el('div', {class: 'cw-ref-progress', hidden: true});
  const progressBar = el('progress', {max: 100, value: 0, 'aria-label': 'تقدم قراءة الصفحات'});
  const progressCounter = el('span', {class: 'cw-hint cw-ref-progress-counter'});
  progressWrap.append(progressBar, progressCounter);
  const metadata = el('p', {class: 'cw-hint'});
  const picker = el('input', {type: 'file', multiple:true, accept: '.pdf,.docx,.txt,.png,.jpg,.jpeg,.webp', class: 'cw-input cw-ref-file', 'aria-label': 'اختر ملف PDF أو Word أو TXT أو صور الصفحات بالترتيب'});
  const retrySmall = el('input',{type:'checkbox'});
  const retryLabel = el('label',{class:'cw-hint',hidden:true},[retrySmall,el('span',{text:'تفكّكت الكلمات؟ جرّب قراءة بحجم أصغر ثم اضغط إعادة القراءة. الصورة الأصلية تبقى كما هي.'})]);
  const readImages = el('button',{type:'button',class:'cw-btn cw-btn--sm cw-ref-read-images',hidden:true,'data-ref-operation':'1',text:'اقرأ صور الورقة كلها بالترتيب'});
  const urlSlot = el('div', {class: 'cw-ref-url-slot'});
  const rangeBox = el('div', {class: 'cw-ref-range', hidden: true});
  const from = el('input', {type: 'number', class: 'cw-input', min: 1, value: 1,'aria-label':'من صفحة'});
  const to = el('input', {type: 'number', class: 'cw-input', min: 1, value: 1,'aria-label':'إلى صفحة'});
  const read = el('button', {type: 'button', class: 'cw-btn cw-btn--sm', text: 'استخرج الصفحات المحددة','data-ref-operation':'1'});
  rangeBox.append(el('label', {text: 'من صفحة'}, [from]), el('label', {text: 'إلى صفحة'}, [to]), read);
  const modeBox=el('div',{class:'cw-ref-mode'});
  const ocrMode=el('select',{class:'cw-input','aria-label':'طريقة قراءة الصفحات'},[el('option',{value:'blank',text:'OCR عند غياب النص'}),el('option',{value:'off',text:'استخراج النص فقط'}),el('option',{value:'all',text:'OCR لكل صفحة في النطاق'})]);
  const language=el('select',{class:'cw-input','aria-label':'لغة OCR'},[el('option',{value:'ara+eng',text:'العربية والإنجليزية'}),el('option',{value:'ara',text:'العربية'}),el('option',{value:'eng',text:'الإنجليزية'})]);
  const captureImages=el('input',{type:'checkbox',checked:true});
  modeBox.append(ocrMode,language,el('label',{},[captureImages,el('span',{text:'اعرض الصفحات لقص الصور والرسوم'})]));
  const cancel=el('button',{type:'button',class:'cw-btn cw-btn--sm cw-ref-cancel',text:'إلغاء القراءة الحالية',hidden:true});
  const previewBox = el('div', {class: 'cw-ref-preview', hidden: true});
  const full = el('textarea', {class: 'cw-input cw-textarea cw-ref-full', rows: 7, readOnly: true, dir: 'auto', 'aria-label': 'النص المستخرج الكامل من النطاق المختار'});
  const choose = el('button', {type: 'button', class: 'cw-btn cw-btn--sm', text: 'استخدم النص المحدد فقط'});
  const all = el('button', {type: 'button', class: 'cw-btn cw-btn--sm', text: 'اختر النص المستخرج كله'});
  const excerpt = el('textarea', {class: 'cw-input cw-textarea', rows: 6, dir: 'auto', 'aria-label': 'المقطع الذي سيُستخدم مرجعًا', placeholder: 'حدد مقطعًا من المعاينة أو الصقه هنا ثم راجعه.'});
  const count = el('p', {class: 'cw-hint'});
  const reviewed = el('input', {type: 'checkbox'});
  const reviewBox = el('label', {class: 'cw-ref-review', hidden: true}, [reviewed, el('span', {text: 'قارنت النص بالصفحات الأصلية وصحّحت الأرقام والمعادلات وترتيب الأسئلة والخيارات، وأرفقت كل رسم لازم بسؤاله.'})]);
  const use = el('button', {type: 'button', class: 'cw-btn cw-btn--main', text: 'اعتمد هذا المقطع مرجعًا', disabled: true});
  const expectedQuestions = el('input',{type:'number',min:1,max:60,class:'cw-input','aria-label':'عدد أسئلة الأصل'});
  const expectedPoints = el('input',{type:'number',min:0.01,step:0.01,class:'cw-input','aria-label':'مجموع درجات الأصل'});
  const assignOne = el('input',{type:'checkbox'});
  const literal = el('div',{hidden:true},[el('p',{text:'أدخل عدد الأسئلة ومجموع الدرجات كما في الأصل. يقبل المسار أوراق وِساع (PDF/Word) والورق المرقم أ) ب) ج) د). تبقى أي مواضع غير مطابقة معلّقة هنا. أدخل المفاتيح بنفسك لاحقًا.'}),el('label',{text:'عدد الأسئلة في الأصل'},[expectedQuestions]),el('label',{text:'مجموع الدرجات في الأصل'},[expectedPoints]),el('label',{},[assignOne,el('span',{text:'أحدّد درجة واحدة لكل سؤال لم تُكتب له درجة في الأصل'})])]);
  const findings = el('div',{role:'status',class:'cw-hint cw-ref-findings'});
  const bindingSummary = el('div',{class:'cw-hint cw-ref-binding-summary',role:'status'});
  const assemblePreview = () => previewBox.append(literal,el('h3', {text: '١. راجع النص المستخرج'}), full, el('div', {class: 'cw-ref-actions'}, [choose, all]), el('h3', {text: '٢. صحح النص وقارنه بالأصل'}), excerpt, count, findings, bindingSummary, reviewBox, use);
  const gallery=el('section',{class:'cw-ref-media',hidden:true,'aria-label':'صور المرجع وصفحاته'});
  const reset = el('button', {type: 'button', class: 'cw-btn cw-btn--sm', text: 'إزالة الملف من هذه المعاينة', hidden: true});
  container.append(
    el('h3', {text: 'من ملفك أو رابطك المأذون إلى نص وصور موثقة'}),
    el('p', {class: 'cw-opt-sub', text: 'اختر ملف PDF أو Word أو TXT حتى ١٠ ميغابايت، أو صور ورقة واحدة بالترتيب (٨ ميغابايت للصورة و١٢ للمجموعة)، أو رابط ملف مأذون. تُقرأ الصور والنصوص على جهازك. احذف الأسماء والبيانات الخاصة قبل أي نقل أو إرسال.'}),
    el('label', {class: 'cw-ref-purpose-label', text: 'اختر هدف الاستيراد أولًا'}, [purpose]),
    picker, urlSlot, status, progressWrap, metadata, rangeBox, modeBox, readImages, retryLabel, cancel, previewBox, gallery, reset
  );
  const message = (text, warn = false) => { status.textContent = text; status.className = 'cw-ref-status' + (warn ? ' is-error' : ''); };
  const updateProgressBar = (completed, totalPages, lastPage) => {
    if (!totalPages) { progressWrap.hidden = true; return; }
    progressWrap.hidden = false;
    progressBar.max = totalPages;
    progressBar.value = Math.min(totalPages, completed);
    const rem = Math.max(0, totalPages - completed);
    progressCounter.textContent = 'المنجز: ' + completed + ' / ' + totalPages + ' صفحة · المتبقي: ' + rem + (lastPage ? ' · آخر صفحة: ' + lastPage : '');
  };
  const transfer = () => purpose.value === 'literal';
  const inspect = () => inspectLiteralPaper(
    {...extracted, text: excerpt.value},
    {questions: expectedQuestions.value, points: expectedPoints.value},
    {boundFigures,reviewed:reviewed.checked,edited:excerpt.value !== full.value,onePointForUnmarked:assignOne.checked}
  );
  const paintCount = () => {
    if(!extracted){use.disabled=true;return;}
    const n = excerpt.value.trim().length, paper = transfer(), max = paper ? REFERENCE_IMPORT_LIMITS.textChars : limit;
    literal.hidden = !paper;
    choose.hidden = all.hidden = paper;
    count.textContent = n+' / '+max+' محرفًا';
    use.textContent = paper ? 'انقل إلى محرر الأسئلة للمراجعة' : 'اعتمد هذا المقطع مرجعًا';
    findings.textContent = '';
    bindingSummary.textContent = '';
    const result = paper ? inspect() : null;
    const exactSelection=selectedRange && full.value.slice(selectedRange.start,selectedRange.end)===excerpt.value;
    const rawIssues = result ? result.issues : referenceFindings(excerpt.value, exactSelection || excerpt.value===full.value ? extracted.source : {}, exactSelection ? selectedRange.start : 0);
    const issues = !paper && boundFigures.some(f => f.verified) ? rawIssues.filter(f => f.code !== 'reference_visual_dependency') : rawIssues;
    if (result) count.textContent += ' · أسئلة '+result.counts.questions+' · بدائل '+result.counts.options+' · درجات '+result.counts.points;
    if (boundFigures.length) {
      const unmatched = result?.figureAudit?.unmatchedFigures?.length || boundFigures.filter(f => !Number.isInteger(Number(f.questionIndex)) || Number(f.questionIndex) < 1).length;
      bindingSummary.textContent = 'الرسوم المربوطة: ' + boundFigures.length + (unmatched ? ' · تنبيه: ' + unmatched + ' رسم غير مربوط بسؤال!' : ' · جميع الرسوم مربوطة بالأسئلة.');
      for (const figure of boundFigures) bindingSummary.append(el('button',{type:'button',class:'cw-btn cw-btn--sm',
        text:'فك ربط '+figure.alt+(figure.questionIndex ? ' من السؤال '+figure.questionIndex : ''),
        onclick:()=>{
          boundFigures=boundFigures.filter(f=>f!==figure);
          reviewed.checked=false;
          paintCount();
        }}));
    }
    const assets = Array.isArray(extracted.assets) ? extracted.assets : [];
    for (const issue of issues.slice(0,8)) {
      const location = issue.page ? 'صفحة '+issue.page : issue.paragraph ? 'فقرة '+issue.paragraph : '';
      const label = (location ? location + ' · ' : '') + issue.message;
      const row = el('div', {class: 'cw-ref-finding-row'});
      if (issue.start == null) {
        row.append(el('p', {text: label}));
      } else {
        const tokenText = excerpt.value.slice(issue.start, Math.min(issue.end, issue.start + 40));
        row.append(el('button', {type:'button', class:'cw-btn cw-btn--sm', text: label + ' «' + tokenText + '» (موضع ' + (issue.start+1) + ')', onclick: () => {
          excerpt.focus(); excerpt.setSelectionRange(issue.start, issue.end);
        }}));
        // I02: Show side-by-side source image crop when bbox + page asset exist + reviewer decision button
        const pageAsset = assets.find(a => (issue.page && a.provenance?.page === issue.page) || assets.length === 1);
        if (issue.code === 'reference_damaged_text' && pageAsset) {
          const cropSlot = el('span', {class: 'cw-ref-word-crop'});
          row.append(cropSlot);
          if (issue.bbox) {
            cropNormalizedRegion(pageAsset, issue.bbox).then(sn => {
              if (!cropSlot.isConnected) return;
              cropSlot.append(el('img', {src: sn.src, alt: 'قصاصة من الأصل للكلمة المعلّمة', class: 'cw-ref-word-crop-img'}));
            }).catch(() => {});
          }
          const suggestFix = tok => {
            const clean = String(tok || '').replace(ignoredInScan, '').trim();
            if (clean === 'عىل') return 'على';
            if (clean === 'إىل' || clean === 'اىل') return 'إلى';
            if (clean === 'اليت') return 'التي';
            if (clean === 'اهلل' || clean === 'هللا' || clean === 'اللهل') return 'الله';
            if (clean === 'للمعّلّلم') return 'للمعلّم';
            if (/^ا[أإآا]ل/.test(clean)) return 'ال' + clean.slice(3);
            return '';
          };
          const fixInput = el('input', {type:'text', class:'cw-input cw-ref-fix-input', value: suggestFix(tokenText), placeholder: 'التصحيح الصحيح من الأصل', 'aria-label': 'تصحيح الكلمة المعلّمة'});
          const applyFix = el('button', {type:'button', class:'cw-btn cw-btn--sm', text: 'اعتمد التصحيح وسجّل القرار', onclick: () => {
            const replacement = fixInput.value.trim();
            if (!replacement) return;
            excerpt.value = excerpt.value.slice(0, issue.start) + replacement + excerpt.value.slice(issue.end);
            selectedRange = null;
            reviewed.checked = false;
            reviewerDecisions.push({code: issue.code, page: issue.page ?? null, decision: 'corrected', reviewedAt: Date.now()});
            paintCount();
          }});
          row.append(fixInput, applyFix);
        }
      }
      findings.append(row);
    }
    if (issues.length > 8) findings.append(el('p',{text:'تظهر بقية المواضع تباعًا بعد التصحيح.'}));
    reviewBox.hidden = !paper && !extracted?.source.coverageReport?.requiresReview;
    use.disabled = !n || (!paper && n < 20) || n > max || issues.length > 0 || (!reviewBox.hidden && !reviewed.checked) || (paper && !onTransfer);
  };
  for (const field of [expectedQuestions,expectedPoints,assignOne]) field.addEventListener('input',()=>{reviewed.checked=false;paintCount();});
  purpose.addEventListener('change',()=>{
    if (!extracted) return;
    reviewed.checked=false;
    if (transfer() && (!excerpt.value || selectedRange)) excerpt.value=full.value;
    for (const button of gallery.querySelectorAll('[data-crop-ocr]')) button.hidden=transfer();
    paintCount();
    if (transfer() && extracted.source.coverage === 'image_only' && !excerpt.value && !readImages.disabled && ocrMode.value !== 'off') readImages.click();
  });
  assemblePreview();
  const begin=()=>{controller?.abort();controller=new AbortController();const token=++ticket;cancel.hidden=false;for(const button of container.querySelectorAll('[data-ref-operation]'))button.disabled=true;return token;};
  const current=token=>!destroyed&&token===ticket;
  const end=token=>{if(!current(token))return;cancel.hidden=true;for(const button of container.querySelectorAll('[data-ref-operation]'))button.disabled=false;};
  const clearReference = async () => { controller?.abort();for(const button of container.querySelectorAll('[data-ref-operation]'))button.disabled=false;session = sessionKey = null;boundFigures=[];reviewerDecisions=[];progressWrap.hidden=true;read.textContent="استخرج الصفحات المحددة";const old = reference; reference = null; extracted = null; if (old) try { await old.destroy(); } catch {} };
  const progress=(token,p)=>{
    if(!current(token))return;
    if(p.status==='page_complete'){
      const totalPages = p.completed + p.remaining;
      updateProgressBar(p.completed, totalPages, p.page);
      saveCk();
      message('اكتمل '+p.completed+' من '+totalPages+' صفحة، وتبقى '+p.remaining+'، آخر صفحة مكتملة '+p.page+'.');
      return;
    }
    message(p.ocr?'قراءة الصورة'+(p.page?' في الصفحة '+p.page:'')+'… '+Math.round((p.progress||0)*100)+'٪':p.status==='rendering'?'تجهيز صورة الصفحة '+p.page+'…':'تُقرأ الصفحة '+p.page+' من '+p.from+'–'+p.to+'…');
  };
  function paintGallery(result){
    gallery.textContent='';const assets=Array.isArray(result.assets)?result.assets:[];gallery.hidden=!assets.length;if(!assets.length)return;
    gallery.append(el('h3',{text:'صور المرجع — '+assets.length}),el('p',{class:'cw-hint',text:'صور Word هي الأصول المضمنة، ومعاينات PDF هي الصفحات المرسومة. عدّل الميلان أو قص الرسم واربطه برقم السؤال (س١..سN) ثم أضفه إلى المسودة.'}));
    const grid=el('div',{class:'cw-ref-media-grid'});gallery.append(grid);
    const localFindings=referenceFindings(result.text,result.source);
    assets.forEach((asset,index)=>{
      const card=el('article',{class:'cw-ref-media-item'}),frame=el('div',{class:'cw-ref-crop-frame'}),image=el('img',{class:'cw-ref-media-image',src:asset.src,loading:'lazy',decoding:'async',alt:asset.kind==='page_capture'?'معاينة الصفحة '+asset.provenance.page:'صورة مستخرجة من المرجع '+(index+1)}),overlay=el('div',{class:'cw-ref-crop-overlay','aria-hidden':'true'});
      frame.append(image,overlay);card.append(frame);
      const pageIssues=asset.provenance.page ? localFindings.filter(issue=>issue.page===asset.provenance.page) : [];
      for(const issue of pageIssues.slice(0,8)) card.append(el('p',{class:'cw-hint',text:issue.message+' موضع '+(issue.start+1)+(issue.code==='reference_damaged_text'?' «'+result.text.slice(issue.start,Math.min(issue.end,issue.start+30))+'»':'')}));
      card.append(el('p',{text:(asset.provenance.sourceName||'المرجع')+(asset.provenance.page?' · الصفحة '+asset.provenance.page:asset.provenance.paragraph?' · موضع الفقرة '+asset.provenance.paragraph:'')+' · '+asset.width+'×'+asset.height}));
      const inputs={},cropBox=el('div',{class:'cw-ref-crop'}),defaults={x:0,y:0,width:100,height:100};
      const defaultAlt=asset.kind==='page_capture'?'معاينة الصفحة '+(asset.provenance.page||index+1):'شكل من المرجع '+(index+1);
      const alt=el('input',{class:'cw-input cw-ref-image-alt',type:'text',maxLength:240,value:defaultAlt,placeholder:'صف الصورة دون كتابة الحل','aria-label':'وصف الصورة المختارة'});
      const questionNo=el('input',{class:'cw-input cw-ref-bind-q',type:'number',min:1,max:60,placeholder:'رقم السؤال (اختياري لربط الرسم)','aria-label':'ربط الرسم بسؤال رقم'});
      const rotateAngle=el('input',{class:'cw-input cw-ref-rotate',type:'number',min:-180,max:180,step:1,value:0,dir:'ltr','aria-label':'تعديل ميلان الصورة بالدرجة'});
      const approval=el('input',{type:'checkbox'}),preview=el('img',{class:'cw-ref-media-preview',src:asset.src,hidden:false,alt:'القصاصة المختارة للطباعة'}),note=el('p',{class:'cw-hint',role:'status'});
      let prepared=null,revision=0,drag=null,cropValid=true;
      const crop=()=>validateCrop(Object.fromEntries(Object.keys(defaults).map(k=>[k,Number(inputs[k].value)/100])));
      const syncAddState=()=>{add.disabled=!cropValid||typeof onMedia!=='function';};
      const clampCropInputs = changedKey => {
        const round1 = v => Math.round(v * 10) / 10;
        let x = Number(inputs.x.value), y = Number(inputs.y.value), w = Number(inputs.width.value), h = Number(inputs.height.value);
        if (!Number.isFinite(x)) x = 0;
        if (!Number.isFinite(y)) y = 0;
        if (!Number.isFinite(w)) w = 100;
        if (!Number.isFinite(h)) h = 100;
        x = Math.max(0, Math.min(99.9, round1(x)));
        y = Math.max(0, Math.min(99.9, round1(y)));
        const maxW = Math.max(0.1, round1(100 - x));
        const maxH = Math.max(0.1, round1(100 - y));
        w = Math.max(0.1, Math.min(maxW, round1(w)));
        h = Math.max(0.1, Math.min(maxH, round1(h)));
        if (changedKey === 'x' && Number(inputs.width.value) > maxW) inputs.width.value = String(w);
        if (changedKey === 'y' && Number(inputs.height.value) > maxH) inputs.height.value = String(h);
        if (changedKey === 'width' && Number(inputs.width.value) > maxW) inputs.width.value = String(w);
        if (changedKey === 'height' && Number(inputs.height.value) > maxH) inputs.height.value = String(h);
        if (changedKey === 'x' && Number(inputs.x.value) !== x) inputs.x.value = String(x);
        if (changedKey === 'y' && Number(inputs.y.value) !== y) inputs.y.value = String(y);
      };
      const update=(changedKey)=>{if(changedKey)clampCropInputs(changedKey);revision++;prepared=null;try{const r=crop();cropValid=true;overlay.style.left=r.x*100+'%';overlay.style.top=r.y*100+'%';overlay.style.width=r.width*100+'%';overlay.style.height=r.height*100+'%';note.textContent=r.x===0&&r.y===0&&r.width===1&&r.height===1?'الصورة كاملة محددة افتراضيًا — يمكنك تأكيدها مباشرة أو سحب المؤشر فوق الصورة لقص منطقة محددة.':'تم تحديث إطار القص ('+Math.round(r.width*100)+'٪×'+Math.round(r.height*100)+'٪) — اضغط «معاينة القصاصة» أو «أضف إلى صور المسودة» مباشرة.';}catch(error){cropValid=false;note.textContent=error.message;}syncAddState();};
      for(const [key,label]of [['x','من اليسار ٪'],['y','من الأعلى ٪'],['width','العرض ٪'],['height','الارتفاع ٪']]){inputs[key]=el('input',{type:'number',class:'cw-input',min:key==='x'||key==='y'?0:.1,max:100,step:.1,value:defaults[key],dir:'ltr','aria-label':label,oninput:()=>update(key)});cropBox.append(el('label',{text:label},[inputs[key]]));}
      const resetFull=el('button',{type:'button',class:'cw-btn cw-btn--sm',text:'تحديد الصورة كاملة',onclick:()=>{for(const k of Object.keys(defaults))inputs[k].value=defaults[k];preview.src=asset.src;preview.hidden=false;update();}});
      const show=el('button',{type:'button',class:'cw-btn cw-btn--sm',text:'معاينة القصاصة',onclick:async()=>{const rev=++revision,token=ticket;show.disabled=true;try{const next=await prepareReferenceAttachment(asset,{crop:crop(),alt:alt.value});if(!current(token)||rev!==revision||!card.isConnected)return;prepared=next;preview.src=next.src;preview.hidden=false;note.textContent='تم تحديث معاينة القصاصة — أكّد خلوّها من الحل ثم اضغط «أضف إلى صور المسودة».';}catch(error){if(current(token))note.textContent=error.message;}finally{if(card.isConnected)show.disabled=false;syncAddState();}}});
      const add=el('button',{type:'button',class:'cw-btn cw-btn--main',text:'أضف إلى صور المسودة',disabled:typeof onMedia!=='function',onclick:async()=>{
        if(typeof onMedia!=='function')return;
        if(alt.value.trim().length<3){note.textContent='أدخل وصفًا مختصرًا للصورة (٣ أحرف على الأقل) دون كشف الحل.';alt.focus();return;}
        if(!approval.checked){note.textContent='أكّد أولًا عبر خانة المراجعة أعلاه أن القصاصة واضحة وخالية من الحل ثم اضغط مجددًا.';approval.focus();return;}
        const token=ticket;add.disabled=true;
        try{
          const currentCrop=crop();
          if(!prepared)prepared=await prepareReferenceAttachment(asset,{crop:currentCrop,alt:alt.value.trim()});
          if(!current(token)||!card.isConnected)return;
          preview.src=prepared.src;preview.hidden=false;
          const qIdx=Number(questionNo.value);
          if (transfer() && (!Number.isInteger(qIdx) || qIdx < 1 || qIdx > 60)) throw new Error('أدخل رقم السؤال لربط الرسم به قبل النقل.');
          const payload={...prepared,alt:alt.value.trim(),provenance:{...prepared.provenance,sourceName:'ورقة الاختبار',extractionReviewed:true},needsVisualVerification:false,...(Number.isInteger(qIdx)&&qIdx>=1?{questionIndex:qIdx}:{})};
          await onMedia?.(payload);
          if(!current(token)||!card.isConnected)return;
          const rec={id:payload.id,src:payload.src,alt:payload.alt,provenance:payload.provenance,questionIndex:Number.isInteger(qIdx)&&qIdx>=1?qIdx:null,verified:true};
          boundFigures=boundFigures.filter(f=>f.id!==rec.id || f.questionIndex!==rec.questionIndex).concat(rec);
          reviewed.checked=false;
          paintCount();
          if(current(token)&&card.isConnected)note.textContent=rec.questionIndex?'أُضيفت القصاصة ورُبطت بالسؤال '+rec.questionIndex+'.':'أُضيفت القصاصة. تنبيه: لم يُحدد رقم السؤال المرتبط بعد.';
        }catch(error){if(current(token)&&card.isConnected)note.textContent=error.message||'تعذّر إضافة الصورة.';}
        finally{if(current(token)&&card.isConnected)syncAddState();}
      }});
      approval.addEventListener('change',syncAddState);alt.addEventListener('input',()=>{prepared=null;syncAddState();});
      const runOcrOnCrops = async (crops) => {
        const token=begin();let reader;const canvases=[];
        try{
          const mod=await import('./reference-ocr.mjs');if(!current(token))return;
          reader=await mod.createReferenceOcr({language:language.value,signal:controller.signal,onProgress:p=>progress(token,{...p,ocr:true,page:asset.provenance.page})});
          const texts=[], allWords=[];let confSum=0;
          for(const c of crops){
            const canvas=await rotateReferenceCanvas(asset,{angle:Number(rotateAngle.value)||0,crop:c});
            canvases.push(canvas);
            const readResult=await reader.recognize(canvas,{...referenceCropAnchor(asset,c),page:asset.provenance.page??null,sourceSha256:asset.provenance.sourceSha256,mediaSha256:asset.sha256});
            if(!current(token))return;
            if(readResult.text.trim())texts.push(readResult.text.trim());
            if(Array.isArray(readResult.words))allWords.push(...readResult.words);
            confSum+=readResult.confidence;
          }
          const combined=texts.join('\n\n');
          if(!combined.trim())throw new Error('لم يُقرأ نص في القصاصة؛ قد تكون رسمًا دون نص. يمكنك إضافتها صورةً بعد مراجعتها.');
          const avgConf=Math.round((confSum/crops.length)*100)/100;
          showText({source:{...result.source,coverage:'ocr_image',selectedPages:asset.provenance.page?{from:asset.provenance.page,to:asset.provenance.page}:null,extractedChars:combined.length,sourceImageAnchor:referenceCropAnchor(asset,crops[0]),pageSpans:[{page:asset.provenance.page??null,paragraph:asset.provenance.paragraph??null,start:0,end:combined.length,ocr:true,ocrConfidence:avgConf,...(allWords.length?{wordBoxes:allWords}:{})}],ocrResults:[{confidence:avgConf,lowConfidence:avgConf<75,requiresReview:true,engine:'tesseract.js',engineVersion:'7.0.0',characters:combined.length}],coverageReport:{...result.source.coverageReport,mode:'local_ocr',requiresReview:true,visualContentExtracted:false,ocrPages:asset.provenance.page?[asset.provenance.page]:[]}},text:combined,assets:result.assets,warnings:['ناتج OCR من القصاصة المحددة؛ الثقة '+Math.round(avgConf)+'٪. صحح الأرقام والمعادلات والحروف بمقارنته بالصورة قبل الاعتماد.']});
        }catch(error){if(current(token))message((error.message||'تعذّرت قراءة الصورة.')+(error.traceId?' (معرّف التتبع: '+error.traceId+')':''),true);}
        finally{for(const c of canvases)c.width=c.height=1;if(reader)await reader.terminate();end(token);}
      };
      const recognize=el('button',{type:'button',class:'cw-btn cw-btn--sm',text:'اقرأ النص في الصورة','data-ref-operation':'1',onclick:()=>runOcrOnCrops([crop()])});
      const recognizeTwoCol=el('button',{type:'button',class:'cw-btn cw-btn--sm',text:'قراءة عمودين (يمين ثم يسار)','data-ref-operation':'1',onclick:async()=>{
        let gutter=0.5;
        try{
          const [ocrMod,cv]=await Promise.all([import('./reference-ocr.mjs'),rotateReferenceCanvas(asset,{angle:Number(rotateAngle.value)||0})]);
          if(typeof ocrMod.detectTwoColumnGutter==='function'){const g=ocrMod.detectTwoColumnGutter(cv);if(Number.isFinite(g))gutter=g;}
          cv.width=cv.height=1;
        }catch{}
        return runOcrOnCrops(splitTwoColumnCrops(gutter).map(c=>c.crop));
      }});
      for (const button of [recognize,recognizeTwoCol]) {
        button.setAttribute('data-crop-ocr','1');
        button.hidden=transfer();
      }
      const point=event=>{const bounds=image.getBoundingClientRect();return {x:Math.max(0,Math.min(1,(event.clientX-bounds.left)/bounds.width)),y:Math.max(0,Math.min(1,(event.clientY-bounds.top)/bounds.height))};};
      image.addEventListener('pointerdown',event=>{if(event.button!==0)return;event.preventDefault();drag=point(event);image.setPointerCapture?.(event.pointerId);});
      image.addEventListener('pointermove',event=>{if(!drag)return;const end=point(event);const r={x:Math.min(99.9,Math.round(Math.min(drag.x,end.x)*1000)/10),y:Math.min(99.9,Math.round(Math.min(drag.y,end.y)*1000)/10),width:Math.max(.1,Math.round(Math.abs(end.x-drag.x)*1000)/10),height:Math.max(.1,Math.round(Math.abs(end.y-drag.y)*1000)/10)};r.width=Math.min(r.width,100-r.x);r.height=Math.min(r.height,100-r.y);for(const k of Object.keys(defaults))inputs[k].value=r[k].toFixed(1);update();});
      image.addEventListener('pointerup',()=>{drag=null;});image.addEventListener('pointercancel',()=>{drag=null;});
      card.append(el('p',{class:'cw-hint',text:'الصورة كاملة محددة افتراضيًا — يمكنك تأكيدها مباشرة أو قص منطقة محددة بالسحب فوق الصورة أو إدخال النسب.'}),cropBox,el('label',{text:'تعديل الميلان (°)'},[rotateAngle]),el('label',{text:'ربط الرسم بسؤال رقم (اختياري)'},[questionNo]),resetFull,show,preview,alt,el('label',{class:'cw-ref-media-review'},[approval,el('span',{text:'راجعت وضوح القصاصة ووصفها، ولا تتضمن الحل أو تلميحًا يكشفه.'})]),add,recognize,recognizeTwoCol,note);grid.append(card);update();
      if(typeof onMedia!=='function'){add.hidden=true;approval.disabled=true;}
    });
  }
  const showText = result => {
    assignOne.checked=false; extracted = result; full.value = result.text; expectedQuestions.value=expectedPoints.value=''; excerpt.value = transfer() || result.text.length <= limit ? result.text : ''; previewBox.hidden = false; selectedRange = excerpt.value ? {start: 0, end: result.text.length} : null; reviewed.checked = false; reviewBox.hidden = !result.source.coverageReport?.requiresReview;
    const typeAr = {images:'صور', image:'صورة', png:'صورة', jpg:'صورة', jpeg:'صورة', webp:'صورة', pdf:'PDF', docx:'Word', txt:'نص'}[String(result.source.type||'').toLowerCase()] || String(result.source.type||'').toUpperCase();
    metadata.textContent = result.source.name + ' · ' + typeAr + (result.source.selectedPages ? ' · الصفحات ' + result.source.selectedPages.from + '–' + result.source.selectedPages.to + ' من ' + result.source.totalPages : '') + ' · ' + result.text.length + ' محرفًا مستخرجًا';
    all.disabled = result.text.trim().length > limit||!result.text.trim();all.title = all.disabled ? 'حدد مقطعًا صالحًا من النص أو اقرأ الصورة.' : '';
    message((result.warnings || []).join(' ') + (result.text.length > limit ? ' النص أكبر من حد التوليد؛ اختر جزءًا منه، ولم يُقص شيء من المعاينة.' : ' راجع المقطع ثم اعتمده.'));
    paintGallery(result);paintCount();
  };
  const openFileObject = async file => {
    const token=++ticket;await clearReference();if(!current(token))return;rangeBox.hidden=previewBox.hidden=gallery.hidden=retryLabel.hidden=readImages.hidden=true;cancel.hidden=true;reset.hidden=!file;metadata.textContent='';if(!file)return;
    message('جارٍ فتح المرجع محليًا…');
    try{
      controller=new AbortController();
      const next=await openReferenceFiles(Array.isArray(file)?file:[file],{assetVersion,signal:controller.signal});if(!current(token)){await next.destroy();return;}reference=next;
      if(next.document){
        const pages=next.source.totalPages;from.max=to.max=pages;from.value=1;to.value=Math.min(pages,25);rangeBox.hidden=false;metadata.textContent=next.source.name+' · PDF · '+pages+' صفحة';
        const saved=await loadCkAsync(next.source.sha256,from.value,to.value);
        if(saved&&saved.lines?.length&&saved.lines.length<=(Number(to.value)-Number(from.value)+1)){
          const totalPages=Number(to.value)-Number(from.value)+1;
          updateProgressBar(saved.lines.length,totalPages,saved.range.from+saved.lines.length-1);
          read.textContent='استأنف القراءة';
          message('عُثر على تقدم سابق محفوظ ('+saved.lines.length+' من '+totalPages+' صفحة). اضغط «استأنف القراءة» لإكمال بقية الصفحات دون إعادة أو تكرار.');
        } else {
          message('اختر نطاقًا حتى ٦٠ صفحة. عند الانقطاع يُحفظ التقدم وتستأنف من آخر صفحة مكتملة دون فقد أو تكرار.');
        }
        if (transfer() && pages <= REFERENCE_IMPORT_LIMITS.rangePages && !saved) {
          to.value=pages;
          read.click();
        }
      }
      else {
        retrySmall.checked=false; retryLabel.hidden=true; readImages.hidden=next.source.coverage!=='image_only';
        showText(next);
        if (!readImages.hidden && transfer() && ocrMode.value !== 'off') readImages.click();
      }
    }catch(error){if(current(token))message(error.message||'تعذّر فتح المرجع.',true);}
  };
  picker.addEventListener('change', () => {
    const files=Array.from(picker.files || []);
    return openFileObject(files.length ? files : null);
  });
  readImages.addEventListener('click', async()=>{
    if(reference?.source.coverage !== 'image_only' || readImages.disabled)return;
    if(excerpt.value && excerpt.value!==full.value){
      message('لديك نص محرّر. احتفظ به أو أعد النص الأصلي قبل تكرار القراءة.',true);
      return;
    }
    const token=begin(),opened=reference;
    previewBox.hidden=true; reviewed.checked=false;
    updateProgressBar(0,opened.assets.length,null);
    message('جارٍ قراءة صور الورقة بالترتيب على جهازك…');
    try {
      const canvas=retrySmall.checked ? async asset=>{
        const original=await referenceImageCanvas(asset);
        if(!original||original.width<1100)return original;
        const small=document.createElement('canvas');
        small.width=Math.round(original.width*0.4);small.height=Math.max(1,Math.round(original.height*0.4));
        const c=small.getContext('2d');
        if(!c)return original;
        c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
        c.drawImage(original,0,0,small.width,small.height);original.width=original.height=1;
        return small;
      }:referenceImageCanvas;
      const result=await readReferenceImages(opened,{canvas,language:language.value,signal:controller.signal,onProgress:p=>progress(token,p)});
      if(current(token))showText(result);
    }catch(error){
      if(current(token))message(error.message||'تعذّر إكمال قراءة الصور. أعد المحاولة.',true);
    }finally{
      if(current(token)){previewBox.hidden=false;retryLabel.hidden=false;readImages.textContent='إعادة القراءة';paintCount();}
      end(token);
    }
  });
  read.addEventListener('click', async () => {
    if(!reference?.document)return;const token=begin(),opened=reference;previewBox.hidden=gallery.hidden=true;extracted=null;
    try{
      const key = JSON.stringify([from.value,to.value,captureImages.checked,ocrMode.value,language.value]);
      if(!session || sessionKey!==key){
        const saved = await loadCkAsync(opened.source?.sha256, from.value, to.value);
        session=createPdfReading(opened,from.value,to.value,{extractMedia:captureImages.checked,ocrMode:ocrMode.value,ocrLanguage:language.value,checkpoint:saved});
        sessionKey=key;
      }
      const totalPages = Math.max(1, Number(to.value) - Number(from.value) + 1);
      updateProgressBar(session.completed, totalPages, session.completed ? Number(from.value) + session.completed - 1 : null);
      const result=await session.resume({isCancelled:()=>!current(token),signal:controller.signal,onProgress:p=>progress(token,p)});
      if(current(token)){
        clearCk(opened.source?.sha256, from.value, to.value);
        session=null;read.textContent='استخرج الصفحات المحددة';showText(result);
      }
    } catch(error){
      if(current(token)){
        const partial=session?.completed && session.remaining;
        if(partial)saveCk();
        read.textContent=partial?'استأنف القراءة':'استخرج الصفحات المحددة';
        message((error.message||'تعذّر استخلاص المرجع.')+(partial?' اكتمل '+session.completed+' وتبقى '+session.remaining+' صفحة. استأنف بالنطاق نفسه.':''),true);
        if(!partial)session=null;
      }
    } finally {end(token);}
  });
  cancel.addEventListener('click',()=>{++ticket;controller?.abort();cancel.hidden=true;for(const button of container.querySelectorAll('[data-ref-operation]'))button.disabled=false;const partial=session?.completed && session.remaining;
    if(reference?.source.coverage==='image_only' && extracted){previewBox.hidden=false;paintCount();}
    if(partial){saveCk();read.textContent='استأنف القراءة';}
    message('أُلغيت القراءة. لم تُعتمد نتيجة في حقل المرجع أو أسئلة الاختبار.'+(partial?' اكتمل '+session.completed+' وتبقى '+session.remaining+' صفحة. استأنف بالنطاق نفسه.':''));});
  choose.addEventListener('click', () => { const a = full.selectionStart, b = full.selectionEnd; if (a === b) return message('حدد مقطعًا داخل معاينة النص أولًا، أو اختر النص كله إن كان ضمن الحد.', true); excerpt.value = full.value.substring(a, b); selectedRange = {start: a, end: b}; reviewed.checked = false; paintCount(); excerpt.focus(); });
  all.addEventListener('click', () => { if (!all.disabled) { excerpt.value = full.value; selectedRange = {start: 0, end: full.value.length}; reviewed.checked = false; paintCount(); } });
  excerpt.addEventListener('input', () => { selectedRange = null; reviewed.checked = false; paintCount(); });reviewed.addEventListener('change', paintCount);
  use.addEventListener('click', async () => {try{
    if (!extracted || use.disabled) return;
    if (transfer()) {
      const result = inspect();
      if (result.issues.length || !reviewed.checked || !onTransfer) return paintCount();
      const token = ticket, value = excerpt.value, expected = [expectedQuestions.value,expectedPoints.value,assignOne.checked].join("/");
      use.disabled = true;
      try { await onTransfer({...result, edited:value!==full.value, sourceHash:extracted.source.sha256, sourceType:extracted.source.type, current:()=>current(token)&&expected===[expectedQuestions.value,expectedPoints.value,assignOne.checked].join("/")&&transfer()&&reviewed.checked&&value===excerpt.value}); }
      finally { if(current(token))paintCount(); }
      return;
    }
    const selection=validateReferenceSelection(excerpt.value,extracted,{limit,reviewed:reviewed.checked,selectedRange,boundFigures,reviewerDecisions});onUse(selection);message('اعتُمد المقطع في حقل النص المرجعي. يمكنك مراجعته وتعديله قبل التوليد.');}catch(error){message(error.message||'تعذّر اعتماد المقطع.',true);}});
  reset.addEventListener('click',async()=>{const token=++ticket;await clearReference();if(!current(token))return;picker.value='';rangeBox.hidden=previewBox.hidden=gallery.hidden=reset.hidden=cancel.hidden=readImages.hidden=true;metadata.textContent='';full.value=excerpt.value='';gallery.textContent='';message('أزيل الملف من المعاينة. النص والصور التي أضفتها إلى المسودة تبقى فيها حتى تحذفها صراحةً.');});
  globalThis.WisaaImportUI?.enhanceImporter?.({
    container, urlSlot, openFileObject, message, el,
    purpose, previewBox, excerpt, full, use, reviewBox, reviewed, gallery, readImages, expectedQuestions, expectedPoints,
    abortLocalOcr: () => {
      ++ticket;
      controller?.abort();
      cancel.hidden = true;
      for (const button of container.querySelectorAll('[data-ref-operation]')) button.disabled = false;
    },
    getExtracted: () => extracted,
    getReference: () => reference,
    showText,
    paintCount,
    updateProgressBar,
    onUse,
    onMedia,
    getBoundFigures: () => boundFigures.slice(),
    getReviewerDecisions: () => reviewerDecisions.slice(),
  });
  const dispose=()=>{if(destroyed)return;destroyed=true;++ticket;observer?.disconnect();doc.defaultView?.removeEventListener('pagehide',dispose);void clearReference();};
  const observer=typeof MutationObserver==='function'?new MutationObserver(()=>{if(!container.isConnected)dispose();}):null;
  if(container.isConnected)observer?.observe(doc.body,{childList:true,subtree:true});else queueMicrotask(()=>{if(container.isConnected&&!destroyed)observer?.observe(doc.body,{childList:true,subtree:true});});
  doc.defaultView?.addEventListener('pagehide',dispose,{once:true});return {dispose, openFileObject};
}
