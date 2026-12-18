(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const ui={title:$('card-title'),scope:$('card-scope'),prompt:$('card-prompt'),guided:$('card-guided'),answer:$('card-answer'),hint:$('card-hint'),hintText:$('card-hint-text'),review:$('card-review'),reviewPanel:$('card-review-panel'),revise:$('card-revise'),download:$('card-download'),status:$('card-status'),extension:$('card-extension'),image:$('card-image'),imagePreview:$('card-image-preview'),imageRemove:$('card-image-remove'),imageStatus:$('card-image-status')};
  if(Object.values(ui).some(value=>!value))return;
  const grades={g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'},subjects={reading:'القراءة',math:'الرياضيات',science:'العلوم'};
  const rubrics={
    reading:['أجبت عن المطلوب وحافظت على معنى النص.','دعمت إجابتي بعبارة أو تفصيل مناسب من النص.','ميّزت بين المعلومة الواردة في النص وما استنتجته.'],
    math:['حددت المعطيات والمطلوب.','كتبت خطوات الحل وراجعت الوحدات حيث تلزم.','تحققت بالتقدير أو بطريقة أخرى مناسبة.'],
    science:['حددت المفهوم أو المتغير المناسب للمهمة.','دعمت تفسيري بمعلومة علمية أو ملاحظة من المعطيات.','راجعت الشروط وحدود ما يمكن استنتاجه.'],
  };
  const controller=new AbortController(),urls=new Set();
  const issue=message=>Object.assign(Error(message),{publicMessage:true});
  function imageDimensions(bytes,type){
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),invalid=()=>{throw issue('تعذّرت قراءة الصورة. اختر ملف PNG أو JPEG سليمًا.');};
    let width,height;
    if(type==='image/png'){
      if(bytes.length<33||![137,80,78,71,13,10,26,10].every((byte,index)=>bytes[index]===byte)||view.getUint32(8)!==13||String.fromCharCode(...bytes.slice(12,16))!=='IHDR')invalid();
      width=view.getUint32(16);height=view.getUint32(20);
    }else{
      if(bytes.length<4||bytes[0]!==255||bytes[1]!==216)invalid();
      let offset=2;
      while(offset<bytes.length){
        if(bytes[offset++]!==255)invalid();while(offset<bytes.length&&bytes[offset]===255)offset++;
        if(offset>=bytes.length)invalid();const marker=bytes[offset++];
        if(marker===217||marker===218||marker===0)invalid();
        if(marker===1||marker>=208&&marker<=215)continue;
        if(offset+2>bytes.length)invalid();const length=view.getUint16(offset);if(length<2||offset+length>bytes.length)invalid();
        if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)){
          if(length<8)invalid();height=view.getUint16(offset+3);width=view.getUint16(offset+5);break;
        }
        offset+=length;
      }
    }
    if(!width||!height)invalid();
    if(width>8192||height>8192||width*height>16000000)throw issue('أبعاد الصورة كبيرة جدًا. اختر صورة بدقة أقل: حتى ١٦ مليون بكسل، وأقصى ضلع ٨١٩٢ بكسل.');
    return{width,height};
  }
  let activity,revision=0,reviewedRevision=-1,hintUsed=false,imageData='',imageEpoch=0,imageBusy=false,cancelImage,alive=true;
  const buttonList=[ui.hint,ui.review,ui.revise,ui.download];
  buttonList.forEach(button=>{button.type='button';button.disabled=true;});
  ui.answer.disabled=ui.image.disabled=true;ui.imageRemove.type='button';ui.hintText.hidden=true;ui.reviewPanel.hidden=true;ui.status.setAttribute('role','status');ui.review.setAttribute('aria-controls','card-review-panel');ui.review.setAttribute('aria-expanded','false');
  const say=message=>{ui.status.textContent=message;};
  const hasAttempt=()=>!!(ui.answer.value.trim()||imageData);
  function syncActions(){ui.review.disabled=!activity||!alive||imageBusy;ui.download.disabled=!activity||!alive||imageBusy||!hasAttempt();}
  function changed(){revision++;if(reviewedRevision!==-1){ui.reviewPanel.hidden=true;ui.revise.hidden=true;ui.review.setAttribute('aria-expanded','false');reviewedRevision=-1;say('تغيّرت المحاولة. راجع المسودة الجديدة قبل عرضها على المعلم.');}syncActions();}
  function clearImage(message=''){
    imageEpoch++;cancelImage?.();cancelImage=undefined;imageBusy=false;imageData='';ui.image.value='';ui.imagePreview.removeAttribute('src');ui.imagePreview.hidden=true;ui.imageRemove.hidden=true;ui.imageStatus.textContent=message;changed();
  }
  function cleanup(){alive=false;clearImage();controller.abort();for(const url of urls)URL.revokeObjectURL(url);urls.clear();}
  window.addEventListener('pagehide',cleanup);
  window.addEventListener('pageshow',()=>{alive=true;syncActions();});
  function revise(){
    ui.reviewPanel.hidden=true;ui.revise.hidden=true;ui.review.setAttribute('aria-expanded','false');reviewedRevision=-1;
    ui.answer.focus();say('يمكنك تعديل النص أو صورة العمل ثم مراجعة المحاولة ذاتيًا. لم تُرسل المحاولة إلى الخادم.');
  }
  ui.answer.addEventListener('input',()=>{
    changed();
  });
  ui.imageRemove.onclick=()=>clearImage('أُزيلت الصورة من المحاولة المحلية.');
  ui.image.onchange=async()=>{
    const file=ui.image.files?.[0];clearImage();
    if(!file||!activity||!alive)return;
    const epoch=imageEpoch,current=()=>alive&&epoch===imageEpoch;
    imageBusy=true;ui.imageRemove.hidden=false;ui.imageStatus.textContent='جارٍ تجهيز الصورة على الجهاز…';syncActions();
    let sourceUrl,canvas;
    try{
      if(!['image/png','image/jpeg'].includes(file.type)||!file.size||file.size>4*1024*1024)throw issue('اختر صورة PNG أو JPEG بحجم ٤ ميجابايت أو أقل.');
      const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;
      const dimensions=imageDimensions(bytes,file.type);
      const image=new Image();sourceUrl=URL.createObjectURL(file);urls.add(sourceUrl);
      await new Promise((resolve,reject)=>{
        let settled=false,timer;
        const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);if(cancelImage===cancel)cancelImage=undefined;if(error){image.removeAttribute('src');reject(error);}else resolve();};
        const cancel=()=>finish(issue('image_cancelled'));cancelImage=cancel;
        timer=setTimeout(()=>finish(issue('تعذّر تجهيز الصورة خلال المهلة. جرّب صورة أصغر.')),20000);
        image.src=sourceUrl;image.decode().then(()=>finish(),()=>finish(issue('تعذّرت قراءة الصورة. اختر ملف PNG أو JPEG سليمًا.')));
      });
      if(!current())return;
      if(!Number.isSafeInteger(image.naturalWidth)||!Number.isSafeInteger(image.naturalHeight)||image.naturalWidth<1||image.naturalHeight<1)throw issue('تعذّر التحقق من أبعاد الصورة.');
      if(!((image.naturalWidth===dimensions.width&&image.naturalHeight===dimensions.height)||(image.naturalWidth===dimensions.height&&image.naturalHeight===dimensions.width)))throw issue('تعذّر التحقق من أبعاد الصورة.');
      const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
      const context=canvas.getContext('2d');if(!context)throw issue('تعذّر تجهيز صورة الرسم.');context.drawImage(image,0,0,canvas.width,canvas.height);
      const normalized=canvas.toDataURL('image/png');if(!/^data:image\/png;base64,/.test(normalized))throw issue('تعذّر تجهيز صورة الرسم.');
      if(!current())return;imageData=normalized;ui.imagePreview.src=normalized;ui.imagePreview.hidden=false;ui.imageStatus.textContent='أُضيفت الصورة محليًا بصيغة PNG، بأبعاد لا تتجاوز ١٦٠٠ بكسل. لم تُرفع إلى الخادم.';changed();
    }catch(error){if(current()){ui.imageRemove.hidden=true;ui.imageStatus.textContent=error.publicMessage?error.message:'تعذّرت قراءة الصورة. اختر صورة أخرى.';}}
    finally{
      if(sourceUrl){URL.revokeObjectURL(sourceUrl);urls.delete(sourceUrl);}if(canvas)canvas.width=canvas.height=1;
      if(current()){imageBusy=false;syncActions();}
    }
  };
  ui.hint.onclick=()=>{
    if(!activity)return;
    ui.hintText.hidden=!ui.hintText.hidden;ui.hint.setAttribute('aria-expanded',String(!ui.hintText.hidden));
    if(!ui.hintText.hidden)hintUsed=true;
    ui.hint.textContent=ui.hintText.hidden?'إظهار تلميح':'إخفاء التلميح';
  };
  ui.review.onclick=()=>{
    if(!activity||imageBusy||!alive)return;
    if(!hasAttempt()){say('اكتب محاولة أو أرفق صورة لعملك أولًا، ثم افتح المراجعة الذاتية.');ui.answer.focus();return;}
    const heading=document.createElement('h2');heading.textContent='راجع محاولتك بنفسك';
    const notice=document.createElement('p');notice.textContent='هذه أسئلة للمراجعة الذاتية، وليست تصحيحًا آليًا أو درجة أو إثبات إتقان. يحتاج النشاط إلى مراجعة المعلم.';
    const list=document.createElement('ul');
    for(const text of rubrics[activity.subject]){
      const item=document.createElement('li'),label=document.createElement('label'),check=document.createElement('input'),copy=document.createElement('span');
      check.type='checkbox';copy.textContent=text;label.append(check,copy);item.append(label);list.append(item);
    }
    ui.reviewPanel.replaceChildren(heading,notice,list);ui.reviewPanel.hidden=false;ui.revise.hidden=false;ui.review.setAttribute('aria-expanded','true');reviewedRevision=revision;
    ui.reviewPanel.tabIndex=-1;ui.reviewPanel.focus();say('فتحت المراجعة الذاتية. يمكنك تحسين الإجابة أو تنزيلها وعرضها على المعلم.');
  };
  ui.revise.onclick=revise;
  ui.download.onclick=()=>{
    if(!activity||imageBusy||!hasAttempt()||!alive)return;
    const details=['نشاط مفتوح يحتاج مراجعة المعلم',activity.id+' · '+activity.title,grades[activity.grade]+' · '+subjects[activity.subject],'استخدام التلميح: '+(hintUsed?'نعم':'لا'),'قائمة المراجعة لهذه المسودة: '+(reviewedRevision===revision?'فُتحت؛ لا تعني اعتماد صحة الإجابة':'لم تُفتح بعد آخر تعديل')];
    let blob,extension;
    if(imageData){
      const doc=document.implementation.createHTMLDocument('محاولة نشاط نافس · '+activity.id);doc.documentElement.lang='ar';doc.documentElement.dir='rtl';
      const charset=doc.createElement('meta');charset.setAttribute('charset','utf-8');const policy=doc.createElement('meta');policy.httpEquiv='Content-Security-Policy';policy.content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
      const style=doc.createElement('style');style.textContent='body{max-width:850px;margin:24px auto;padding:16px;font:18px/1.9 Tahoma,Arial,sans-serif;color:#263544}p{white-space:pre-wrap;overflow-wrap:anywhere}bdi[dir="ltr"]{unicode-bidi:isolate}img{display:block;max-width:100%;height:auto;border:1px solid #ccd}h1{font-size:26px}h2{font-size:21px}';doc.head.prepend(charset,policy);doc.head.append(style);
      const add=(tag,text)=>{const node=doc.createElement(tag);node.textContent=text;doc.body.append(node);return node;};
      const addWithCode=(tag,text)=>{const node=doc.createElement(tag),str=String(text??''),code=activity.id,idx=code?str.indexOf(code):-1;if(idx!==-1){if(idx>0)node.append(doc.createTextNode(str.slice(0,idx)));const bdi=doc.createElement('bdi');bdi.dir='ltr';bdi.textContent=code;node.append(bdi);if(idx+code.length<str.length)node.append(doc.createTextNode(str.slice(idx+code.length)));}else node.textContent=str;doc.body.append(node);return node;};
      add('h1',activity.title);for(const line of details)addWithCode('p',line);add('h2','المهمة');add('p',activity.guided);add('h2','نص محاولتي');add('p',ui.answer.value||'المحاولة مرفقة في صورة العمل.');add('h2','صورة الرسم أو العمل');const image=doc.createElement('img');image.src=imageData;image.alt='صورة الرسم أو العمل التي أرفقها الطالب';doc.body.append(image);add('h2','مراجعة بشرية');add('p','هذه محاولة طالب تحتاج مراجعة المعلم. لا تتضمن تصحيحًا آليًا أو درجة أو حكم إتقان.');
      blob=new Blob(['<!doctype html>\n'+doc.documentElement.outerHTML],{type:'text/html;charset=utf-8'});extension='html';
    }else{
      const text=[...details,'','المهمة:',activity.guided,'','محاولتي:',ui.answer.value,'','هذه محاولة طالب، دون تصحيح آلي أو درجة أو حكم إتقان.'].join('\n');blob=new Blob(['\uFEFF',text],{type:'text/plain;charset=utf-8'});extension='txt';
    }
    const url=URL.createObjectURL(blob);urls.add(url);
    const link=document.createElement('a');link.href=url;link.download='نافس-نشاط-'+activity.id+'.'+extension;link.hidden=true;document.body.append(link);link.click();link.remove();
    setTimeout(()=>{URL.revokeObjectURL(url);urls.delete(url);},60000);
    say(imageData?'أُرسل طلب تنزيل ملف HTML واحد يتضمن المحاولة وصورة العمل. لم تُرسل إلى الخادم.':'أُرسل طلب تنزيل نص محاولتك على هذا الجهاز. لم تُرسل الإجابة إلى الخادم.');
  };
  async function start(){
    const requested=new URLSearchParams(location.search).getAll('resource');
    if(requested.length!==1||!/^(?:R[369]|M[369]|S[69])-\d{2}$/.test(requested[0]))throw issue('رابط البطاقة غير مكتمل. افتح رمز النشاط من ملف نافس.');
    say('جارٍ تحميل مهمة البطاقة…');
    const timer=setTimeout(()=>controller.abort(),15000);let catalog;
    try{
      const response=await fetch('/portfolio-card-activities.json',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
      if(!response.ok)throw issue('تعذّر تحميل المهمة. أعد تحميل الصفحة.');
      catalog=await response.json();
    }finally{clearTimeout(timer);}
    if(!alive)return;
    if(catalog?.version!==1||!Array.isArray(catalog.activities))throw issue('تعذّر التحقق من قائمة مهام البطاقات.');
    const found=catalog.activities.filter(row=>row?.id===requested[0]);
    if(found.length!==1)throw issue('لم نعثر على مهمة هذه البطاقة. راجع رابطها في ملف نافس.');
    const row=found[0],expectedSubject={R:'reading',M:'math',S:'science'}[row.id[0]];
    if(row.grade!=='g'+row.id[1]||row.subject!==expectedSubject||!grades[row.grade]||!rubrics[row.subject]||['title','guided','remedial','extension'].some(key=>typeof row[key]!=='string'||!row[key].trim())||typeof row.prompt!=='string')throw issue('تعذّر التحقق من محتوى المهمة.');
    activity={id:row.id,grade:row.grade,subject:row.subject,title:row.title,prompt:row.prompt,guided:row.guided,remedial:row.remedial,extension:row.extension};
    ui.title.textContent=activity.title;
    const scopeCode=document.createElement('bdi');scopeCode.dir='ltr';scopeCode.textContent=activity.id;
    ui.scope.replaceChildren(document.createTextNode(grades[activity.grade]+' · '+subjects[activity.subject]+' · '),scopeCode);
    ui.scope.setAttribute('data-no-localize','');ui.prompt.textContent=activity.prompt;ui.prompt.hidden=!activity.prompt.trim();ui.guided.textContent=activity.guided;
    ui.hintText.textContent=activity.remedial;ui.hint.setAttribute('aria-expanded','false');ui.hint.setAttribute('aria-controls','card-hint-text');ui.extension.textContent=activity.extension;
    const bridge=document.getElementById('card-bridge'),practiceLink=document.getElementById('card-practice-link');
    if(bridge&&practiceLink){practiceLink.href='/#improvement/'+encodeURIComponent(activity.grade)+'/'+encodeURIComponent(activity.subject);bridge.hidden=false;}
    ui.answer.disabled=ui.image.disabled=false;buttonList.forEach(button=>{button.disabled=false;});syncActions();
    say('نشاط كتابي مفتوح يحتاج مراجعة المعلم. محاولتك تبقى في هذه الصفحة فقط؛ نزّل النص إن أردت الاحتفاظ بها.');
  }
  void start().catch(error=>{
    const bridge=document.getElementById('card-bridge');
    if(bridge&&bridge.hidden)bridge.dataset.error='1';
    if(controller.signal.aborted)say('لم يكتمل تحميل المهمة خلال المهلة. أعد تحميل الصفحة.');
    else say(error.publicMessage?error.message:'تعذّر تحميل المهمة. تحقق من الاتصال وأعد تحميل الصفحة.');
  });
})();
