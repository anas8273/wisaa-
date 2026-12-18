/* Public v81 teacher lifecycle enhancement. Existing preparation and reports
 * remain owned by the published scripts; this component only manages archives.
 */
(()=>{'use strict';
 const workspace=document.querySelector('#workspace');if(!workspace)return;
 document.documentElement.classList.add('nafs-classroom-readable');
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const escBidi=value=>esc(value).replace(/([RMS][369]-\d{2}|\d+(?:-\d+){2,})/g,'<bdi dir="ltr">$1</bdi>');
 const num=value=>Number(value||0).toLocaleString('ar-SA');
 const grades={g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'},subjects={math:'الرياضيات',reading:'القراءة',science:'العلوم'};
 const labels={login_required:'انتهت جلسة المعلم. سجّل الدخول مجددًا لعرض الأرشيف.',subscription_required:'هذا الاختبار يحتاج إلى تفعيل الاشتراك. تبقى إدارة اختبار التجربة متاحة لصاحبه.',csrf_rejected:'تغيّرت الجلسة. حدّث الصفحة قبل إعادة المحاولة.',origin_rejected:'تعذّر التحقق من مصدر الطلب. افتح لوحة المعلم من رابط الموقع.',assignment_not_found:'الاختبار غير متاح لهذا الحساب.',assignment_capacity_reached:'وصل الحساب إلى ١٠٠ اختبار غير مؤرشف. أرشف اختبارًا آخر قبل الاستعادة.',too_many_attempts:'طلبات كثيرة خلال وقت قصير. انتظر قليلًا ثم حاول مجددًا.',archive_unavailable:'تعذّر الوصول إلى الأرشيف الآن. لم نغيّر اختيارك.',invalid_archive_view:'تعذّر فتح صفحة الأرشيف المطلوبة.',account_unavailable:'تعذّر التحقق من الحساب الآن. أعد المحاولة.'};
 let panel=null,dialog=null,lastHash=location.hash,serial=0,pending=false,teacherId='',lastCounts=null,mountedKey='',timer;
 function scope(){const detail=location.hash.match(/^#assignment\/([a-f0-9]{32})$/);if(detail&&workspace.querySelector('.assignment-toolbar'))return {key:'detail:'+detail[1],id:detail[1]};if(workspace.querySelector('.dashboard-heading'))return {key:'dashboard',id:''};return null;}
 function feedback(text,bad=false){const target=dialog?.querySelector('[data-archive-message]')||panel?.querySelector('[data-archive-message]');if(target){target.textContent=text;target.setAttribute('role',bad?'alert':'status');}}
 function closeDialog(){if(!dialog)return;const old=dialog;dialog=null;old.close?.();old.remove();}
 function clear(){serial++;closeDialog();panel?.remove();panel=null;mountedKey='';lastCounts=null;workspace.querySelectorAll('[data-nafs-archive-card]').forEach(button=>button.remove());}
 async function api(path,{method='GET',data,csrf}={}){
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
  try{let response;try{response=await fetch('/api/classroom'+path,{method,credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:{...(data!==undefined?{'Content-Type':'application/json'}:{}),...(csrf?{'X-CSRF-Token':csrf}:{})},...(data!==undefined?{body:JSON.stringify(data)}:{})});}catch{throw Error(labels.archive_unavailable);}
   let body;try{body=await response.json();}catch{throw Error(labels.archive_unavailable);}
   if(!response.ok){const error=Error(labels[body.error]||labels.archive_unavailable);error.code=body.error;error.status=response.status;throw error;}return body;
  }finally{clearTimeout(timeout);}
 }
 function showError(error){if(['login_required','subscription_required'].includes(error.code)){closeDialog();lastCounts=null;panel?.querySelectorAll('[data-archive-count]').forEach(node=>node.textContent='—');}feedback(error.message||labels.archive_unavailable,true);}
 function refreshPublishedView(){window.dispatchEvent(new HashChangeEvent('hashchange'));}
 function insertCardActions(){
  for(const card of workspace.querySelectorAll('[data-assignment]')){const id=card.dataset.assignment;if(!/^[a-f0-9]{32}$/.test(id)||card.querySelector('[data-nafs-archive-card]'))continue;const actions=card.querySelector('.assignment-card-actions');if(!actions)continue;const button=document.createElement('button');button.type='button';button.dataset.nafsArchiveCard=id;button.textContent='أرشفة الاختبار';button.addEventListener('click',()=>changeArchive(id,true,button));actions.append(button);}
 }
 function panelMarkup(current,data){
  const counts=data.counts||{},active=data.teacher?.active===true;
  const archived=current.id&&data.assignment?.archived,nearLimit=active&&Number(counts.active)>=90;
  return `<details class="nafs-archive-tools"${archived||nearLimit?' open':''}><summary>${archived?'الاختبار مؤرشف — استعادة وإدارة':current.id?'تنظيم الاختبار والأرشفة':'الأرشيف وتنظيم الاختبارات'}${active?`<span class="nafs-archive-count-summary">${num(counts.archived)} مؤرشف</span>`:''}</summary><div class="nafs-archive-heading"><div><p>${active?`غير مؤرشف: <b data-archive-count>${num(counts.active)}</b> من ${num(counts.limit||100)} · الأرشيف: <b data-archive-count>${num(counts.archived)}</b>`:'أرشفة اختبار التجربة لا تعيد حق إنشاء الرابط المجاني ولا تنشئ رابطًا جديدًا.'}</p></div><div class="nafs-archive-actions">${current.id?`<button type="button" data-archive-current="${current.id}" data-archive-value="${data.assignment?.archived?'false':'true'}">${data.assignment?.archived?'استعادة الاختبار':'أرشفة هذا الاختبار'}</button>`:''}<button type="button" data-open-archive>فتح الأرشيف</button></div></div><p class="nafs-archive-note">تُحفظ النتائج والطلاب والمتابعات. يتوقف رابط الطالب والتقرير المشترك أثناء الأرشفة؛ الاستعادة تعيد الحالة السابقة والموعد كما هما.</p>${nearLimit?'<p class="nafs-archive-warning">اقتربت من سقف ١٠٠ اختبار غير مؤرشف. الإغلاق وحده لا يحرر السعة؛ الأرشفة تتيح تنظيم الاختبارات السابقة.</p>':''}<p data-archive-message role="status"></p></details>`;
 }
 async function mount(force=false){
  const current=scope();if(!current){if(mountedKey)clear();return;}
  if(panel?.isConnected&&mountedKey===current.key&&!force){insertCardActions();return;}
  if(pending)return;pending=true;const request=++serial;
  const anchor=workspace.querySelector(current.id?'.assignment-toolbar':'.assignment-section')||workspace.querySelector('.dashboard-heading');
  if(!anchor){pending=false;return;}
  if(!panel?.isConnected){panel=document.createElement('section');panel.className='nafs-archive-panel no-print';panel.setAttribute('aria-label','الأرشفة واستعادة الاختبارات');panel.innerHTML='<details class="nafs-archive-tools"><summary>الأرشيف وتنظيم الاختبارات</summary><p data-archive-message role="status">جارٍ تجهيز تنظيم الاختبارات…</p></details>';anchor.after(panel);}
  try{
   const data=await api(current.id?'/assignments/'+current.id+'/archive':'/archive?view=archived');if(request!==serial||scope()?.key!==current.key)return;
   if(teacherId&&teacherId!==data.teacher.id){clear();teacherId=data.teacher.id;refreshPublishedView();return;}
   teacherId=data.teacher.id;lastCounts=data.counts;
   const liveAnchor=workspace.querySelector(current.id?'.assignment-toolbar':'.assignment-section')||workspace.querySelector('.dashboard-heading');
   if(!panel||!panel.isConnected){panel=document.createElement('section');panel.className='nafs-archive-panel no-print';panel.setAttribute('aria-label','الأرشفة واستعادة الاختبارات');liveAnchor?.after(panel);}
   panel.innerHTML=panelMarkup(current,data);mountedKey=current.key;
   panel.querySelector('[data-open-archive]').onclick=()=>openArchive();panel.querySelector('[data-archive-current]')?.addEventListener('click',event=>changeArchive(current.id,event.currentTarget.dataset.archiveValue==='true',event.currentTarget));insertCardActions();
   if(current.id&&data.assignment.archived){for(const selector of ['#copyLink','#assignmentQr','#shareReport','#closeAssignment','#openRemediation','[data-reset-code]'])workspace.querySelectorAll(selector).forEach(button=>button.disabled=true);feedback('النتائج المحفوظة متاحة لك. استعد الاختبار قبل مشاركة الرابط أو إنشاء متابعة جديدة.');}
  }catch(error){if(request!==serial)return;if(panel?.isConnected){mountedKey=current.key;panel.innerHTML='<h2>أرشيف الاختبارات</h2><p data-archive-message role="alert"></p><button type="button" data-retry-archive-panel>إعادة المحاولة</button>';panel.querySelector('[data-retry-archive-panel]').onclick=()=>mount(true);showError(error);}}
  finally{pending=false;if(request!==serial&&scope())schedule();}
 }
 async function openArchive(offset=0){
  closeDialog();const returnFocus=document.activeElement,current=scope();if(!current)return;
  dialog=document.createElement('dialog');dialog.className='nafs-archive-dialog';dialog.dir='rtl';dialog.lang='ar';dialog.setAttribute('aria-labelledby','nafsArchiveTitle');dialog.dataset.offset=String(offset);dialog.innerHTML='<header class="nafs-archive-heading"><div><span class="eyebrow">النتائج تبقى محفوظة</span><h2 id="nafsArchiveTitle">أرشيف الاختبارات</h2></div><button type="button" data-close-archive>إغلاق</button></header><p class="nafs-archive-note">لا تُحذف النتائج عند الأرشفة. لا تمنح الاستعادة حصة تجربة جديدة، وتظل صلاحيات الحساب الحالية مطبقة.</p><div data-archive-list role="status">جارٍ تحميل الأرشيف…</div><p data-archive-message role="status"></p>';
  const ownedDialog=dialog;dialog.querySelector('[data-close-archive]').onclick=closeDialog;dialog.addEventListener('close',()=>{if(dialog===ownedDialog)dialog=null;ownedDialog.remove();if(returnFocus?.isConnected)returnFocus.focus();},{once:true});document.body.append(dialog);if(dialog.showModal)dialog.showModal();else dialog.setAttribute('open','');
  await renderArchive(ownedDialog,offset);
 }
 async function renderArchive(target,offset){
  try{
   const data=await api('/archive?view=archived&offset='+offset);if(dialog!==target||!target.isConnected)return;
   if(teacherId&&teacherId!==data.teacher.id){clear();teacherId=data.teacher.id;refreshPublishedView();return;}
   teacherId=data.teacher.id;lastCounts=data.counts;
   if(!data.assignments.length&&offset>0){target.dataset.offset=String(Math.max(0,offset-100));return renderArchive(target,Math.max(0,offset-100));}
   target.dataset.offset=String(offset);const area=target.querySelector('[data-archive-list]');
   area.innerHTML=data.assignments.length?`<p class="nafs-archive-note">المعروض: ${num(offset+1)} إلى ${num(offset+data.assignments.length)} من ${num(data.counts.archived)} اختبارًا مؤرشفًا مسموحًا لهذا الحساب.</p><div class="nafs-archive-list">${data.assignments.map(a=>`<article class="nafs-archive-item"><div><h3>${escBidi(a.title)}</h3><p>${esc(grades[a.grade]||a.grade)} · ${esc(subjects[a.subject]||a.subject)} · ${escBidi(a.className)}</p><p class="nafs-archive-note">التسليمات: ${num(a.submitted)} من ${num(a.students)} مشاركة مسجلة${a.dueAt?' · الموعد: '+esc(new Date(a.dueAt).toLocaleString('ar-SA',{timeZone:'Asia/Riyadh'})):''}</p></div><div class="nafs-archive-actions"><a class="button" href="#assignment/${a.id}" data-open-archived-results>فتح النتائج المحفوظة</a><button type="button" data-restore-archive="${a.id}">استعادة</button></div></article>`).join('')}</div><nav class="nafs-archive-actions" aria-label="صفحات الأرشيف">${offset?'<button type="button" data-archive-page="'+Math.max(0,offset-100)+'">السابق</button>':''}${data.hasMore?'<button type="button" data-archive-page="'+(offset+100)+'">التالي</button>':''}</nav>`:'<div class="nafs-archive-empty"><h3>لا توجد اختبارات مؤرشفة متاحة.</h3><p>يمكنك أرشفة اختبار سابق من بطاقته أو تقريره. اختبار التجربة يظل واحدًا لكل حساب.</p></div>';
   area.querySelectorAll('[data-restore-archive]').forEach(button=>button.onclick=()=>changeArchive(button.dataset.restoreArchive,false,button));area.querySelectorAll('[data-open-archived-results]').forEach(link=>link.addEventListener('click',closeDialog));area.querySelectorAll('[data-archive-page]').forEach(button=>button.onclick=async()=>{area.textContent='جارٍ تحميل الصفحة…';await renderArchive(target,Number(button.dataset.archivePage));const focusEl=area.querySelector('h3, [data-restore-archive], [data-retry-archive]')||target.querySelector('[data-close-archive]');if(focusEl&&focusEl.tagName==='H3'&&!focusEl.hasAttribute('tabindex'))focusEl.tabIndex=-1;focusEl?.focus?.();});
  }catch(error){if(dialog===target){const area=target.querySelector('[data-archive-list]');area.innerHTML='<p>تعذّر تحميل قائمة الأرشيف.</p><button type="button" data-retry-archive>إعادة المحاولة</button>';area.querySelector('[data-retry-archive]').onclick=()=>renderArchive(target,offset);showError(error);}}
 }
 async function changeArchive(id,archived,button){
  if(!/^[a-f0-9]{32}$/.test(id)||button.disabled)return;
  const text=archived?'تُحفظ النتائج، ويتوقف رابط الطالب والتقرير المشترك أثناء الأرشفة. هل تريد أرشفة الاختبار؟':'ستعود حالة التسليم السابقة والموعد النهائي كما هما. لا تتجدد التجربة المجانية. هل تريد الاستعادة؟';if(!confirm(text))return;
  button.disabled=true;const existingDialog=dialog,offset=Number(existingDialog?.dataset.offset||0),expectedOwner=teacherId;
  try{
   const me=await api('/me');if(me.teacher?.id!==expectedOwner){clear();feedback('تغيّر حساب الدخول. حدّث الصفحة قبل إجراء أي تغيير.',true);refreshPublishedView();return;}
   const result=await api('/assignments/'+id+'/archive',{method:'PATCH',data:{archived},csrf:me.csrf});if(result.teacher.id!==expectedOwner){clear();refreshPublishedView();return;}
   lastCounts=result.counts;feedback(archived?'أُرشف الاختبار وبقيت نتائجه محفوظة.':'استُعيد الاختبار. راجع حالة التسليم والموعد قبل مشاركة رابطه.');
   refreshPublishedView();mountedKey='';schedule();if(existingDialog&&dialog===existingDialog)await renderArchive(existingDialog,offset);
  }catch(error){showError(error);}finally{if(button.isConnected)button.disabled=false;}
 }
 function schedule(){clearTimeout(timer);timer=setTimeout(()=>mount(),40);}
 const observer=new MutationObserver(records=>{if(records.every(record=>record.target.closest?.('.nafs-archive-panel')||[...record.addedNodes].every(node=>node.nodeType===1&&node.matches?.('[data-nafs-archive-card],.nafs-archive-panel'))))return;if(!panel?.isConnected&&scope()){clearTimeout(timer);void mount();}else schedule();});observer.observe(workspace,{childList:true,subtree:true});
 window.addEventListener('nafs-classroom-view-change',()=>{clear();teacherId='';});
 window.addEventListener('hashchange',()=>{if(location.hash!==lastHash){lastHash=location.hash;clear();}schedule();});window.addEventListener('focus',()=>{mountedKey='';schedule();});document.addEventListener('visibilitychange',()=>{if(!document.hidden){mountedKey='';schedule();}});schedule();
})();
