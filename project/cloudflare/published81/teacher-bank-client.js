(() => {
 const base='/api/classroom/teacher-bank';
 const pick=name=>document.getElementById('bank-'+name);
 const filter=pick('filter'),editor=pick('editor'),items=pick('items');
 const errors={
  login_required:'سجّل الدخول من لوحة المعلم، ثم عُد إلى بنك أسئلتك.',
  subscription_required:'يمكنك الاطلاع على أسئلتك. الإضافة والتعديل متاحان عند تفعيل استحقاق المعلم.',
  duplicate_options:'أدخل أربعة خيارات مختلفة.',
  invalid_question:'راجع نص السؤال والخيارات والمهارة والمجال.',
  invalid_question_stimulus:'راجع الرسم المختار أو عنوان الجدول وخاناته قبل الحفظ.',
  question_changed_or_capacity:'تغيّر السؤال من نافذة أخرى أو امتلأ المسار. اعرض القائمة من جديد.',
  question_archived:'أعد السؤال من الأرشيف قبل تعديله.',
 };
 const grades={g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'};
 const subjects={math:'الرياضيات',reading:'القراءة',science:'العلوم'};
 let csrf,active=false,offset=0,editing=null,pendingId=null,path,requestSequence=0,figures=[],originalDraft='';
 let ownerId=null,focusCheck=0,checkingOwner=false,returnFocus=null;
 const status=message=>{pick('status').textContent=message;};
 const resumeMessage='تغيّرت جلسة المعلم. سجّل الدخول بالحساب الذي بدأت به، ثم اضغط متابعة لاستعادة عملك في هذه النافذة.';
 function suspendSession(){
  focusCheck++;
  checkingOwner=false;
  returnFocus=null;
  requestSequence++;
  pick('workspace').hidden=true;
  pick('session').hidden=false;
  status(resumeMessage);
  pick('resume-session').focus();
 }
 async function checkReturningOwner(){
  if(!ownerId || document.hidden || !pick('session').hidden)return;
  const sequence=++focusCheck;
  if(pick('workspace').contains(document.activeElement))returnFocus=document.activeElement;
  checkingOwner=true;
  pick('workspace').hidden=true;
  try{
   const account=await call('/context');
   if(sequence!==focusCheck)return;
   if(account.ownerId!==ownerId || account.active!==active){suspendSession();return;}
   csrf=account.csrf;
   pick('workspace').hidden=false;
   if(returnFocus?.isConnected && document.activeElement===document.body)returnFocus.focus({preventScroll:true});
   returnFocus=null;
  }catch(error){
   if(sequence!==focusCheck)return;
   suspendSession();
   status(error.message+' اضغط متابعة بعد عودة الاتصال.');
  }finally{if(sequence===focusCheck)checkingOwner=false;}
 }
 window.addEventListener('focus',checkReturningOwner);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkReturningOwner();});
 window.addEventListener('pageshow',event=>{if(event.persisted)checkReturningOwner();});
 const fields=form=>Object.fromEntries(new FormData(form));
 const button=(label,action)=>{
  const control=document.createElement('button');
  control.type='button';
  control.className='secondary';
  control.textContent=label;
  control.onclick=action;
  return control;
 };
 const element=(name,text)=>{
  const node=document.createElement(name);
  node.textContent=text;
  return node;
 };
 const grid=pick('grid'),number=value=>Number(value).toLocaleString('ar-SA-u-nu-arab');
 function readGrid(){
  const values=row=>Array.from(row.cells,cell=>cell.firstElementChild.value);
  return {columns:values(grid.tHead.rows[0]),rows:Array.from(grid.tBodies[0].rows,values)};
 }
 function fillGrid(columns=['',''],rows=[['',''],['','']]){
  grid.replaceChildren();
  const head=grid.createTHead().insertRow(),body=grid.createTBody();
  const cellInput=(cell,value,label,max)=>{
   const input=document.createElement('input');
   input.value=value;input.maxLength=max;input.required=true;input.setAttribute('aria-label',label);
   cell.append(input);
  };
  columns.forEach((value,i)=>{const cell=document.createElement('th');cell.scope='col';head.append(cell);
   cellInput(cell,value,'عنوان العمود '+number(i+1),60);});
  rows.forEach((values,i)=>{const row=body.insertRow();values.forEach((value,j)=>
   cellInput(row.insertCell(),value,'الصف '+number(i+1)+'، العمود '+number(j+1),80));});
  pick('add-row').disabled=rows.length>=12;
  pick('drop-row').disabled=rows.length<=1;
  pick('add-column').disabled=columns.length>=6;
  pick('drop-column').disabled=columns.length<=1;
 }
 const firstEmpty=()=>grid.querySelector('input:invalid');
 function resizeGrid(rowChange,columnChange){
  const {columns,rows}=readGrid();
  if(rowChange===1&&rows.length<12)rows.push(columns.map(()=>''));
  if(rowChange===-1&&rows.length>1)rows.pop();
  if(columnChange===1&&columns.length<6){columns.push('');rows.forEach(row=>row.push(''));}
  if(columnChange===-1&&columns.length>1){columns.pop();rows.forEach(row=>row.pop());}
  fillGrid(columns,rows);preview();
  if(rowChange===1||columnChange===1)firstEmpty()?.focus();
 }
 pick('add-row').onclick=()=>resizeGrid(1,0);
 pick('drop-row').onclick=()=>resizeGrid(-1,0);
 pick('add-column').onclick=()=>resizeGrid(0,1);
 pick('drop-column').onclick=()=>resizeGrid(0,-1);
 function populateFigure(){
  const figure=figures.find(item=>item.src===editor.elements.figure.value);
  editor.elements.figureAlt.value=figure?.alt||'';
  editor.elements.figureCaption.value=figure?.label||'';
 }
 function stimulus(){
  const e=editor.elements;
  if(e.visualType.value==='image')return {type:'image',src:e.figure.value,alt:e.figureAlt.value.trim(),caption:e.figureCaption.value.trim()};
  if(e.visualType.value==='table')return {type:'table',caption:e.tableCaption.value.trim(),...readGrid()};
  return null;
 }
 function preview(){
  const e=editor.elements,visual=stimulus(),prompt=[e.question.value,e.equation.value].filter(Boolean).join('\n');
  pick('preview').hidden=!visual&&!e.equation.value;
  const target=pick('prompt-preview');
  if(window.NafsText)target.innerHTML=window.NafsText.format(prompt);else target.textContent=prompt;
  const display=window.NafsQuestionVisuals;
  pick('visual-preview').innerHTML=display?.validate(visual)?display.render({stimulus:visual}):'';
 }
 function syncVisual(){
  for(const type of ['image','table']){
   const panel=pick(type);
   panel.hidden=panel.disabled=editor.elements.visualType.value!==type;
  }
  preview();
 }
 function fillMaterial(item={}){
  const e=editor.elements,visual=item.stimulus;
  e.equation.value=item.equation||'';
  e.visualType.value=visual?.type||'';
  if(visual?.type==='image'){e.figure.value=visual.src;e.figureAlt.value=visual.alt;e.figureCaption.value=visual.caption||'';}
  else{e.figure.selectedIndex=0;populateFigure();}
  e.tableCaption.value=visual?.type==='table'?visual.caption:'';
  if(visual?.type==='table')fillGrid(visual.columns,visual.rows);else fillGrid();
  syncVisual();
 }
 editor.elements.figure.onchange=()=>{populateFigure();preview();};
 editor.elements.visualType.onchange=syncVisual;
 editor.addEventListener('input',preview);
 async function call(route,method='GET',data) {
  let reply,body;
  try{
   reply=await fetch(base+route,{method,credentials:'same-origin',cache:'no-store',
    ...(data?{headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(data)}:{})});
   body=await reply.json();
  }catch{throw Error('تعذّر تلقّي رد الخدمة. تحقّق من الاتصال وأعد المحاولة.');}
  if(!reply.ok){
   if(ownerId && (reply.status===401 || body.error==='csrf_rejected')){
    suspendSession();
    throw Error(resumeMessage);
   }
   throw Error(errors[body.error]||'تعذر إتمام الإجراء. حاول مجددًا.');
  }
  return body;
 }
 function questionData() {
  const {grade,subject}=editing||path;
  const value=name=>editor.elements.namedItem(name).value;
  return {grade,subject,question:value('question'),options:['option1','option2','option3','option4'].map(value),
   correct:Number(value('correct')),explanation:value('explanation'),skill:value('skill'),group:value('group'),
   stimulus:stimulus(),equation:value('equation').trim()};
 }
 function allowDraftReplacement() {
  if(editor.hidden || JSON.stringify(questionData())===originalDraft)return true;
  if(window.confirm('لديك تعديلات غير محفوظة على السؤال. هل تريد تجاهلها ومتابعة الإجراء؟'))return true;
  status('بقيت مسودة السؤال في القائمة الحالية.');
  editor.elements.question.focus();
  return false;
 }
 function writableControls() {
  return [...filter.elements,...editor.elements,...items.querySelectorAll('button'),pick('prev'),pick('next')].filter(control=>!control.disabled);
 }
 function resetEditor() {
  editing=null;
  pendingId=null;
  editor.reset();
  fillMaterial();
  pick('editor-title').textContent='إضافة سؤال';
  pick('clear').hidden=true;
  editor.hidden=!active||path.archived==='1';
  pick('editor-path').textContent=grades[path.grade]+' · '+subjects[path.subject];
  originalDraft=JSON.stringify(questionData());
 }
 function edit(item) {
  if(editing?.id===item.id){editor.elements.question.focus();return;}
  if(!allowDraftReplacement())return;
  editing=item;
  pendingId=null;
  for(const field of ['question','correct','explanation','skill','group'])editor.elements[field].value=item[field];
  item.options.forEach((option,index)=>{editor.elements['option'+(index+1)].value=option;});
  fillMaterial(item);
  pick('editor-title').textContent='تعديل السؤال';
  pick('clear').hidden=false;
  originalDraft=JSON.stringify(questionData());
  editor.elements.question.focus();
 }
 async function archive(item,control) {
  if(editing?.id===item.id && !allowDraftReplacement())return;
  const hadFocus=document.activeElement===control;
  const controls=writableControls();
  for(const field of controls)field.disabled=true;
  try {
   await call('/'+item.id,'PATCH',{revision:item.revision,archived:!item.archived});
   if(editing?.id===item.id)resetEditor();
   await load(item.archived?'استُعيد السؤال إلى البنك.':'أُرشف السؤال. تبقى نسخته في التكليفات السابقة.');
  } catch(error) {
   status(error.message);
  } finally {
   for(const field of controls)field.disabled=false;
   if(hadFocus&&document.activeElement===document.body){
    (control.isConnected?control:pick('items-title')).focus();
   }
  }
 }
 async function load(confirmed='') {
  const sequence=++requestSequence;
  if(confirmed)status(confirmed);
  const query=new URLSearchParams({...path,offset});
  let result;
  try{result=await call('?'+query);}
  catch(error){
   if(sequence===requestSequence)status([confirmed,error.message,'لتحديث القائمة، اضغط «عرض الأسئلة».'].filter(Boolean).join(' '));
   return;
  }
  if(sequence!==requestSequence)return;
  if(ownerId && result.ownerId!==ownerId){suspendSession();return;}
  items.replaceChildren();
  for(const item of result.items){
   const card=element('li','');
   const metadata=element('small',item.group+' · '+item.skill);
   metadata.className='skill';
   card.append(element('p',item.question),metadata);
   if(item.equation||item.stimulus){
    const extra=element('details',''),summary=element('summary','اعرض معطيات السؤال');
    extra.append(summary);
    if(item.equation){const math=element('p',item.equation);if(window.NafsText)math.innerHTML=window.NafsText.format(item.equation);extra.append(math);}
    if(item.stimulus&&window.NafsQuestionVisuals){const block=element('div','');block.innerHTML=window.NafsQuestionVisuals.render(item);extra.append(block);}
    card.append(extra);
   }
   if(active){
    const actions=document.createElement('div');
    actions.className='actions';
    if(!item.archived){
     const editItem=button('تعديل السؤال',()=>edit(item));
     editItem.dataset.editBankItem=item.id;
     actions.append(editItem);
    }
    actions.append(button(item.archived?'استعد السؤال':'أرشف السؤال',event=>archive(item,event.currentTarget)));
    card.append(actions);
   }
   items.append(card);
  }
  if(!result.items.length)items.append(element('li','لا توجد أسئلة في هذه القائمة.'));
  pick('prev').hidden=offset===0;
  pick('next').hidden=!result.hasMore;
  status(confirmed||(!active?errors.subscription_required:''));
 }
 const safeLoad=()=>load().catch(error=>status(error.message));
 filter.elements.grade.addEventListener('change',()=>{
  const science=filter.elements.subject.querySelector('[value="science"]');
  const isG3=filter.elements.grade.value==='g3';
  science.disabled=isG3;
  science.hidden=isG3;
  if(isG3&&science.selected)filter.elements.subject.value='math';
 });
 filter.elements.grade.dispatchEvent(new Event('change'));
 filter.onsubmit=event=>{
  event.preventDefault();
  const next=fields(filter);
  const changed=Object.keys(next).some(key=>next[key]!==path[key]);
  if(changed && !allowDraftReplacement()){
   filter.elements.grade.value=path.grade;
   filter.elements.grade.dispatchEvent(new Event('change'));
   filter.elements.subject.value=path.subject;
   filter.elements.archived.value=path.archived;
   return;
  }
  path=next;
  offset=0;
  if(changed)resetEditor();
  items.replaceChildren();
  pick('prev').hidden=true;
  pick('next').hidden=true;
  safeLoad();
 };
 pick('clear').onclick=()=>{
  if(!allowDraftReplacement())return;
  const previouslyEdited=[...items.querySelectorAll('[data-edit-bank-item]')].find(control=>control.dataset.editBankItem===editing?.id);
  resetEditor();
  (previouslyEdited||editor.elements.question).focus();
 };
 pick('prev').onclick=()=>{offset=Math.max(0,offset-25);safeLoad();};
 pick('next').onclick=()=>{offset+=25;safeLoad();};
 editor.onsubmit=async event=>{
  event.preventDefault();
  if(checkingOwner || pick('workspace').hidden)return;
  const data=questionData();
  const key=JSON.stringify(data);
  if(!editing&&pendingId?.key!==key)pendingId={key,id:'tq-'+crypto.randomUUID().replaceAll('-','')};
  const controls=writableControls();
  const submitter=event.submitter;
  const hadFocus=editor.contains(document.activeElement);
  let saved=false;
  for(const control of controls)control.disabled=true;
  try {
   if(editing)await call('/'+editing.id,'PUT',{...data,revision:editing.revision});
   else await call('','POST',{...data,id:pendingId.id});
   saved=true;
   offset=0;
   resetEditor();
   await load('حُفظ السؤال. يمكنك اختياره الآن في منشئ التكليف.');
  } catch(error) {
   status(error.message);
  } finally {
   for(const control of controls)control.disabled=false;
   syncVisual();
   if(hadFocus&&document.activeElement===document.body)(saved?editor.elements.question:submitter||editor.elements.question).focus();
  }
 };
 pick('resume-session').onclick=async event=>{
  const control=event.currentTarget;
  if(control.getAttribute('aria-disabled')==='true')return;
  control.setAttribute('aria-disabled','true');
  try{
   const context=await call('/context');
   if(context.ownerId!==ownerId){
    status('الحساب المفتوح مختلف. عُد إلى حسابك الأول ثم اضغط متابعة. بقي العمل في هذه النافذة.');
    return;
   }
   if(!context.active){status(errors.subscription_required);return;}
   csrf=context.csrf;
   pick('session').hidden=true;
   pick('workspace').hidden=false;
   await load('استُعيدت جلسة المعلم. راجع السؤال ثم احفظه عند اكتماله.');
   if(!pick('workspace').hidden)(editor.hidden?filter.elements.grade:editor.elements.question).focus();
  }catch(error){status(error.message);}
  finally{control.removeAttribute('aria-disabled');}
 };
 call('/context').then(context=>{
  ownerId=context.ownerId;
  csrf=context.csrf;
  active=context.active;
  figures=context.figures||[];
  for(const figure of figures)editor.elements.figure.add(new Option(figure.label,figure.src));
  path=fields(filter);
  const guestCard=pick('guest-card');if(guestCard)guestCard.hidden=true;
  pick('workspace').hidden=false;
  resetEditor();
  status(active?'':errors.subscription_required);
  return load();
 }).catch(error=>status(error.message));
})();
