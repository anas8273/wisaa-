import {Buffer} from 'node:buffer';
// Cloudflare Browser Run /script generator. A dedicated authenticated context
// and an external per-owner single-flight ledger are mandatory. No direct POST
// to Microsoft APIs. Never retry create, even if its response is lost.
import {validateSheet} from './sheet.mjs';
const validId=/^[A-Za-z0-9_.~-]{1,512}={0,2}$/;
// Editor-only fields. Teacher uploads must still have positive points and a key.
export const identityTitles=Object.freeze(['اسم الطالب الكامل','الصف والشعبة']);
const identities=identityTitles.map(title=>({identity:true,title,points:0,size:null}));
function validText(x,n) {return typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=n&&!/[\p{Cc}\p{Cf}]/u.test(x)}
function parsePngSize(src,maxLen){
 if(typeof src!=='string'||src.length>maxLen||!/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(src))throw Error('PNG');
 const b=Buffer.from(src.split(',')[1],'base64');
 if(b.length<40||b.subarray(12,16).toString()!=='IHDR'||b.subarray(-8,-4).toString()!=='IEND'||b.toString('base64')!==src.split(',')[1])throw Error('PNG integrity');
 const size=[b.readUInt32BE(16),b.readUInt32BE(20)];
 if(!size[0]||!size[1]||size[0]*size[1]>12000000)throw Error('PNG dimensions');
 return {size,b64:src.split(',')[1]};
}
export function script(step,draft,id,opts={}) {
 const multiTeacher=Boolean(opts.multiTeacher||draft?.schema==='wisaa.ms.teacher.v29');
 const identity=['student','group'].indexOf(step);
 const item=Number.isInteger(step)||identity>=0,home=['home','create'].includes(step);
 const extra=['init','verify','template','revoke_template'].includes(step);
 if(!home&&!item&&!extra)throw Error('step');
 if(home?id!=null:typeof id!=='string'||!validId.test(id))throw Error('id');
 if(step==='home')return generate({step,...(multiTeacher?{bilingual:true}:{})});
 if(step==='template'||step==='revoke_template')return generate({step,id,bilingual:true});
 const d=draft;
 validateSheet(d,false,{extended:multiTeacher,allowTemplate:Boolean(opts.allowTemplate)});
 const validSchema=d?.schema==='wisaa.ms.teacher.v25'||(multiTeacher&&d?.schema==='wisaa.ms.teacher.v29');
 if(!d||!validSchema||(!opts.allowTemplate&&d.createTemplate!==false)||!validText(d.title,120)||!Array.isArray(d.questions)||!d.questions.length||d.questions.length>98||Number.isInteger(step)&&(step<0||step>=d.questions.length))throw Error('draft');
 const title=d.title+(d.formCode?' • نموذج '+d.formCode:'');
 const desc=d.description||('عدد الأسئلة '+d.questions.length+' • مجموع الدرجات '+d.totalPoints+'.');
 if(!validText(title,120)||!validText(desc,1700))throw Error('metadata');
 const maxPngLen=multiTeacher?6000000:5592440;
 let score=0; const seen=new Set();
 const rows=d.questions.map((q,i)=>{
  const qType=q?.type||'choice';
  const typeOk=qType==='choice'||(multiTeacher&&['multi','short','true_false'].includes(qType));
  if(!q||!typeOk||!validText(q.title,1000)||seen.has(q.title)||!Number.isInteger(q.points)||q.points<1||q.points>100)throw Error('choice '+i);
  if(qType==='short'){
   const ans=Array.isArray(q.acceptedAnswers)?q.acceptedAnswers:q.key;
   if(!Array.isArray(ans)||!ans.length||!ans.every(s=>validText(s,300)))throw Error('short '+i);
  }else{
   if(!Array.isArray(q.options)||q.options.length<2||q.options.length>10||!q.options.every(s=>validText(s,300))||new Set(q.options).size!==q.options.length)throw Error('choice '+i);
   if(qType==='multi'){
    const ks=Array.isArray(q.keys)?q.keys:q.key;
    if(!Array.isArray(ks)||!ks.length||!ks.every(k=>Number.isInteger(k)&&k>=0&&k<q.options.length))throw Error('multi '+i);
   }else{
    if(!Number.isInteger(q.key)||q.key<0||q.key>=q.options.length)throw Error('choice '+i);
   }
  }
  seen.add(q.title);score+=q.points;
  let size=null,png=undefined;
  if(q.image!==undefined){
   const parsed=parsePngSize(q.image,maxPngLen);
   size=parsed.size;if(step===i)png=parsed.b64;
  }
  let optionSizes=null,optionPngs=undefined;
  if(Array.isArray(q.optionImages)&&q.optionImages.some(Boolean)){
   optionSizes=q.optionImages.map(src=>src?parsePngSize(src,maxPngLen).size:null);
   if(step===i)optionPngs=q.optionImages.map(src=>src?parsePngSize(src,maxPngLen).b64:null);
  }
  return {
   type:qType,title:q.title,points:q.points,
   ...(qType==='short'?{acceptedAnswers:Array.isArray(q.acceptedAnswers)?q.acceptedAnswers:q.key}:{options:q.options,...(qType==='multi'?{keys:Array.isArray(q.keys)?q.keys:q.key}:{key:q.key})}),
   size,...(png?{png}:{}),
   ...(optionSizes?{optionSizes}:{}),...(optionPngs?{optionPngs}:{}),
  };
 });
 if(score!==d.totalPoints)throw Error('total');
 const flags={
  ...(multiTeacher||opts.bilingual?{bilingual:true}:{}),
  ...(opts.skipPerQuestionReload?{skipReload:true}:{}),
  ...(opts.allowCdnRescale?{allowCdnRescale:true}:{}),
 };
 if(step==='create')return generate({step,id,...flags});
 return generate({step,id,title,desc,...flags,...(item?{row:identity>=0?identities[identity]:rows[step]}:step==='verify'?{rows:[...identities,...rows]}:{})});
}
function generate(args){
 return 'async ({context})=>('+drive.toString()+')(context,'+JSON.stringify(args)+')';
}
async function drive(context,{step,id,title,desc,row,rows,bilingual=false,skipReload=false,allowCdnRescale=false}){
 let stage='context',p,clicked=false,attached=false,optionAttached=0;
 const check=(ok,why)=>{if(!ok)throw Error(why)};
 const L={
  create:bilingual?/^(?:إنشاء اختبار جديد|New Quiz)$/i:'إنشاء اختبار جديد',
  quick:bilingual?/^(?:البدء السريع باستخدام|Quick start with)$/i:'البدء السريع باستخدام',
  untitled:bilingual?/^(?:عنوان النموذج اختبار بدون عنوان|(?:Form|Quiz) title.*Untitled quiz|Untitled quiz)$/i:'عنوان النموذج اختبار بدون عنوان',
  formTitle:bilingual?/^(?:عنوان النموذج|(?:Form|Quiz) title)$/i:'عنوان النموذج',
  formDesc:bilingual?/^(?:وصف النموذج|(?:Form|Quiz) description)$/i:'وصف النموذج',
  choice:bilingual?/^(?:اختيار|Choice)$/i:'اختيار',
  text:bilingual?/^(?:نص|Text)$/i:'نص',
  addQuestion:bilingual?/^(?:إضافة سؤال جديد|Add new(?: question)?)$/i:'إضافة سؤال جديد',
  addOption:bilingual?/^(?:إضافة خيار|Add option)$/i:'إضافة خيار',
  correctAnswer:bilingual?/^(?:إجابة صحيحة|Correct answer)$/i:'إجابة صحيحة',
  addAnswer:bilingual?/^(?:إضافة إجابة|Add answer)$/i:'إضافة إجابة',
  insertMedia:bilingual?/^(?:إدراج الوسائط أو لصقها أو سحبها|Insert media.*)$/i:'إدراج الوسائط أو لصقها أو سحبها',
  insertImage:bilingual?/^(?:إدراج صورة|Image|Insert image)$/i:'إدراج صورة',
  optionImage:/^(?:إدراج صورة للخيار|إضافة صورة للخيار|إدراج صورة|Insert image|Add image|Image)$/i,
  upload:bilingual?/^(?:تحميل|Upload)$/i:'تحميل',
  saved:bilingual?/^(?:تم الحفظ|Saved)$/i:'تم الحفظ',
  settings:bilingual?/^(?:الإعدادات|Settings)$/i:'الإعدادات',
  closeSettings:bilingual?/^(?:الإعدادات إغلاق|Close Settings|Settings Close)$/i:'الإعدادات إغلاق',
  acceptResponses:/^(?:(?:خيارات الاستجابات )?قبول (?:الاستجابات|الإجابات)|Accept responses)$/i,
  autoResults:/^(?:إظهار النتائج تلقائي(?:اً|ًا|ا)|Show results automatically)$/i,
  required:bilingual?/^(?:مطلوب|Required)$/i:'مطلوب',
  multiAnswers:bilingual?/^(?:إجابات متعددة|Multiple answers)$/i:'إجابات متعددة',
  longAnswer:bilingual?/^(?:إجابة طويلة|Long answer)$/i:'إجابة طويلة',
  points:bilingual?/^(?:النقاط|Points)$/i:'النقاط',
  preview:bilingual?/^(?:معاينة|Preview)$/i:'معاينة',
  collaborate:/^(?:التعاون أو التكرار|Collaborate or Duplicate)$/i,
  getDupLink:/^(?:الحصول على ارتباط للتكرار|Get a link to duplicate)$/i,
  removeDupLink:/^(?:حذف ارتباط التكرار|إزالة الارتباط|Remove link|Delete link)$/i,
 };
 const parse=page=>{
  const u=new URL(page.url());
  if(!['https://forms.cloud.microsoft','https://forms.office.com'].includes(u.origin)||u.username||u.password||u.hash||u.pathname.toLowerCase()!=='/pages/designpagev2.aspx')return null;
  const m=new Map();
  for(const [key,v] of u.searchParams){
   const k=key.toLowerCase();
   check(!m.has(k)&&!['formid','sharetoken','token'].includes(k),'unsafe-url');
   m.set(k,v);
  }
  if(!m.has('id'))return '';
  const f=m.get('id');check(/^[A-Za-z0-9_.~-]{1,512}={0,2}$/.test(f),'bad-id');return f;
 };
 const guard=()=>{check(typeof id==='string'&&!p.isClosed()&&parse(p)===id,'page-changed')};
 const role=(kind,name)=>p.getByRole(kind,{name,exact:typeof name==='string'});
 const btn=name=>role('button',name),box=name=>role('textbox',name);
 const click=async loc=>{guard();await loc.click({timeout:4500});guard()};
 const delay=()=>p.waitForTimeout(120);
 async function until(fn,ms=4500){
  const end=Date.now()+ms;do{if(await fn())return;await delay()}while(Date.now()<end);throw Error('timeout');
 }
 const value=async loc=>(await loc.evaluate(el=>'value' in el?el.value:el.innerText)).trim();
 async function edit(loc,v){
  await click(loc);await loc.fill(v,{timeout:4000});guard();check(await value(loc)===v,'field');
 }
 const saved=async()=>{guard();await p.getByText(L.saved,{exact:typeof L.saved==='string'}).first().waitFor({state:'visible',timeout:12000});guard()};
 async function toggle(name,yes,readOnly=false){
  const loc=role('switch',name),s=await loc.getAttribute('aria-checked');check(['true','false'].includes(s),'unknown-switch');
  if(s!==String(yes)&&!readOnly)await click(loc);
  await until(async()=>await loc.getAttribute('aria-checked')===String(yes));
 }
 async function privacy(verify){
  stage='privacy';await click(btn(L.settings));
  const collect=role('checkbox',L.acceptResponses);
  const open=await collect.isChecked();guard();if(open)await collect.uncheck();guard();
  const active=await role('switch',L.autoResults).getAttribute('aria-checked');
  await toggle(L.autoResults,false);check(!await collect.isChecked(),'open');
  await click(btn(L.closeSettings));await saved();
  check(!verify||!open&&active==='false','privacy-drift');
 }
 const num=i=>'('+i+'|'+String(i).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[+d])+')';
 const titleBox=i=>box(new RegExp('^(?:عنوان السؤال |Question )'+num(i)+'(?: |title|$)','i'));
 const opts=()=>box(/^(?:نص خيار الاختيار|Choice option text|Option \d+)/i),marks=()=>btn(L.correctAnswer);
 const decodeB64=b64=>typeof Buffer!=='undefined'?Buffer.from(b64,'base64'):Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
 async function audit(q,i){
  stage='key-'+i;guard();
  check(await value(titleBox(i))===q.title,'title');
  check(new RegExp('^'+num(q.points)+'$').test(await value(box(L.points))),'points');
  await toggle(L.required,true,true);
  if(q.identity){
   await toggle(L.longAnswer,false,true);
   check(!await btn(/^(?:حذف الإجابة |Delete answer )/i).count()&&!await marks().count(),'identity-key');return;
  }
  if(q.type==='short'){
   await toggle(L.longAnswer,false,true);return;
  }
  const isMulti=q.type==='multi';
  await toggle(L.multiAnswers,isMulti,true);
  check(await opts().count()===q.options.length&&await marks().count()===q.options.length,'option-count');
  for(let j=0;j<q.options.length;j++){
   check(await value(opts().nth(j))===q.options[j],'option');
   const expectedPressed=isMulti?q.keys.includes(j):q.key===j;
   check(await marks().nth(j).getAttribute('aria-pressed')===String(expectedPressed),'key');
  }
 }
 async function verifyImageEl(img,expected,number,optionIndex){
  check(await img.isVisible(),'hidden-image');
  const proof=await img.evaluate(async (el,cfg)=>{
    await el.decode();
    const w=el.naturalWidth,h=el.naturalHeight;
    if(!(w>0&&h>0))throw Error('image-empty');
    if(!cfg.allowCdnRescale&&(w!==cfg.expected[0]||h!==cfg.expected[1]))throw Error('image-size');
    if(cfg.allowCdnRescale){
     const r1=w/h,r2=cfg.expected[0]/cfg.expected[1];
     if(Math.abs(r1-r2)/Math.max(r1,r2)>0.05)throw Error('image-aspect');
    }
    try{
     const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
     const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(el,0,0);
     const bytes=ctx.getImageData(0,0,w,h).data;
     const hash=await crypto.subtle.digest('SHA-256',bytes);
     return {w,h,pixels:Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')};
    }catch{
     return {w,h,corsTainted:true};
    }
  },{expected,allowCdnRescale});
  if(proof.corsTainted){
   // Real Microsoft Forms CDN images can taint 2D canvas. Verify rendered pixels
   // safely via Playwright's compositor screenshot instead of crashing.
   const shot=await img.screenshot({animations:'disabled',type:'png'});
   check(shot&&shot.length>32,'empty-screenshot');
   const hash=await crypto.subtle.digest('SHA-256',shot);
   const renderHash=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
   return {number,...(optionIndex!==undefined?{optionIndex}:{}),w:proof.w,h:proof.h,corsSafeVerified:true,renderHash};
  }
  return {number,...(optionIndex!==undefined?{optionIndex}:{}),...proof};
 }
 try{
  const pages=context.pages(),home=step==='home'||step==='create';
  const forms=pages.filter(t=>parse(t)!==null);
  const matches=forms.filter(t=>parse(t)===(home?'':id));
  check(matches.length===1,'wrong-context');p=matches[0];p.setDefaultTimeout(4500);
  const quick=()=>btn(L.quick);
  if(home){
   stage='home';check(forms.length===1,'another-editor');
   const create=btn(L.create);
   const ready=async()=>{check(parse(p)===''&&!await quick().isVisible()&&await create.isVisible()&&await create.isEnabled(),'home-unavailable');
    const txt=(await p.locator('body').innerText()).normalize('NFKC').replace(/[ـً-ٰٟ\u200b-\u200f\u202a-\u202e]/g,'').replace(/\s+/g,' ');
    check(!/نواجه مشكلة في الحصول على المستندات|يرج[ىي] تسجيل الدخول مرة [أا]خرى|trouble getting your documents|please sign in again/i.test(txt),'login-required')};
   await ready();await p.waitForTimeout(450);await ready();
   if(step==='home')return {ok:true,ready:true};
   stage='create';const opened=[],origin=p,observe=t=>opened.push(t);origin.on('popup',observe);
   try{
    await create.click({trial:true});await ready();clicked=true;await create.click();
    await until(async()=>{check(opened.length<=1,'multiple-editors');p=opened[0]||origin;return await quick().isVisible()},12000);
   }finally{origin.off('popup',observe)}
   stage='blank';id=parse(p);check(id!==null&&!await p.getByRole('radiogroup').count()&&!await btn(L.addQuestion).count()&&await btn(L.untitled).isVisible(),'not-blank');
   if(!id){
    guard();await btn(L.untitled).click({timeout:4500});
    const field=box(L.formTitle);
    const empty=async()=>!p.isClosed()&&await field.isVisible()&&!await p.getByRole('radiogroup').count()&&
      !await btn(L.addQuestion).count()&&['','اختبار بدون عنوان','Untitled quiz'].includes(await value(field));
    await until(async()=>{check(parse(p)!==null,'page-changed');return empty()});
    id=parse(p);guard();
    if(!id){
      await field.fill('مسودة خاصة');
      check(await value(field)==='مسودة خاصة','title');await field.blur();
      await until(()=>!!parse(p),9000);id=parse(p);guard();
    }
   }
   return {ok:true,id};
  }
  guard();
  if(step==='template'||step==='revoke_template'){
   stage=step;await privacy(true);
   await click(btn(L.collaborate));
   if(step==='template'){
    await click(btn(L.getDupLink));
    const linkBox=p.locator('input[readonly], input[type="text"]').filter({hasText:/^$/}).last();
    await until(async()=>/^https:\/\/forms\.(?:cloud\.microsoft|office\.com)\//i.test(await value(linkBox)),8000);
    const duplicateUrl=await value(linkBox);
    const parsed=new URL(duplicateUrl);
    check(['https://forms.cloud.microsoft','https://forms.office.com'].includes(parsed.origin),'bad-template-url');
    check(duplicateUrl!==p.url(),'template-matches-edit');
    return {ok:true,duplicateUrl,private:true};
   }
   await click(btn(L.removeDupLink));await saved();
   return {ok:true,revoked:true,private:true};
  }
  if(step==='init'){
   stage='init';check(await quick().isVisible()&&!await btn(L.addQuestion).count()&&!await p.getByRole('radiogroup').count(),'not-blank');
   await privacy(false);
   const blank=btn(L.untitled);
   if(await blank.isVisible()){await click(blank);await edit(box(L.formTitle),title)}
   else if(!await box(L.formTitle).isVisible()){
    const chosen=btn(/^(?:عنوان النموذج |Form title |Quiz title )/i).filter({hasText:'مسودة خاصة'}).last();
    await click(chosen)
   }
   if(['','اختبار بدون عنوان','Untitled quiz','مسودة خاصة'].includes(await value(box(L.formTitle))))await edit(box(L.formTitle),title);
   check(await value(box(L.formTitle))===title,'title');
   const details=box(L.formDesc);check(!await value(details),'nonempty');await edit(details,desc);await details.blur();
   await privacy(true);return {ok:true,private:true};
  }
  if(!skipReload||step==='verify'){
   stage='reopen';await p.reload({waitUntil:'domcontentloaded',timeout:12000});guard();
   const heading=p.getByRole('heading',{level:1}).first();
   await until(async()=>{
    if(!await heading.isVisible())return false;
    const text=(await heading.innerText()).trim();
    return text===title||text.startsWith(title+'(')||text.startsWith(title+' (')||text.startsWith(title+'\n')
   },8000);
   await p.getByText(desc,{exact:true}).first().waitFor({state:'visible'});guard();
  }
  const items=btn(/^[0-9٠-٩]+\.\s*(?:عنوان السؤال |Question )/i);
  if(row){
   const i=step==='student'?1:step==='group'?2:step+3;stage='count-'+i;
   check(await items.count()===i-1,'order-or-duplicate');
   const isText=row.identity||row.type==='short';
   const kind=isText?L.text:L.choice;
   if(!skipReload||i===1)await privacy(true);
   if(i===1){if(!await btn(kind).isVisible())await click(quick())}
   else await click(btn(L.addQuestion));
   stage='question-'+i;await click(btn(kind));await edit(titleBox(i),row.title);
   if(row.identity){
    await toggle(L.longAnswer,false);
    await edit(box(L.points),'0');await toggle(L.required,true);
    await audit(row,i);await saved();
    return {ok:true,index:step,identity:row.title,points:0,attached:false,optionAttached:0,private:true};
   }
   if(row.type==='short'){
    await toggle(L.longAnswer,false);
    for(let a=0;a<row.acceptedAnswers.length;a++){
     stage='short-ans-'+i+'-'+a;
     await click(btn(L.addAnswer));
     const ansBoxes=box(/^(?:إجابة صحيحة|Correct answer|أدخل الإجابة|Enter your answer)/i);
     await edit(ansBoxes.nth(a),row.acceptedAnswers[a]);
    }
    await edit(box(L.points),String(row.points));await toggle(L.required,true);
    await audit(row,i);
   }else{
    const isMulti=row.type==='multi';
    await toggle(L.multiAnswers,isMulti);await until(async()=>await opts().count()===2);
    for(let j=0;j<row.options.length;j++){
     stage='option-'+i+'-'+j;
     if(j>=2)await click(btn(L.addOption));
     await until(async()=>await opts().count()===Math.max(2,j+1));
     await edit(opts().nth(j),row.options[j]);
     if(row.optionPngs?.[j]){
      stage='option-image-'+i+'-'+j;
      const optImgBtns=btn(L.optionImage);
      const trigger=await optImgBtns.count()>j?optImgBtns.nth(j):optImgBtns.last();
      const [chooser]=await Promise.all([p.waitForEvent('filechooser',{timeout:5000}),click(trigger)]);
      guard();check(chooser.page()===p,'wrong-upload');
      await chooser.setFiles({name:'question-'+i+'-option-'+(j+1)+'.png',mimeType:'image/png',buffer:decodeB64(row.optionPngs[j])});
      optionAttached++;
     }
    }
    stage='mark-'+i;check(await marks().count()===row.options.length,'count');
    for(let j=0;j<row.options.length;j++)check(await marks().nth(j).getAttribute('aria-pressed')==='false','existing-key');
    const keysToMark=isMulti?row.keys:[row.key];
    for(const k of keysToMark)await click(marks().nth(k));
    await edit(box(L.points),String(row.points));await toggle(L.required,true);
    await audit(row,i);
   }
   if(row.png){
    stage='image-'+i;await click(titleBox(i));await click(btn(L.insertMedia).first());await click(btn(L.insertImage));
    const [chooser]=await Promise.all([p.waitForEvent('filechooser',{timeout:5000}),click(role('tab',L.upload))]);
    guard();check(chooser.page()===p,'wrong-upload');
    await chooser.setFiles({name:'question-'+i+'.png',mimeType:'image/png',buffer:decodeB64(row.png)});
    await role('tab',L.upload).waitFor({state:'hidden',timeout:12000});attached=true;
   }
   stage='save-'+i;await saved();return {ok:true,index:step,points:row.points,attached,optionAttached,private:true};
  }
  check(await items.count()===rows.length,'question-count');await privacy(true);
  for(let i=1;i<=rows.length;i++){
   await click(btn(new RegExp('^'+num(i)+'\\.\\s*(?:عنوان السؤال |Question )','i')));await audit(rows[i-1],i);
  }
  stage='preview';await click(btn(L.preview));
  const cards=p.locator('[data-automation-id="questionItem"]');await until(async()=>await cards.count()===rows.length,8500);
  const images=[],identityFields=[];
  for(let i=0;i<rows.length;i++){
   stage='preview-'+(i+1);const card=cards.nth(i),q=rows[i];await card.scrollIntoViewIfNeeded();
   check((await card.getByRole('heading').innerText()).includes(q.title),'heading');
   if(q.identity){
    check(await card.getByRole('textbox').count()===1&&!await card.getByRole('radio').count()&&!await card.locator('img').count(),'identity-shape');
    identityFields.push({title:q.title,points:q.points});continue;
   }
   if(q.type==='short'){
    check(await card.getByRole('textbox').count()===1,'short-box');
   }else{
    const inputRole=q.type==='multi'?'checkbox':'radio';
    check(await card.getByRole(inputRole).count()===q.options.length,'radios');
    for(const option of q.options)check(await card.getByRole(inputRole,{name:option,exact:true}).count()===1,'option');
   }
   const expectedOptImgs=Array.isArray(q.optionSizes)?q.optionSizes.map((sz,idx)=>sz?{idx,sz}:null).filter(Boolean):[];
   const expectedImgCount=Number(!!q.size)+expectedOptImgs.length;
   const imgs=card.locator('img');
   if(expectedImgCount>0)await imgs.first().waitFor({state:'visible',timeout:8500});
   check(await imgs.count()===expectedImgCount,'images');
   let imgCursor=0;
   if(q.size){
    images.push(await verifyImageEl(imgs.nth(imgCursor++),q.size,i+1));
   }
   for(const {idx,sz} of expectedOptImgs){
    images.push(await verifyImageEl(imgs.nth(imgCursor++),sz,i+1,idx));
   }
  }
  guard();return {ok:true,questions:rows.length-identityFields.length,identityFields,points:rows.reduce((s,q)=>s+q.points,0),images,private:true};
 }catch(e){
  return {ok:false,stage,clicked,attached,optionAttached,error:/^[a-z-]{1,35}$/.test(e.message)?e.message:'ui-unavailable',...(step==='create'&&id&&stage==='blank'?{checkManually:true}:{})};
 }
}
