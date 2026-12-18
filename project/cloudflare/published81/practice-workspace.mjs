import {parse} from 'acorn';
import {patchQuickTrialProgression} from './answer-progression.mjs';

function practiceWorkspace() {
 const workspaceKey='nafs-saved-practice-v1';
 let workspaceMode='solve',workspaceRequestId='';

 function workspacePayload(model) {
  const {grade,subject,count,ids,title,customTitle,paperLayout,paperPurpose}=model;
  return {v:1,grade,subject,count,ids,title,customTitle:customTitle||'',paperLayout:paperLayout||'sidebar',paperPurpose:paperPurpose||'test'};
 }

 function refreshWorkspaceSave(saved=workspaceDraft()) {
  const node=$('#easy-save-state');
  if(!node||!draft)return;
  const current=saved.state==='ready'&&JSON.stringify(workspacePayload(saved.value))===JSON.stringify(workspacePayload(draft));
  node.textContent=saved.state==='unavailable'?'تعذّر الوصول إلى التخزين على هذا المتصفح.':
   current?'هذه النسخة محفوظة في هذا المتصفح.':
   saved.state==='ready'?'النموذج المفتوح يختلف عن المسودة المحفوظة. احفظه لتحديثها.':'احفظ النموذج للرجوع إليه لاحقًا من هذا المتصفح.';
 }

 function workspaceDraft() {
  try {
   const raw=localStorage.getItem(workspaceKey);
   if(!raw)return {state:'empty'};
   if(raw.length>24000)return {state:'obsolete'};
   try {
    const value=JSON.parse(raw);
    if(value?.v===1&&typeof value.title==='string'&&value.title.length<=300&&typeof value.customTitle==='string'&&value.customTitle.length<=300&&
      ['classic','sidebar','mono'].includes(value.paperLayout)&&['test','practice','worksheet'].includes(value.paperPurpose)&&
      Object.hasOwn(grades,value.grade)&&Object.hasOwn(subjects,value.subject)&&
      !(value.grade==='g3'&&value.subject==='science')&&[10,20,30].includes(value.count)&&
      Array.isArray(value.ids)&&value.ids.length===value.count&&new Set(value.ids).size===value.count&&
      value.ids.every(id=>typeof id==='string'&&bank.some(q=>q.id===id&&q.grade===value.grade&&q.subject===value.subject)))
     return {state:'ready',value:{v:1,grade:value.grade,subject:value.subject,count:value.count,ids:[...value.ids],title:value.title,customTitle:value.customTitle,paperLayout:value.paperLayout,paperPurpose:value.paperPurpose}};
   }catch{}
   return {state:'obsolete'};
  }catch{return {state:'unavailable'};}
 }

 function setWorkspaceMode(mode) {
  if(!['solve','paper','teacher'].includes(mode))return;
  workspaceMode=mode;
  const previewVisible=!$('#easy-preview').hidden;
  $('#easy-steps').hidden=previewVisible;
  if(previewVisible)step(mode==='teacher'?3:2);
  $('#easy-paper').hidden=mode!=='solve';
  $('#easy-paper-tools').hidden=mode!=='paper';
  $('#easy-teacher-tools').hidden=mode!=='teacher';
  $('#easy-workspace-modes').querySelectorAll('button').forEach(button=>{
   button.setAttribute('aria-selected',String(button.dataset.mode===mode));
   button.tabIndex=button.dataset.mode===mode?0:-1;
  });
 }

 function refreshWorkspace() {
  if(draft&&workspaceRequestId!==draft.requestId){workspaceRequestId=draft.requestId;workspaceMode='solve';}
  const saved=workspaceDraft(),message=$('#easy-saved-status');
  $('#easy-saved-drafts').hidden=saved.state==='empty';
  message.textContent={
   empty:'',
   obsolete:'تغيّر بنك الأسئلة أو تعذّرت قراءة المسودة. يمكنك حذفها أو حفظ نموذج جديد.',
   unavailable:'التخزين المحلي غير متاح في هذا المتصفح.',
   ready:saved.value?paperDisplayTitle(saved.value)+' · عدد الأسئلة: '+num(saved.value.count):'',
  }[saved.state];
  $('#easy-restore').hidden=saved.state!=='ready';
  $('#easy-remove-saved').hidden=!['ready','obsolete'].includes(saved.state);
  $('#easy-save-local').disabled=saved.state==='unavailable';
  if(draft&&!$('#easy-preview').hidden)syncWorkspacePurpose(draft.paperPurpose||'test');
  refreshWorkspaceSave(saved);
  $('#easy-pdf').textContent='تنزيل ورقة الطالب PDF';
  $('#easy-print').textContent='طباعة ورقة الطالب';
  setWorkspaceMode(workspaceMode);
 }

 function syncWorkspacePurpose(purpose) {
  $('#easy-model-purpose').value=purpose;
  $('#easy-paper-purpose').value=purpose;
  $('#easy-generate').textContent=purpose==='practice'?'جهّز التدريب':purpose==='worksheet'?'جهّز ورقة العمل':'جهّز الاختبار';
 }

 function mountPracticeWorkspace() {
  if($('#easy-workspace-modes'))return;
  const preview=$('#easy-preview'),top=preview.querySelector('.easy-preview-top');
  const purpose=document.createElement('label');
  purpose.className='easy-field easy-model-purpose';
  purpose.innerHTML='نوع النموذج<select id="easy-model-purpose"><option value="test">اختبار تدريبي</option><option value="practice">تدريبات</option><option value="worksheet">ورقة عمل</option></select>';
  const gradeRow=$('#easy-grade').closest?.('label')?.parentElement;
  (gradeRow||$('#easy-form')).append(purpose);
  $('#easy-model-purpose').value='test';
  $('#easy-model-purpose').onchange=event=>syncWorkspacePurpose(event.target.value);
  const modes=document.createElement('div');
  modes.id='easy-workspace-modes';
  modes.setAttribute('role','tablist');
  modes.setAttribute('aria-label','طريقة استخدام النموذج');
  for(const [mode,label] of [['solve','حل الأسئلة'],['paper','الورقة والطباعة'],['teacher','أدوات المعلم']]){
   const button=document.createElement('button');
   button.type='button';button.dataset.mode=mode;button.textContent=label;
   button.id='easy-mode-'+mode;button.setAttribute('role','tab');
   button.setAttribute('aria-controls',{solve:'easy-paper',paper:'easy-paper-tools',teacher:'easy-teacher-tools'}[mode]);
   button.onclick=()=>setWorkspaceMode(mode);
   button.onkeydown=event=>{
    const buttons=[...modes.querySelectorAll('button')],index=buttons.indexOf(button);
    const next=event.key==='ArrowLeft'?(index+1)%buttons.length:event.key==='ArrowRight'?(index+buttons.length-1)%buttons.length:event.key==='Home'?0:event.key==='End'?buttons.length-1:-1;
    if(next<0)return;event.preventDefault();setWorkspaceMode(buttons[next].dataset.mode);buttons[next].focus();
   };
   modes.append(button);
  }
  const tools=document.createElement('div');
  tools.id='easy-paper-tools';
  tools.append($('#easy-paper-settings'),$('#easy-pdf').parentElement);
  top.after(modes,tools);
  for(const [mode,id] of [['solve','easy-paper'],['paper','easy-paper-tools'],['teacher','easy-teacher-tools']]){
   const panel=$('#'+id);panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','easy-mode-'+mode);
  }
  const save=document.createElement('button');
  save.type='button';save.id='easy-save-local';save.textContent='حفظ المسودة';
  const actions=document.createElement('div');
  actions.className='easy-preview-actions';
  actions.append($('#easy-edit'),save);
  const saveState=document.createElement('p');
  saveState.id='easy-save-state';saveState.setAttribute('role','status');
  top.append(actions,saveState);
  save.onclick=()=>{
   if(!draft)return;
   try{
    localStorage.setItem(workspaceKey,JSON.stringify(workspacePayload(draft)));
    status('حُفظ ترتيب الأسئلة وتنسيق الورقة في هذا المتصفح.');
    refreshWorkspace();
   }catch{saveState.textContent='تعذّر حفظ المسودة. النموذج الحالي ما زال مفتوحًا.';status('تعذّر حفظ المسودة على هذا المتصفح. التدريب الحالي ما زال مفتوحًا.',true);}
  };

  const saved=document.createElement('section');
  saved.id='easy-saved-drafts';
  saved.className='easy-local-drafts';
  saved.hidden=true;
  saved.setAttribute('aria-labelledby','easy-saved-heading');
  saved.innerHTML='<h2 id="easy-saved-heading">مسودتك على هذا المتصفح</h2><p id="easy-saved-status" role="status">جارٍ تحميل بنك الأسئلة…</p><div class="easy-actions"><button type="button" id="easy-restore" hidden>فتح المسودة</button><button type="button" id="easy-remove-saved" hidden>حذف المسودة</button></div>';
  $('#easy-form').after(saved);
  $('#easy-restore').onclick=()=>{
   if(exporting||saving)return;
   const item=workspaceDraft();
   if(item.state!=='ready'){refreshWorkspace();return;}
   const saved=item.value;
   draft={...saved,school:'',teacher:'',requestId:randomId()};
   $('#easy-grade').value=draft.grade;
   $('#easy-grade').onchange();
   $('#easy-subject').value=draft.subject;
   $('#easy-count').value=String(draft.count);
   $('#easy-title').value=draft.customTitle||'';
   $('#easy-school').value='';
   $('#easy-teacher').value='';
   workspaceMode='solve';
   remember();updatePreview();
   status('فُتحت المسودة بترتيب الأسئلة المحفوظ.');
   window.scrollTo({top:0,behavior:'instant'});
  };
  $('#easy-remove-saved').onclick=()=>{
   try{localStorage.removeItem(workspaceKey);refreshWorkspace();status('حُذفت المسودة المحفوظة من هذا المتصفح. يمكنك تجهيز نموذج جديد.');$('#easy-grade').focus();}
   catch{status('تعذّر حذف المسودة من هذا المتصفح.',true);}
  };

  const statusNode=$('#easy-status'),retry=$('#easy-retry');
  $('#easy-steps').after(statusNode,retry);
  document.querySelectorAll('.easy-progress li')[1].textContent='٢ الحل والورقة';
  document.querySelectorAll('.easy-progress li')[2].textContent='٣ مشاركة الطلاب — اختياري';
  $('#easy-form').setAttribute('aria-busy','true');
  window.addEventListener('storage',event=>{if(event.key===workspaceKey||event.key===null)refreshWorkspace();});
  setWorkspaceMode('solve');
 }

 function finishWorkspaceLoad() {
  $('#easy-form').removeAttribute('aria-busy');
  refreshWorkspace();
 }
}

function patchPracticeWorkspace(code){
 const body=practiceWorkspace.toString();
 const insert=body.slice(body.indexOf('{')+1,body.lastIndexOf('}'));
 const replace=(before,after)=>{
  if(code.split(before).length!==2)throw Error('practice_workspace_boundary_changed: '+before);
  code=code.replace(before,()=>after);
 };
 replace('function grouped(q){',insert+'\nfunction grouped(q){');
 replace("root.innerHTML=interactivePaper(false);root.querySelector('.student-line')?.remove();",
         "root.innerHTML=interactivePaper(false);root.querySelector('.exam-head')?.remove();");

 replace('async function exportFile(answer,print=false){if(exporting)return;exporting=true;',
         'async function exportFile(answer,print=false){if(exporting)return;exporting=true;window.NafsExport?.dismissDownloads?.();');
 replace("styles:['/question-visuals.css'],authorize:answer?",
         "styles:['/question-visuals.css'],onDeliveryState:delivery=>{if(!draft||(answer&&teacherSessionKey()!==teacherIdentity)||paperPreviewSignature()!==exportIdentity)return;if(delivery.state==='preparing')status('جارٍ التحقق من الحساب وتجهيز زر التنزيل…');else if(delivery.state==='error')status(delivery.message||'تعذّر تجهيز التنزيل. أعد المحاولة من رسالة الملف.',true);else if(delivery.state==='ready')status('ملف PDF جاهز. اضغط «تنزيل الملف» في رسالة التنزيل. عدد الصفحات: '+num(delivery.pages)+'.');},authorize:answer?");

 replace('mountTeacherControls();mountPaperControls();','mountTeacherControls();mountPaperControls();mountPracticeWorkspace();');
 replace("$('#easy-generate').disabled=false;","if(!bank.length)throw Error('empty_bank');\n  $('#easy-generate').disabled=false;finishWorkspaceLoad();");
 replace("}catch{status('لم يكتمل تحميل الأسئلة. تحقق من الاتصال ثم أعد المحاولة.',true);","}catch(error){$('#easy-form').removeAttribute('aria-busy');$('#easy-saved-status').textContent='تظهر المسودة بعد تحميل الأسئلة.';status(error.message==='empty_bank'?'بنك الأسئلة فارغ حاليًا. أعد المحاولة لاحقًا.':'لم يكتمل تحميل الأسئلة. تحقق من الاتصال ثم أعد المحاولة.',true);");
 replace("status('تم اختيار '+num(qs.length)+' سؤالًا تلقائيًا.","status('اختيرت الأسئلة تلقائيًا. عددها: '+num(qs.length)+'.");
 replace("$('#preview-title').textContent=draft.title;", "$('#preview-title').textContent=paperDisplayTitle(draft);");
 replace("refreshTeacherControls();$('#easy-preview').focus","refreshTeacherControls();refreshWorkspace();$('#easy-preview').focus");
 replace("if(result)status(print?'تم تجهيز '+num(result.pages)+' صفحات للطباعة.':'تم تجهيز '+num(result.pages)+' صفحات. زر تنزيل الملف يظهر أسفل الشاشة.');",
         "if(!draft||(answer&&teacherSessionKey()!==teacherIdentity)||paperPreviewSignature()!==exportIdentity)return;if(result)status((print?'الطباعة جاهزة. عدد الصفحات: ':'الملف جاهز للتنزيل. عدد الصفحات: ')+num(result.pages)+'.');else status(print?'أُلغي تجهيز الطباعة. يمكنك المحاولة مجددًا.':'أُلغي تجهيز ملف PDF. يمكنك تجهيز الملف مجددًا.');");
 replace("await loadAccount();if(draft)updatePreview();","void loadAccount();");
 replace("$('#easy-profile-panel').hidden=true;$('#easy-pdf').focus();","$('#easy-profile-panel').hidden=true;$('#easy-share').focus();");
 replace("status('عدّل الصف والمادة وعدد الأسئلة ثم اضغط «جهّز الاختبار».');","refreshWorkspace();status('عدّل خيارات النموذج ثم اضغط «'+$('#easy-generate').textContent+'».');");
 code=patchQuickTrialProgression(code);
 parse(code,{ecmaVersion:'latest'});
 return code;
}

export function patchPracticeWorkspaceAssets(source){
 const matches=[];
 function visit(node){
  if(!node||typeof node!=='object')return;
  if(node.type==='Property'&&node.key?.value==='/easy-client.js'){
   const body=node.value.properties?.find(property=>(property.key.name??property.key.value)==='body')?.value;
   if(typeof body?.value==='string')matches.push(body);
  }
  for(const value of Object.values(node)){
   if(Array.isArray(value))value.forEach(visit);
   else if(value&&typeof value==='object')visit(value);
  }
 }
 visit(parse(source,{ecmaVersion:'latest',sourceType:'module'}));
 if(matches.length!==1)throw Error('practice_workspace_asset_not_unique');
 const body=matches[0],code=patchPracticeWorkspace(body.value);
 return source.slice(0,body.start)+JSON.stringify(code)+source.slice(body.end);
}
