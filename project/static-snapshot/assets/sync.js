'use strict';
(() => {
 const session=window.nafsSession||{authenticated:false,scope:'guest',storageKey:k=>k+':guest',availableRestores:()=>[],storedWork:()=>null};
 const META=session.storageKey('nafs-sync-v3'),ui=$('#syncState');
 let revision=0,ready=false,applying=0,pending=false,saving=false,checking=false,importing=false;
 let saveTimer,initTimer,remote=null,mode='local',needsSave=false,retryRequested=false,stateGeneration=0,importRequest=0,accountChanged=false;
 let retryTimer,requestController=null,retryAttempt=0,uncertainSave=null,suspended=false;
 let restoreRecovery=null,localFailure=false,checkingLocalRecovery=false;
 const requestTimeout=12000,retryDelays=[2000,5000,15000];
 const maySync=()=>!suspended&&navigator.onLine!==false&&document.visibilityState!=='hidden';
 function clearRetry(){clearTimeout(retryTimer);retryTimer=null;}
 function resetRetry(){clearRetry();retryAttempt=0;}
 function retryLater(){
  clearRetry();if(accountChanged||pending||!session.authenticated||!maySync()||retryAttempt>=retryDelays.length)return;
  const delay=retryDelays[retryAttempt++]*(1+Math.random()*.25);
  retryTimer=setTimeout(()=>{retryTimer=null;initialize();},delay);
 }
 async function requestProgress(options){
  // Bound both the request and body consumption. A stalled connection must
  // release the single-flight guard even when an abort is not delivered.
  const controller=typeof AbortController==='function'?new AbortController():null;
  requestController=controller;let timer;
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller?.abort();reject(Error('sync-timeout'));},requestTimeout);});
  try{return await Promise.race([(async()=>{const response=await fetch('/api/progress',{...options,cache:'no-store',...(controller?{signal:controller.signal}:{})});const body=response.ok?await response.json():null;return {response,body};})(),deadline]);}
  finally{clearTimeout(timer);if(requestController===controller)requestController=null;}
 }
 const snapshot=()=>({version:3,schoolState:JSON.parse(JSON.stringify(saved)),learningState:window.nafsLearning.getState(),gamesState:window.nafsGames.getState()});
 const stableJSON=value=>JSON.stringify(value,(_key,part)=>part&&typeof part==='object'&&!Array.isArray(part)?Object.fromEntries(Object.keys(part).sort().map(key=>[key,part[key]])):part);
 const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(16);};
 const fingerprint=value=>hash(stableJSON(value));
 const metaMatches=value=>meta.fingerprint===fingerprint(value)||!meta.canonical&&meta.fingerprint===hash(JSON.stringify(value));
 let meta={};try{meta=JSON.parse(localStorage.getItem(META)||'{}');}catch{}
 if(!meta||typeof meta!=='object'||Array.isArray(meta))meta={};
 let replacementPending=meta.replacementPending===true;
 function setStatus(text,state='local'){ui.textContent=text;ui.dataset.state=state;mode=state;ui.title=state==='synced'?'متابعتك محفوظة في حسابك الخاص وعلى هذا الجهاز.':'اضغط لمعرفة حالة الحفظ والنسخ الاحتياطي.';}
 function storeMeta(){try{localStorage.setItem(META,JSON.stringify(meta));}catch{}}
 function mark(value,current=false){if(current)replacementPending=false;meta={fingerprint:fingerprint(value),canonical:true,time:Date.now(),...(replacementPending?{replacementPending:true}:{})};storeMeta();}
 function rememberReplacement(){replacementPending=true;meta={...meta,replacementPending:true};storeMeta();}
 function validateSchool(source){
  if(source?.version!==1)throw Error();const clean=blankState(),ids=new Set(resources.map(r=>r.id));
  if(!source.notes||typeof source.notes!=='object'||Array.isArray(source.notes)||Object.entries(source.notes).some(([week,note])=>!/^(10|[1-9])$/.test(week)||typeof note!=='string'||note.length>2000)||typeof source.school!=='string'||source.school.length>100||typeof source.teacher!=='string'||source.teacher.length>100)throw Error();
  for(const k of ['favorites','queue','done']){if(!Array.isArray(source[k])||source[k].length>resources.length||source[k].some(id=>!ids.has(id)))throw Error();clean[k]=[...new Set(source[k])];}
  if(!Array.isArray(source.weeks)||source.weeks.length>10||source.weeks.some(w=>!Number.isInteger(w)||w<1||w>10))throw Error();clean.weeks=[...new Set(source.weeks)];for(let i=1;i<=10;i++)if(typeof source.notes?.[i]==='string')clean.notes[i]=source.notes[i].slice(0,2000);
  if(source.pathPlans!==undefined){
   if(!source.pathPlans||typeof source.pathPlans!=='object'||Array.isArray(source.pathPlans))throw Error();clean.pathPlans={};
   for(const [path,plan]of Object.entries(source.pathPlans)){
    if(!/^(g3:(math|reading)|g[69]:(math|reading|science))$/.test(path)||!plan||!Array.isArray(plan.weeks)||plan.weeks.length>10||plan.weeks.some(w=>!Number.isInteger(w)||w<1||w>10)||!plan.notes||typeof plan.notes!=='object'||Array.isArray(plan.notes))throw Error();
    const notes={};for(const [week,note]of Object.entries(plan.notes)){if(!/^(10|[1-9])$/.test(week)||typeof note!=='string'||note.length>2000)throw Error();notes[week]=note;}
    clean.pathPlans[path]={weeks:[...new Set(plan.weeks)],notes};
   }
  }
  clean.school=typeof source.school==='string'?source.school.slice(0,100):'';clean.teacher=typeof source.teacher==='string'?source.teacher.slice(0,100):'';return clean;
 }
 function validate(value){
  const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v),learning=value?.learningState,games=value?.gamesState;
  if(value?.version!==3||learning?.version!==2||games?.version!==1||!object(learning.answers)||!Array.isArray(learning.sessions)||!Array.isArray(games.history))throw Error();
  if(learning.active!=null&&!object(learning.active)||games.active!=null&&!object(games.active)||games.drafts!=null&&!object(games.drafts)||games.printQueue!=null&&!Array.isArray(games.printQueue))throw Error();
  return {...value,schoolState:validateSchool(value.schoolState)};
 }
 async function awaitReady(){let timer;try{await Promise.race([Promise.all([window.nafsLearning.whenReady(),window.nafsGames.whenReady()]),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('learning-bank-unavailable')),17000);})]);}finally{clearTimeout(timer);}}
 async function awaitSaved(){const results=await Promise.all([window.whenNafsSchoolSaved?.(),window.nafsLearning.whenSaved?.(),window.nafsGames.whenSaved?.()]);if(results.some(result=>result===false))throw Error('local-storage-unavailable');}
 function preserved(raw,clean){
  if(raw===null||typeof raw!=='object')return raw===clean;
  if(Array.isArray(raw))return Array.isArray(clean)&&raw.length===clean.length&&raw.every((value,index)=>preserved(value,clean[index]));
  return clean!==null&&typeof clean==='object'&&!Array.isArray(clean)&&Object.keys(raw).every(key=>Object.hasOwn(clean,key)&&preserved(raw[key],clean[key]));
 }
 async function apply(value){
  const valueClean=validate(value);
  // Question IDs can only be validated after hydration. Check before writing
  // any section, so a delayed/failed bank cannot turn a restore into data loss.
  if(!window.nafsLearning?.context().bank)throw Error('learning-bank-unavailable');
  const learningClean=window.nafsLearning.validateState(valueClean.learningState),gamesClean=window.nafsGames.validateState(valueClean.gamesState);
  if(!preserved(valueClean.learningState,learningClean)||Object.values(learningClean.answers).some(rows=>rows.some(row=>!Number.isSafeInteger(row.time)||row.time<0))||learningClean.sessions.some(row=>!Number.isSafeInteger(row.time)||row.time<0||!Number.isInteger(row.assisted)||row.assisted<0||row.assisted>row.total))throw Error('invalid-learning-backup');
  const previous=snapshot();applying++;
  try{saved=valueClean.schoolState;const results=await Promise.all([persist({replace:true}),window.nafsGames.setState(gamesClean),window.nafsLearning.setState(learningClean)]);if(results.some(result=>result===false))throw Error('local-storage-unavailable');render();restoreRecovery=null;localFailure=false;}
  catch{restoreRecovery??=previous;setStatus('لم يكتمل حفظ الاستعادة · احتفظ بنسخة','storage');throw Error('local-storage-unavailable');}
  finally{applying--;}
 }
 function hasWork(s){return s.schoolState.favorites.length+s.schoolState.queue.length+s.schoolState.done.length+s.schoolState.weeks.length+Object.keys(s.schoolState.notes).length+Object.values(s.schoolState.pathPlans||{}).reduce((n,p)=>n+p.weeks.length+Object.keys(p.notes).length,0)+Object.keys(s.learningState.answers).length+s.learningState.sessions.length+(s.learningState.active?1:0)+s.gamesState.history.length+(s.gamesState.active?1:0)+(s.gamesState.printQueue?.length||0)+Object.keys(s.gamesState.drafts||{}).length>0||Boolean(s.schoolState.school||s.schoolState.teacher);}
 async function exportBackup(value){try{await awaitSaved();}catch{}downloadBlob(new Blob([JSON.stringify({...value||snapshot(),exportedAt:new Date().toISOString()},null,2)],{type:'application/json'}),'متابعة-نافس-الكاملة.json');}
 function restoreFailure(){
  $('#backupStatus').textContent='لم يكتمل حفظ الاستعادة على هذا المتصفح. قد تكون بعض الأقسام تغيّرت. نزّل المتابعة السابقة من حالة الحفظ قبل إعادة المحاولة.';
  setStatus('لم يكتمل حفظ الاستعادة · احتفظ بنسخة','storage');
  renderSyncDialog();if(!dialog.open)dialog.showModal();
 }
 function conflict(body){remote=body;pending=true;ready=false;needsSave=false;retryRequested=false;clearTimeout(saveTimer);clearRetry();setStatus('توجد نسخة أخرى · راجع الحفظ','conflict');toast('توجد متابعة مختلفة في حسابك. افتح الإعدادات ثم حالة الحفظ لاختيار النسخة قبل المزامنة.');}
 function stopForAccountChange(){accountChanged=true;ready=false;pending=false;remote=null;needsSave=false;retryRequested=false;clearTimeout(saveTimer);clearRetry();requestController?.abort();setStatus('تغيّر الحساب · حدّث الصفحة','account');}
 function cloudBody(body){if(accountChanged||body?.accountScope!==session.scope){stopForAccountChange();throw Error('account-changed');}if(!body||!Number.isSafeInteger(body.revision)||body.revision<0)throw Error();if(body.state)validate(body.state);return body;}
 function continueSync(){
  if(accountChanged||pending||saving||checking||importing)return;
  if(retryRequested){retryRequested=false;initialize();}
  else if(needsSave&&ready)schedule();
 }
 async function initialize(){
  if(accountChanged||pending)return;
  if(saving||importing){retryRequested=true;return;}
  if(checking)return;
  if(!data||!window.nafsLearning||!window.nafsGames){clearTimeout(initTimer);initTimer=setTimeout(initialize,100);return;}
  clearTimeout(initTimer);clearTimeout(saveTimer);checking=true;
  const generation=stateGeneration;
  try{
   await awaitReady();await awaitSaved();
   if(generation!==stateGeneration||importing){retryRequested=true;return;}
   if(!session.authenticated){ready=true;needsSave=false;setStatus('محفوظ على الجهاز','local');return;}
   if(!maySync()){ready=false;setStatus('محفوظ على الجهاز · المزامنة مؤجلة','local');return;}
   const beforeRead=fingerprint(snapshot()),{response:r,body:raw}=await requestProgress();
   if(accountChanged)return;
   if(generation!==stateGeneration||importing){retryRequested=true;return;}
   if(r.status===401){stopForAccountChange();return;}
   if(!r.ok){ready=false;setStatus('حفظ الجهاز · المزامنة مؤجلة','local');if(r.status===429||r.status>=500)retryLater();return;}
   const body=cloudBody(raw);
   // A restore, another tab, or an edit may have happened while the response
   // was arriving. A new read reconciles it; this older read never applies it.
   if(generation!==stateGeneration||importing||beforeRead!==fingerprint(snapshot())){retryRequested=true;return;}
   revision=body.revision;
   if(body.state&&uncertainSave&&body.revision===uncertainSave.revision+1&&fingerprint(body.state)===uncertainSave.fingerprint){mark(body.state);uncertainSave=null;}
   if(body.invalidState){conflict(body);setStatus('نسخة الحساب تحتاج إلى استعادة','conflict');return;}
   if(body.state){
    const local=snapshot(),localFingerprint=fingerprint(local),cloudFingerprint=fingerprint(body.state);
    if(localFingerprint===cloudFingerprint){mark(local,true);needsSave=false;resetRetry();setStatus('محفوظ في حسابك','synced');}
    // The account is unchanged since our last acknowledged save: keep and
    // upload local edits, including deleting the last item or an empty restore.
    else if(metaMatches(body.state))needsSave=true;
    else if(!replacementPending&&(!hasWork(local)&&!meta.fingerprint||metaMatches(local))){await apply(body.state);if(generation!==stateGeneration||importing){retryRequested=true;return;}const unchanged=fingerprint(snapshot())===cloudFingerprint;mark(body.state,unchanged);needsSave=!unchanged;resetRetry();setStatus(unchanged?'محفوظ في حسابك':'محفوظ على الجهاز · جارٍ المزامنة',unchanged?'synced':'saving');}
    else{conflict(body);return;}
   }
   ready=true;
   if(!body.state&&(hasWork(snapshot())||replacementPending))needsSave=true;
   else if(!body.state){needsSave=false;resetRetry();setStatus('الحفظ في حسابك جاهز','synced');}
  }catch(error){
   if(accountChanged)return;
   if(generation!==stateGeneration||importing){retryRequested=true;return;}
   ready=false;
   if(error?.message==='local-storage-unavailable'){localFailure=true;setStatus('تعذّر حفظ الجهاز · صدّر متابعة الجلسة','storage');return;}
   const loaded=Boolean(window.nafsLearning.context().bank);
   setStatus(loaded?'محفوظ على الجهاز · المزامنة مؤجلة':'حفظ الجهاز · تعذّر تحميل الأسئلة','local');
   if(loaded)retryLater();
  }finally{checking=false;continueSync();}
 }
 function schedule(){
  if(accountChanged||applying||pending)return;
  if(!session.authenticated){needsSave=false;setStatus('محفوظ على الجهاز','local');return;}
  needsSave=true;clearTimeout(saveTimer);
  if(importing||checking||saving||retryTimer)return;
  if(!ready){retryLater();return;}
  setStatus('محفوظ على الجهاز · جارٍ المزامنة','saving');saveTimer=setTimeout(flush,1000);
 }
 async function flush(){
  if(!session.authenticated||accountChanged||!ready||pending||saving||checking||importing)return;
  if(!maySync()){clearTimeout(saveTimer);setStatus('محفوظ على الجهاز · المزامنة مؤجلة','local');return;}
  clearTimeout(saveTimer);let state=null,sentRevision=revision;saving=true;needsSave=false;
  try{
   await awaitSaved();if(accountChanged)return;state=snapshot();sentRevision=revision;
   const {response:r,body:raw}=await requestProgress({method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({state,revision,accountScope:session.scope})});
   if(accountChanged)return;
   if(r.status===401||r.status===403){stopForAccountChange();return;}
   if(r.status===413){needsSave=false;setStatus('متابعة كبيرة · احتفظ بنسخة احتياطية','capacity');return;}
   // Reconcile with a fresh read. A previous PUT may have committed even if
   // its acknowledgement was lost; identical snapshots are not a conflict.
   if(r.status===409){ready=false;retryRequested=true;return;}
   if(!r.ok)throw Error();const b=cloudBody(raw);revision=b.revision;uncertainSave=null;resetRetry();
   const current=fingerprint(snapshot())===fingerprint(state);mark(state,current);
   if(current)setStatus('محفوظ في حسابك','synced');
   else{needsSave=true;setStatus('محفوظ على الجهاز · جارٍ المزامنة','saving');}
  }catch(error){if(!accountChanged){ready=false;needsSave=true;if(error?.message==='local-storage-unavailable'){localFailure=true;setStatus('تعذّر حفظ الجهاز · صدّر متابعة الجلسة','storage');return;}if(state)uncertainSave={revision:sentRevision,fingerprint:fingerprint(state)};setStatus('محفوظ على الجهاز · المزامنة مؤجلة','local');retryLater();}}
  finally{saving=false;continueSync();}
 }
 window.addEventListener('nafs-storage-error',()=>{localFailure=true;ready=false;clearTimeout(saveTimer);clearRetry();if(!accountChanged)setStatus('تعذّر حفظ الجهاز · صدّر متابعة الجلسة','storage');});
 window.addEventListener('nafs-state-change',()=>{
  if(applying)return;stateGeneration++;
  if(localFailure){
   if(checkingLocalRecovery)return;checkingLocalRecovery=true;
   void awaitSaved().then(()=>{if(accountChanged)return;localFailure=false;if(session.authenticated)initialize();else{ready=true;setStatus('محفوظ على الجهاز','local');}}).catch(()=>{}).finally(()=>{checkingLocalRecovery=false;});
  }else schedule();
 });
 window.addEventListener('nafs-session-changed',stopForAccountChange);
 function resumeSync(){if(accountChanged||pending||!session.authenticated||!maySync())return;resetRetry();initialize();}
 window.addEventListener('online',resumeSync);
 window.addEventListener('pageshow',()=>{suspended=false;resumeSync();});
 window.addEventListener('pagehide',()=>{suspended=true;clearRetry();requestController?.abort();});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')clearRetry();else resumeSync();});
 const dialog=document.createElement('dialog');dialog.className='settings-dialog sync-dialog';dialog.id='syncDialog';dialog.setAttribute('aria-labelledby','syncDialogTitle');document.body.append(dialog);
 function dialogTop(title='حفظ المتابعة'){return `<div class="dialog-top"><h2 id="syncDialogTitle" tabindex="-1">${title}</h2><button class="icon-button" data-sync-close aria-label="إغلاق">${icon('close')}</button></div>`;}
 function focusDialogTitle(){dialog.querySelector('#syncDialogTitle')?.focus();}
 function renderSyncDialog(){
  const damaged=remote?.invalidState;
  const message=accountChanged?'تغيّر الحساب أو انتهت الجلسة. بقي عمل هذه الصفحة محفوظًا بشكل منفصل على الجهاز. حدّث الصفحة لفتح الحساب الحالي.':damaged?'تعذّر التحقق من نسخة الحساب، ولم تُستخدم لتغيير متابعتك. نزّل النسخة المحفوظة للاحتفاظ بها، ثم اختر استبدالها بمتابعة هذا الجهاز إن أردت.':pending?'توجد نسخة مختلفة في حسابك. لم تُستبدل متابعتك الحالية. صدّر نسخة أولًا، ثم اختر المتابعة التي تريد الاحتفاظ بها.':mode==='storage'?'تعذّر حفظ بعض التغييرات على هذا المتصفح. احتفظ بنسخة من متابعة هذه الجلسة قبل إغلاق الصفحة، ثم أعد استيرادها عند توفر الحفظ.':mode==='capacity'?'حجم المتابعة أكبر من حد المزامنة. لم تتغير نسخة حسابك، وبقي عملك على هذا الجهاز. نزّل نسخة احتياطية، ثم اختصر الملاحظات الطويلة قبل إعادة المزامنة.':mode==='synced'?'تم حفظ المتابعة في حسابك، مع نسخة على هذا الجهاز.':session.authenticated?'متابعتك محفوظة على الجهاز. نحاول استئناف المزامنة عند عودة الاتصال؛ يمكنك إعادة فحصها من هنا.':'يمكنك التعلّم دون حساب، وتُحفظ متابعتك على هذا الجهاز فقط. يمكنك نقلها إلى جهاز آخر بتصدير نسخة احتياطية ثم استيرادها هناك.';
  const identity=(restoreRecovery?'<p>لم يكتمل حفظ الاستعادة. هذه نسخة المتابعة التي كانت موجودة قبلها؛ احتفظ بها قبل إغلاق الصفحة.</p><button class="button primary" data-sync-recovery>تنزيل المتابعة قبل الاستعادة</button>':'')+(session.authenticated?(session.signOutPath?`<a class="text-button" href="${esc(session.signOutPath)}" target="_top">تسجيل الخروج من الحساب</a>`:''):(session.signInPath?`<a class="button primary" href="${esc(session.signInPath)}" target="_top">تسجيل الدخول لحفظ المتابعة</a>`:''));
  dialog.innerHTML=dialogTop()+`<p>${message}</p><div class="sync-choices"><button class="button light" data-sync-export>تنزيل نسخة الجهاز</button>${accountChanged?'<button class="button primary" data-sync-refresh>تحديث الصفحة</button>':pending?(damaged?'<button class="button light" data-sync-cloud-backup>تنزيل نسخة الحساب السابقة</button>':'<button class="button primary" data-sync-cloud>استخدام نسخة الحساب</button>')+'<button class="button light" data-sync-local>الاحتفاظ بنسخة الجهاز ومزامنتها</button>':session.authenticated?'<button class="button primary" data-sync-retry>إعادة فحص المزامنة</button>':''}${identity}</div>${!accountChanged?session.availableRestores().map(source=>`<p><button class="text-button" data-sync-restore="${source}">${source==='guest'?'نقل متابعة الزائر إلى حسابي':'استعادة متابعة سابقة من هذا الجهاز'}</button></p>`).join(''):''}<p class="source-line">احتفظ بنسختك عند الانتقال بين أجهزة المدرسة، ولا تدخل بيانات طلاب شخصية في الملاحظات.</p>`;
  if(dialog.open)focusDialogTitle();
 }
 ui.onclick=()=>{renderSyncDialog();dialog.showModal();};
 function confirmRestore(source){
  if(!session.availableRestores().includes(source))return;
  dialog.innerHTML=dialogTop('استعادة متابعة الجهاز')+`<p>${source==='guest'?'هذه متابعة أُنجزت دون تسجيل الدخول على هذا الجهاز.':'هذه متابعة محفوظة قبل فصل الحسابات على هذا الجهاز، وقد تخص مستخدمًا آخر.'} استعدها فقط إذا كانت متابعتك. سيحل محتواها محل المتابعة الحالية، وتبقى النسخة الأصلية على الجهاز.</p><div class="sync-choices"><button class="button light" data-sync-export>تنزيل متابعتي الحالية أولًا</button><button class="button primary" data-sync-confirm-restore="${source}">هذه متابعتي، استعدها</button><button class="button light" data-sync-back>رجوع</button></div>`;
  focusDialogTitle();
 }
 async function restoreStored(source){
  if(accountChanged||!session.availableRestores().includes(source))return;
  const request=++importRequest;stateGeneration++;importing=true;clearTimeout(saveTimer);
  try{
   const next=validate(session.storedWork(source));await awaitReady();if(request!==importRequest)return;
   if(accountChanged)return;await apply(next);if(request!==importRequest)return;rememberReplacement();schedule();toast('استُعيدت المتابعة. بقيت نسختها الأصلية على الجهاز.');dialog.close();
  }catch(error){if(request===importRequest){if(error?.message==='local-storage-unavailable')restoreFailure();else toast('تعذّر استعادة المتابعة السابقة. لم تتغير متابعتك الحالية.');}}
  finally{if(request===importRequest){importing=false;continueSync();}}
 }
 dialog.onclick=async e=>{
  if(e.target.closest('[data-sync-close]'))dialog.close();
  if(e.target.closest('[data-sync-export]'))exportBackup();
  if(e.target.closest('[data-sync-recovery]')&&restoreRecovery)exportBackup(restoreRecovery);
  if(e.target.closest('[data-sync-refresh]'))location.reload();
  if(e.target.closest('[data-sync-back]'))renderSyncDialog();
  const restore=e.target.closest('[data-sync-restore]');if(restore)confirmRestore(restore.dataset.syncRestore);
  const confirm=e.target.closest('[data-sync-confirm-restore]');if(confirm)return restoreStored(confirm.dataset.syncConfirmRestore);
  if(e.target.closest('[data-sync-cloud-backup]')&&typeof remote?.backup==='string')downloadBlob(new Blob([remote.backup],{type:'application/json'}),'نسخة-حساب-نافس-السابقة.json');
  if(e.target.closest('[data-sync-cloud]')&&remote&&!remote.invalidState&&!accountChanged&&!importing){importing=true;const selected=remote;try{await apply(selected.state);if(accountChanged)return;stateGeneration++;revision=selected.revision;const unchanged=fingerprint(snapshot())===fingerprint(selected.state);mark(selected.state,unchanged);pending=false;ready=true;needsSave=!unchanged;setStatus(unchanged?'محفوظ في حسابك':'محفوظ على الجهاز · جارٍ المزامنة',unchanged?'synced':'saving');dialog.close();}catch(error){if(error?.message==='local-storage-unavailable')restoreFailure();else toast('تعذّر اعتماد نسخة الحساب. احتفظ بنسخة احتياطية من متابعة هذه الجلسة.');}finally{importing=false;continueSync();}}
  if(e.target.closest('[data-sync-local]')&&remote&&!accountChanged&&!importing){revision=remote.revision;pending=false;ready=true;dialog.close();flush();}
  if(e.target.closest('[data-sync-retry]')){dialog.close();resetRetry();initialize();}
 };
 $('#exportState').onclick=async()=>{await exportBackup();$('#backupStatus').textContent='جُهّزت نسخة تضم التعلم والألعاب والمكتبة والخطة. احتفظ بالملف بعد تنزيله.';};
 $('#importState').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  const request=++importRequest;stateGeneration++;importing=true;clearTimeout(saveTimer);
  const button=$('#importStateButton');button.disabled=true;button.setAttribute('aria-busy','true');
  $('#backupStatus').textContent='جارٍ التحقق من النسخة وتحميل الأسئلة اللازمة لاستعادتها…';
  try{
   if(f.size>2*1024*1024)throw Error();const raw=JSON.parse(await f.text());if(request!==importRequest)return;
   let next;
   if(raw.version===3)next=validate(raw);
   else if(raw.version===2&&raw.learningState?.version===2)next=validate({version:3,schoolState:raw.schoolState,learningState:raw.learningState,gamesState:{version:1,history:[],active:null}});
   else if(raw.version===1)next={...snapshot(),schoolState:validateSchool(raw)};
   else throw Error();
   await awaitReady();if(request!==importRequest)return;
   // A school-only legacy backup must preserve learning hydrated while waiting.
   if(raw.version===1)next={...snapshot(),schoolState:next.schoolState};
   if(accountChanged)return;await apply(next);if(request!==importRequest)return;rememberReplacement();schedule();$('#backupStatus').textContent='استُعيدت النسخة. راجع حالة الحفظ في الإعدادات لمعرفة وضع المزامنة.';
  }catch(error){if(request===importRequest){if(error?.message==='local-storage-unavailable')restoreFailure();else $('#backupStatus').textContent=error?.message==='learning-bank-unavailable'?'تعذّر تحميل الأسئلة، لذلك لم تُستعد النسخة ولم تتغير متابعتك. تحقق من الاتصال وأعد تحميل الصفحة ثم حاول مجددًا.':'تعذّر الاستيراد. اختر نسخة متابعة صحيحة صُدّرت من نافس.';}}
  finally{if(request===importRequest){importing=false;e.target.value='';button.disabled=false;button.setAttribute('aria-busy','false');continueSync();}}
 };
 const font=$('#fontToggle');let large=false;try{large=localStorage.getItem('nafs-large-text')==='1';}catch{}function updateFont(){document.body.classList.toggle('ui-large',large);font.setAttribute('aria-pressed',String(large));}updateFont();font.onclick=()=>{large=!large;updateFont();try{localStorage.setItem('nafs-large-text',large?'1':'0');}catch{}};
 initialize();
})();
