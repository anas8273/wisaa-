// node scripts/print-school-portfolio.mjs <offline school HTML> <new PDF> [approval-values.json]
// Runs entirely on the school's computer. CHROME_BIN can select Chrome/Edge.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {addSchoolApprovalFields} from '../cloudflare/published81/pdf-portfolio-approval.mjs';

const [sourceName,outputName,valuesName]=process.argv.slice(2);
if(!sourceName||!outputName||!outputName.toLowerCase().endsWith('.pdf'))throw Error('الاستخدام: node scripts/print-school-portfolio.mjs <ملف HTML من نافس> <ملف PDF جديد>');
const output=path.resolve(outputName),source=await fs.readFile(path.resolve(sourceName),'utf8');
const main=source.match(/<main\b[^>]*class="[^"]*\bnp-office\b[^"]*\bnp-paginated\b[^"]*"[^>]*>/)?.[0];
const expected=Number(main?.match(/\bdata-pages="(\d+)"/)?.[1]);
if(!(expected>0&&expected<=600)||!source.includes('data:font/ttf;base64,'))throw Error('اختر «حفظ نسخة HTML دون اتصال» بعد تحديد الطبعة المدرسية في نافس.');
const candidates=[process.env.CHROME_BIN,
  ...[process.env.ProgramFiles,process.env['ProgramFiles(x86)']].filter(Boolean).flatMap(base=>[path.join(base,'Google/Chrome/Application/chrome.exe'),path.join(base,'Microsoft/Edge/Application/msedge.exe')]),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/chromium','/usr/bin/google-chrome','/usr/bin/chromium-browser'];
let browser;
for(const candidate of candidates.filter(Boolean)){try{await fs.access(candidate);browser=candidate;break;}catch{}}
if(!browser)throw Error('تعذّر العثور على Chromium. حدد مسار Chrome أو Edge في CHROME_BIN.');
const labels={school:'اسم المدرسة',term:'الفصل أو العام الدراسي',prepared:'إعداد الخطة',reviewer:'مراجعة الخطة',principal:'اسم مدير المدرسة أو مديرتها',date:'تاريخ الاعتماد',next:'موعد المراجعة التالية',decision:'قرار الفريق ومتابعة التنفيذ'};
const values=valuesName?JSON.parse(await fs.readFile(path.resolve(valuesName),'utf8')):{};
if(!values||Array.isArray(values)||typeof values!=='object'||Object.entries(values).some(([key,value])=>!Object.hasOwn(labels,key)||typeof value!=='string'||value.length>(key==='decision'?360:80)))throw Error('تحقق من أسماء حقول الاعتماد وطول القيم المدخلة.');
const escapeHtml=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const marker='https://nafes.invalid/approval/';
let markers=0;
// The native print engine supplies the exact widget coordinates as temporary
// link rectangles, even with a different local Arabic font or page count.
const marked=source.replace(/(<dd\b[^>]*\bdata-approval-field="(\w+)"[^>]*>)[\s\S]*?(<\/dd>)/g,(whole,start,name,end)=>{
  if(!Object.hasOwn(labels,name))return whole;
  markers++;return start+'<a class="np-field-position" href="'+marker+name+'">&nbsp;</a>'+end;
});
if(markers!==0&&markers!==Object.keys(labels).length)throw Error('لم تكتمل حقول صفحة الاعتماد في المصدر.');
const policy='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:; base-uri \'none\'">';
const style='<style>.np-approval-fields dd{position:relative}.np-field-position{position:absolute;inset:0;display:block;color:transparent;font:1px/1 sans-serif;}</style>';
const html=marked.replace(/<head>/i,'<head>'+policy+style);
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'nafes-press-')),started=performance.now();
async function printHtml(markup,stem){
  const htmlPath=path.join(temp,stem+'.html'),nativePath=path.join(temp,stem+'.pdf');await fs.writeFile(htmlPath,markup);
  await new Promise((resolve,reject)=>{
    const proc=spawn(browser,['--headless=new','--disable-extensions','--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run','--no-pdf-header-footer','--user-data-dir='+path.join(temp,'browser'),'--print-to-pdf='+nativePath,pathToFileURL(htmlPath).href],{windowsHide:true,stdio:'ignore'});
    const timer=setTimeout(()=>{proc.kill();reject(Error('تجاوز تجهيز الطباعة مهلة دقيقتين.'));},120000);
    proc.once('error',error=>{clearTimeout(timer);reject(error);});
    proc.once('exit',code=>{clearTimeout(timer);if(code===0)resolve();else reject(Error('تعذّر تشغيل الطباعة المحلية.'));});
  });
  return fs.readFile(nativePath);
}
try{
  const native=await printHtml(html,'school');
  const vendor=await fs.readFile(new URL('../static-snapshot/assets/vendor/pdf-lib.min.js',import.meta.url),'utf8');
  const lib={};new Function('exports','module',vendor)(lib,{exports:lib});
  const pdf=await lib.PDFDocument.load(native,{updateMetadata:false}),pages=pdf.getPages();
  if(pages.length!==expected)throw Error('اختلف عدد أوراق PDF عن الصفحات المقاسة في ملف نافس.');
  const page=pages.at(-1),annots=page.node.Annots(),fields=[];
  for(let i=(annots?.size()||0)-1;i>=0;i--){
    const annotation=pdf.context.lookup(annots.get(i)),action=annotation.lookupMaybe(lib.PDFName.of('A'),lib.PDFDict);
    const data=action?.get(lib.PDFName.of('URI'));
    const uri=data?.decodeText?.();if(!uri?.startsWith(marker))continue;
    const name=uri.slice(marker.length);if(!Object.hasOwn(labels,name))throw Error('اسم حقل اعتماد غير معروف.');
    const rect=annotation.lookup(lib.PDFName.of('Rect'),lib.PDFArray).asRectangle();
    fields.push({name,label:labels[name],...rect});annots.remove(i);
  }
  if(new Set(fields.map(field=>field.name)).size!==markers||fields.length!==markers)throw Error('لم يحدد محرك الطباعة جميع مساحات اعتماد المدرسة.');
  if(fields.length){
    const formFont=await fs.readFile(new URL('../cloudflare/published81/fonts/portfolio-form-ar.pdf',import.meta.url));
    await addSchoolApprovalFields(pdf,fields.reverse(),lib,formFont);
  }
  const populated=fields.filter(field=>values[field.name]);
  if(valuesName&&!fields.length)throw Error('لا تتضمن هذه الطبعة صفحة اعتماد.');
  if(populated.length){
    // Let the native Arabic shaper build each stored PDF appearance. A viewer
    // can display the saved values directly without reconstructing joining or RTL.
    const face=await fs.readFile(new URL('../static-snapshot/assets/fonts/noto-arabic-400.ttf',import.meta.url));
    const fieldCss='@page{size:A4;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0}@font-face{font-family:Approval;src:local("Helvetica Neue W23 for SKY Reg"),local("Arial"),url(data:font/ttf;base64,'+face.toString('base64')+')}section{position:relative;width:210mm;height:297mm;break-before:page}section:first-child{break-before:auto}div{position:absolute;left:0;bottom:0;display:grid;align-content:center;text-align:right;direction:rtl;white-space:pre-wrap;overflow-wrap:anywhere;overflow:hidden;color:#1D2739;padding:1pt 3pt;font:12pt/1.35 Approval,sans-serif}';
    const shapes=populated.map(f=>'<section><div style="width:'+(f.width-4)+'pt;height:'+(f.height-4)+'pt">'+escapeHtml(values[f.name])+'</div></section>').join('');
    const ink=await lib.PDFDocument.load(await printHtml('<!doctype html><html lang="ar"><head><meta charset="utf-8">'+policy+'<style>'+fieldCss+'</style></head><body>'+shapes+'</body></html>','approval'));
    if(ink.getPageCount()!==populated.length)throw Error('تعذّر تنسيق بيانات الاعتماد.');
    for(const [index,box] of populated.entries()){
      const appearance=await pdf.embedPage(ink.getPages()[index],{left:0,bottom:0,right:box.width-4,top:box.height-4});await appearance.embed();
      const field=pdf.getForm().getTextField('nafes_approval_'+box.name);
      field.acroField.setValue(lib.PDFHexString.fromText(values[box.name]));field.acroField.getWidgets()[0].setNormalAppearance(appearance.ref);
      pdf.getForm().markFieldAsClean(field.ref);
    }
  }
  const bytes=await pdf.save();await fs.writeFile(output,bytes,{flag:'wx'});
  console.log(JSON.stringify({pages:pages.length,fillableFields:fields.length,shapedValues:populated.length,bytes:bytes.length,elapsedMs:Math.round(performance.now()-started),output}));
}finally{
  if(path.dirname(temp)===path.resolve(os.tmpdir())&&path.basename(temp).startsWith('nafes-press-'))await fs.rm(temp,{recursive:true,force:true,maxRetries:5});
}
