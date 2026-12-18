// Extract the selected pages on-device. The PDF action renders those images with the portfolio.
const arabicDigits='٠١٢٣٤٥٦٧٨٩';
const MAX_FILE_BYTES=12*1024*1024,MAX_PAGES=20,MAX_IMAGE_CHARACTERS=18*1024*1024;
function selectedPages(text,total){
  const value=text.replace(/[٠-٩]/g,d=>arabicDigits.indexOf(d)).trim();
  if(!value)return Array.from({length:total},(_,i)=>i+1);
  const pages=new Set();
  for(const part of value.split(/[,،]/)){
    const match=/^\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*$/.exec(part);
    if(!match)throw Error('اكتب أرقام الصفحات مثل ٣، ٥–٧.');
    const first=Number(match[1]),last=Number(match[2]||match[1]);
    if(first<1||last>total||first>last)throw Error('نطاق الصفحات خارج المستند ذي '+total+' صفحة.');
    for(let n=first;n<=last;n++)pages.add(n);
  }
  return [...pages].sort((a,b)=>a-b);
}
async function readPages(file,range,remainingPages,remainingCharacters){
  if(!file.size||file.size>MAX_FILE_BYTES)throw Error('اختر ملف PDF لا يتجاوز ١٢ ميجابايت.');
  const pdf=await import('/vendor/nafes-pdf/pdf.js');
  pdf.GlobalWorkerOptions.workerSrc='/vendor/nafes-pdf/pdf.worker.js';
  const task=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useWasm:false,enableXfa:false,useWorkerFetch:false,verbosity:0});
  try{
    const source=await task.promise;
    if(source.numPages>500)throw Error('المصدر أطول من ٥٠٠ صفحة. اختر ملفًا أصغر أو استخرج الصفحات المطلوبة أولًا.');
    const ids=selectedPages(range,source.numPages),output=[];
    if(ids.length>remainingPages)throw Error('يمكن إدراج ٢٠ صفحة مصدر كحد أقصى في الملف. حدّد الصفحات المطلوبة أو أزل بعض الصفحات.');
    let characters=0;
    for(const id of ids){
      const sheet=await source.getPage(id),base=sheet.getViewport({scale:1});
      const viewport=sheet.getViewport({scale:Math.min(2.75,1800/Math.max(base.width,base.height))});
      const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      try{
        await sheet.render({canvasContext:canvas.getContext('2d'),viewport,background:'#fff'}).promise;
        const image=canvas.toDataURL('image/jpeg',.87);characters+=image.length;
        if(characters>remainingCharacters)throw Error('صور الصفحات أكبر من الحد المتاح. قلّل عدد الصفحات المرفقة.');
        output.push({number:id,image});
      }finally{canvas.width=canvas.height=0;sheet.cleanup();}
    }
    return output;
  }finally{await task.destroy();}
}
export function createAttachments(root,sections,status,retained=[]){
  const make=(tag,t)=>{const e=document.createElement(tag);if(t)e.textContent=t;return e;};
  const details=make('details'),inputs=make('div'),list=make('ul');details.className='pf-attachments';
  details.append(make('summary','إدراج صفحات أصلية من ملف PDF'),make('p','تُقرأ الصفحات وتُجهّز للطباعة وPDF على جهازك ضمن هذه الجلسة. لا تُرسل إلى خدمة طباعة خارجية. الحد الأقصى للمصدر ١٢ ميجابايت، وللملف ٢٠ صفحة مرفقة.'),inputs,list);
  const field=(label,tag)=>{const wrapper=make('label',label),input=make(tag);wrapper.append(input);inputs.append(wrapper);return input;};
  const upload=field('ملف المادة','input');upload.type='file';upload.accept='application/pdf,.pdf';
  const range=field('الصفحات (اتركها فارغة للملف كله)','input');range.placeholder='٣، ٥–٧';
  const where=field('القسم','select');
  for(const [key,title] of sections){const o=make('option',title);o.value=key;where.append(o);}where.value='worksheets';
  const who=field('تضمين الصفحات في','select');for(const [v,t] of [['school','طبعة المدرسة فقط'],['both','طبعة المدرسة وأوراق المتعلم']]){const o=make('option',t);o.value=v;who.append(o);}
  const add=make('button','إضافة الصفحات للملف');add.type='button';inputs.append(add);root.append(details);
  // Retained state can come from a previous editor instance. Bound it before
  // keeping large images or rendering any selected source pages.
  const entries=[];let pageCount=0,imageCharacters=0,pending=false;
  for(const entry of Array.isArray(retained)?retained:[]){
    if(!sections.some(([key])=>key===entry?.section)||!['school','both'].includes(entry.audience)||!Array.isArray(entry.pages))continue;
    const valid=entry.pages.every(page=>page&&Number.isSafeInteger(page.number)&&page.number>0&&
      typeof page.image==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(page.image));
    const characters=entry.pages.reduce((sum,page)=>sum+(typeof page?.image==='string'?page.image.length:MAX_IMAGE_CHARACTERS+1),0);
    if(!valid||!entry.pages.length||pageCount+entry.pages.length>MAX_PAGES||imageCharacters+characters>MAX_IMAGE_CHARACTERS)continue;
    entries.push(entry);pageCount+=entry.pages.length;imageCharacters+=characters;
  }
  function show(entry){
    const title=sections.find(([key])=>key===entry.section)?.[1];
    const li=make('li',title+' · '+entry.pages.length.toLocaleString('ar-SA-u-nu-arab')+' صفحة '),remove=make('button','إزالة');
    remove.type='button';remove.onclick=()=>{entries.splice(entries.indexOf(entry),1);li.remove();};li.append(remove);list.append(li);
  }
  entries.forEach(show);
  add.onclick=async()=>{
    if(pending)return;
    const file=upload.files[0];if(!file){status.textContent='اختر ملف PDF من جهازك.';return;}
    const section=where.value,audience=who.value,requested=range.value;pending=true;inputs.inert=true;
    status.textContent='جارٍ تجهيز صفحات المصدر على الجهاز…';
    try{
      const existingPages=entries.reduce((sum,entry)=>sum+entry.pages.length,0);
      const existingCharacters=entries.reduce((sum,entry)=>sum+entry.pages.reduce((n,page)=>n+page.image.length,0),0);
      const pages=await readPages(file,requested,MAX_PAGES-existingPages,MAX_IMAGE_CHARACTERS-existingCharacters);
      const entry={section,audience,pages};entries.push(entry);
      show(entry);
      upload.value='';range.value='';status.textContent='أُضيفت الصفحات إلى إعداد هذه الجلسة.';
    }catch(error){status.textContent=error.name==='PasswordException'?'الملف محمي بكلمة مرور. اختر نسخة يمكن فتحها.':/الصفحات|صفحة|ميجابايت/.test(error.message)?error.message:'تعذرت قراءة صفحات PDF. تحقق من الملف وأعد المحاولة.';}
    finally{pending=false;inputs.inert=false;}
  };
  return {state:()=>[...entries],select(keys,learner){
    if(pending)throw Error('انتظر اكتمال تجهيز صفحات PDF قبل إخراج الملف.');
    return entries.filter(e=>keys.includes(e.section)&&(!learner||e.audience==='both'));
  }};
}
