'use strict';
window.NafsAdmin={async render({api,show,escape,num,message,version,current}){
 const day=n=>new Date(n).toLocaleDateString('en-CA',{timeZone:'Asia/Riyadh'});
 const when=n=>n?new Date(n).toLocaleString('ar-SA',{timeZone:'Asia/Riyadh',dateStyle:'medium',timeStyle:'short'}):'—';
 const statusLabel={active:'مفعّل',expired:'منتهي',inactive:'غير مفعّل'};
 show(`<div class="heading"><div><span class="eyebrow">إدارة المنصة</span><h1>المعلّمون والاشتراكات</h1><p class="muted">التفعيل يدوي بعد التحقق من الاتفاق والدفع خارج المنصة. لا تُسحب مبالغ من هذه الصفحة.</p></div><a class="button" href="#">لوحة المعلم</a></div><div id="adminStats" class="metrics"></div><section class="panel"><h2>تفعيل أو تجديد أو إيقاف</h2><p class="muted">استخدم بريد Google نفسه الذي يسجّل به المعلم. يمكنك تفعيله قبل أول دخول. التفعيل لا يمنحه صلاحيات إدارة.</p><form id="accessEditor"><div class="grid"><label class="field">بريد Google للمعلم<input id="accessEmail" type="email" maxlength="254" required autocomplete="off" dir="ltr"></label><label class="field">العملية<select id="accessAction"><option value="activate">تفعيل / تجديد</option><option value="stop">إيقاف التفعيل / رفض الطلب</option></select></label></div><button type="button" id="loadAccess">عرض حالة البريد</button><p id="currentAccess" role="status">اختر حسابًا من القائمة أو أدخل بريده واعرض حالته.</p><div id="activationFields"><label class="field">آخر يوم للاشتراك (بتوقيت الرياض)<input id="accessUntil" type="date" required></label><div class="actions"><button type="button" data-duration="30">إضافة ٣٠ يومًا</button><button type="button" data-duration="90">إضافة ٩٠ يومًا</button><button type="button" data-duration="365">إضافة سنة (٣٦٥ يومًا)</button></div><p class="muted">تنتهي المدة الساعة ١١:٥٩ مساءً بتوقيت الرياض. تُضاف المدة المختارة إلى الانتهاء الحالي إن كان الاشتراك ساريًا.</p></div><label class="field">ملاحظة إدارية اختيارية<input id="accessNote" maxlength="240" placeholder="مثل: مرجع الاتفاق — لا تضع بيانات دفع حساسة"></label><button class="primary" type="submit">مراجعة التغيير</button></form><div id="accessReview" hidden></div><div id="accessHistory"></div></section><section class="panel"><div class="heading"><h2>حسابات المعلمين وطلبات التفعيل</h2><button id="reloadAccess">تحديث القائمة</button></div><form id="directoryFilter" class="catalog-tools"><label class="field">بحث بالبريد أو الاسم أو المدرسة<input id="directoryQuery" type="search" maxlength="120"></label><label class="field">الحالة<select id="directoryStatus"><option value="all">الكل</option><option value="pending">طلبات التفعيل</option><option value="active">مفعّل</option><option value="expired">منتهي</option><option value="inactive">غير مفعّل / موقوف</option></select></label><button type="submit">بحث</button></form><div id="accessDirectory" aria-live="polite"></div><div class="actions"><button id="prevAccess">السابق</button><span id="accessPage"></span><button id="nextAccess">التالي</button></div></section>`);
 const el=id=>document.getElementById(id),form=el('accessEditor');let selected=null,offset=0,listVersion=0,selectionVersion=0,saving=false;
 const alive=()=>current()===version&&form.isConnected;
 const clearReview=()=>{el('accessReview').hidden=true;el('accessReview').innerHTML='';};
 function actionFields(){const active=el('accessAction').value==='activate';el('activationFields').hidden=!active;el('accessUntil').required=active;clearReview();}
 el('accessAction').onchange=actionFields;el('accessUntil').min=day(Date.now());el('accessUntil').max=day(Date.now()+3*365*86400000);
 form.oninput=clearReview;
 el('accessEmail').oninput=()=>{selected=null;selectionVersion++;el('currentAccess').textContent='اعرض حالة البريد قبل حفظ التغيير.';el('accessHistory').innerHTML='';};
 async function select(email){
  const seq=++selectionVersion;selected=null;clearReview();el('currentAccess').textContent='جارٍ التحقق من الحساب…';
  const r=await api('/access?email='+encodeURIComponent(email));if(!alive()||seq!==selectionVersion)return;
  selected=r.access.find(x=>x.email===email)||{email,updated_at:0,expires_at:null,status:'inactive'};
  el('accessEmail').value=email;el('currentAccess').textContent=(selected.name?selected.name+' · ':'')+statusLabel[selected.status]+(selected.expires_at?' · الانتهاء: '+when(selected.expires_at):'')+(selected.created_at?'':' · لم يسجّل الدخول بعد');
  el('accessUntil').value=day(Math.max(Date.now(),selected.expires_at||0)+30*86400000);
  el('accessAction').value='activate';el('accessNote').value='';actionFields();
  const h=await api('/access?history=1&email='+encodeURIComponent(email));if(!alive()||seq!==selectionVersion)return;
  el('accessHistory').innerHTML=`<details><summary>سجل التغييرات — آخر ٥٠ عملية</summary>${h.events.length?`<div class="table-wrap"><table><thead><tr><th>وقت التغيير (الرياض)</th><th>العملية</th><th>الانتهاء السابق</th><th>الانتهاء الجديد</th><th>الملاحظة</th></tr></thead><tbody>${h.events.map(e=>`<tr><td>${when(e.created_at)}</td><td>${e.expires_at?'تفعيل / تجديد':'إيقاف'}</td><td>${when(e.previous_expires_at)}</td><td>${when(e.expires_at)}</td><td>${escape(e.note||'—')}</td></tr>`).join('')}</tbody></table></div>`:'<p>لا توجد تغييرات مسجلة بعد.</p>'}</details>`;
 }
 el('loadAccess').onclick=async()=>{const input=el('accessEmail');if(!input.reportValidity())return;try{await select(input.value.trim().toLowerCase());}catch(e){message(e.message);}};
 form.querySelectorAll('[data-duration]').forEach(b=>b.onclick=()=>{el('accessUntil').value=day(Math.max(Date.now(),selected?.expires_at||0)+Number(b.dataset.duration)*86400000);clearReview();});
 form.onsubmit=async event=>{
  event.preventDefault();if(saving)return;
  const email=el('accessEmail').value.trim().toLowerCase();
  if(!selected||selected.email!==email){message('اعرض حالة البريد أولًا، ثم راجع التغيير.');return;}
  const expiresAt=el('accessAction').value==='stop'?0:new Date(el('accessUntil').value+'T23:59:59.999+03:00').getTime();
  if(expiresAt!==0&&(!Number.isSafeInteger(expiresAt)||expiresAt<=Date.now())){message('اختر تاريخ انتهاء لاحقًا.');return;}
  const data={email,expiresAt,expectedUpdatedAt:selected.updated_at,note:el('accessNote').value.trim()};
  const box=el('accessReview');box.hidden=false;box.innerHTML=`<div class="notice"><h3>راجع القرار قبل الحفظ</h3><p><b dir="ltr">${escape(email)}</b></p><p>${expiresAt?'تفعيل الميزات حتى '+when(expiresAt)+' بتوقيت الرياض.':'إيقاف ميزات لوحة المعلم وتسليمات تكليفاته الجديدة. تبقى النتائج محفوظة.'}</p>${data.note?'<p>'+escape(data.note)+'</p>':''}<button id="confirmAccess" class="${expiresAt?'primary':'danger'}">تأكيد ${expiresAt?'التفعيل':'الإيقاف'}</button> <button id="cancelAccess">إلغاء</button></div>`;
  el('cancelAccess').onclick=clearReview;
  el('confirmAccess').onclick=async()=>{
   if(saving)return;saving=true;form.inert=true;box.querySelectorAll('button').forEach(b=>b.disabled=true);
   try{await api('/access',{method:'PUT',data});if(!alive())return;clearReview();message(expiresAt?'تم حفظ التفعيل.':'تم إيقاف التفعيل.');await select(email);await directory();}
   catch(e){if(alive()){message(e.message);if(e.code==='access_changed'){clearReview();await select(email);}else box.querySelectorAll('button').forEach(b=>b.disabled=false);}}
   finally{saving=false;form.inert=false;}
  };
 };
 async function directory(){
  const seq=++listVersion;el('accessDirectory').textContent='جارٍ تحميل الحسابات…';
  const r=await api('/access?'+new URLSearchParams({q:el('directoryQuery').value,status:el('directoryStatus').value,offset:String(offset)}));if(!alive()||seq!==listVersion)return;
  const s=r.stats;el('adminStats').innerHTML=[[s.total,'حسابات المعلمين'],[s.active,'اشتراكات سارية'],[s.pending,'طلبات تفعيل'],[s.expired,'اشتراكات منتهية']].map(([n,label])=>`<div class="metric"><strong>${num(n)}</strong><span>${label}</span></div>`).join('');
  el('accessDirectory').innerHTML=r.access.length?`<div class="table-wrap"><table><thead><tr><th>المعلم</th><th>الحالة</th><th>الانتهاء (الرياض)</th><th>طلب التفعيل</th><th></th></tr></thead><tbody>${r.access.map(a=>`<tr><td>${escape(a.name||'لم يكتمل الملف')}<small dir="ltr">${escape(a.email)}</small><small>${escape(a.school)}</small></td><td><span class="pill">${statusLabel[a.status]}</span>${!a.created_at?'<small>قبل أول دخول</small>':''}</td><td>${when(a.expires_at)}</td><td>${when(a.requested_at)}</td><td><button data-access-email="${escape(a.email)}">إدارة الاشتراك</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">لا توجد حسابات مطابقة. ستظهر طلبات المعلمين هنا بعد تسجيل الدخول وطلب التفعيل.</div>';
  el('accessPage').textContent=num(r.total)+' حساب · الصفحة '+num(Math.floor(offset/50)+1);el('prevAccess').disabled=offset===0;el('nextAccess').disabled=offset+50>=r.total;
  el('accessDirectory').querySelectorAll('[data-access-email]').forEach(b=>b.onclick=async()=>{try{await select(b.dataset.accessEmail);if(alive())form.scrollIntoView({block:'start',behavior:'smooth'});}catch(e){message(e.message);}});
 }
 const reload=async()=>{try{await directory();}catch(e){if(alive()){el('accessDirectory').textContent=e.message;message(e.message);}}};
 el('directoryFilter').onsubmit=e=>{e.preventDefault();offset=0;reload();};el('directoryStatus').onchange=()=>{offset=0;reload();};
 el('reloadAccess').onclick=reload;el('prevAccess').onclick=()=>{offset=Math.max(0,offset-50);reload();};el('nextAccess').onclick=()=>{offset+=50;reload();};
 await reload();
}};
