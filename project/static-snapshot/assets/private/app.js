'use strict';
const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
window.nafsUI={
 reduceMotion:()=>document.body.classList.contains('motion-reduced')||(typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches),
 scrollTo(options={}){window.scrollTo({...options,behavior:this.reduceMotion()?'instant':options.behavior||'smooth'});},
 scrollIntoView(element,options={}){element?.scrollIntoView({...options,behavior:this.reduceMotion()?'instant':options.behavior||'smooth'});},
 focus(element){if(!element||element.disabled||!element.getClientRects().length)return false;if(!element.matches('button,a[href],input,select,textarea,summary,[tabindex]'))element.setAttribute('tabindex','-1');element.focus({preventScroll:true});return true;},
 focusPage(){const root=$('#learningArea')?.hidden?$('#contentArea'):$('#learningArea');return this.focus(root?.querySelector('h1,h2,legend')||$('#main'));},
};
const ar = n => Number(n).toLocaleString('ar-SA', {useGrouping:false});
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon = n => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const grades={all:'جميع الصفوف',g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'};
const subjects={all:'العمل المدرسي',reading:'القراءة',math:'الرياضيات',science:'العلوم'};
const types={training:'تدريب',test:'اختبار محاكي',plan:'خطة ومهارات',form:'نموذج وسجل'};
const pageLabel=n=>n===1?'صفحة واحدة':n===2?'صفحتان':ar(n)+(n<=10?' صفحات':' صفحة');
const subjectIcons={all:'file',reading:'book',math:'math',science:'science'};
const viewTitles={home:'الرئيسية',activity:'صفحة النشاط',practice:'التدريب التفاعلي',games:'الأنشطة والألعاب',videos:'شروحات الفيديو',progress:'تقدّمي ومراجعتي',improvement:'خطة التحسين',coach:'مساعد الشرح',library:'مكتبة المعلم',plans:'الخطة الأسبوعية',tests:'الاختبارات المحاكية',favorites:'المفضلة',print:'حقيبة الطباعة'};
const STORAGE=window.nafsSession?.storageKey('nafs-school-v1')||'nafs-school-v1:guest';
const planPaths=['g3:math','g3:reading','g6:math','g6:reading','g6:science','g9:math','g9:reading','g9:science'];
const blankState=()=>({version:1,favorites:[],queue:[],done:[],weeks:[],notes:{},pathPlans:{},school:'',teacher:''});
let saved=blankState(), storageAvailable=true;
try{const raw=JSON.parse(localStorage.getItem(STORAGE)||'null');if(raw?.version===1)saved=copySchoolState(raw);}catch{storageAvailable=false;}
let schoolBaseline=copySchoolState(saved),schoolFormBaseline=null;
let data,resources=[],view='home',filters={q:'',grade:'all',subject:'all',week:'all',type:'all'},page=1;
const perPage=9;
let currentResource=null,currentPages=[],pageIndex=0,answerMode=false,toastTimer;
const pdfCache=new Map();
const schoolStore=window.NafsStateStore.create({
 key:STORAGE,normalize:raw=>raw?.version===1?copySchoolState(raw):null,merge:mergeSchoolState,
 onCommit(durable){saved=durable;schoolBaseline=copySchoolState(saved);storageAvailable=true;window.dispatchEvent(new Event('nafs-state-change'));updateCounts();},
 onError(){storageAvailable=false;toast('تعذّر الحفظ على هذا المتصفح. استخدم تصدير المتابعة للاحتفاظ بعملك.');},
});
window.whenNafsSchoolSaved=schoolStore.whenSaved;

function copySchoolState(value){
 const next=blankState();
 for(const key of ['favorites','queue','done'])next[key]=[...new Set(Array.isArray(value?.[key])?value[key].filter(id=>typeof id==='string'):[])];
 next.weeks=[...new Set(Array.isArray(value?.weeks)?value.weeks.filter(w=>Number.isInteger(w)&&w>=1&&w<=10):[])];
 for(let week=1;week<=10;week++)if(typeof value?.notes?.[week]==='string')next.notes[week]=value.notes[week].slice(0,2000);
 for(const path of planPaths)if(value?.pathPlans?.[path])next.pathPlans[path]=copyPathPlan(value.pathPlans[path]);
 for(const key of ['school','teacher'])next[key]=typeof value?.[key]==='string'?value[key].slice(0,100):'';
 return next;
}
function copyPathPlan(value){const next={weeks:[...new Set(Array.isArray(value?.weeks)?value.weeks.filter(w=>Number.isInteger(w)&&w>=1&&w<=10):[])],notes:{}};for(let w=1;w<=10;w++)if(typeof value?.notes?.[w]==='string')next.notes[w]=value.notes[w].slice(0,2000);return next;}
function activePlanPath(){const c=window.nafsLearning?.context();return c?.bank&&planPaths.includes(c.grade+':'+c.subject)?c.grade+':'+c.subject:null;}
function currentPathPlan(){return copyPathPlan(saved.pathPlans?.[activePlanPath()]);}
function readSchoolState(){try{const raw=JSON.parse(localStorage.getItem(STORAGE)||'null');return raw?.version===1?copySchoolState(raw):null;}catch{return null;}}
function mergeSchoolState(base,local,remote){
 const next=copySchoolState(remote);
 for(const key of ['favorites','queue','done','weeks']){
  const before=new Set(base[key]),current=new Set(local[key]),removed=new Set(base[key].filter(id=>!current.has(id)));
  let merged=next[key].filter(id=>!removed.has(id));
  for(const id of local[key])if(!before.has(id)&&!merged.includes(id))merged.push(id);
  // An explicit local bag reorder wins for surviving entries; new entries
  // from another tab remain appended, and its removed entries stay removed.
  if(key==='queue'&&JSON.stringify(base[key].filter(id=>current.has(id)))!==JSON.stringify(local[key].filter(id=>before.has(id))))merged=[...local[key].filter(id=>merged.includes(id)),...merged.filter(id=>!current.has(id))];
  next[key]=merged;
 }
 for(let week=1;week<=10;week++)if(local.notes[week]!==base.notes[week]){if(Object.hasOwn(local.notes,week))next.notes[week]=local.notes[week];else delete next.notes[week];}
 for(const path of planPaths){
  const before=copyPathPlan(base.pathPlans?.[path]),current=copyPathPlan(local.pathPlans?.[path]),durable=copyPathPlan(next.pathPlans?.[path]);
  if(!base.pathPlans?.[path]&&!local.pathPlans?.[path]&&!next.pathPlans?.[path])continue;
  const removed=new Set(before.weeks.filter(w=>!current.weeks.includes(w)));durable.weeks=durable.weeks.filter(w=>!removed.has(w));
  for(const w of current.weeks)if(!before.weeks.includes(w)&&!durable.weeks.includes(w))durable.weeks.push(w);
  for(let w=1;w<=10;w++)if(current.notes[w]!==before.notes[w]){if(Object.hasOwn(current.notes,w))durable.notes[w]=current.notes[w];else delete durable.notes[w];}
  next.pathPlans[path]=durable;
 }
 for(const key of ['school','teacher'])if(local[key]!==base[key])next[key]=local[key];
 return next;
}
function refreshSchoolControls(previous){
 updateCounts();updateDialogQueue();
 for(const button of $$('.resource-card [data-action]')){
  const id=button.closest('[data-id]')?.dataset.id,r=resources.find(r=>r.id===id),action=button.dataset.action;if(!r||!['favorite','done','queue'].includes(action))continue;
  const on=saved[{favorite:'favorites',done:'done',queue:'queue'}[action]].includes(id);
  button.classList.toggle(action==='favorite'?'saved':'on',on);button.setAttribute('aria-pressed',String(on));
  button.setAttribute('aria-label',(action==='favorite'?(on?'إزالة من المفضلة':'حفظ في المفضلة'):action==='done'?(on?'إلغاء إنجاز':'إنجاز'):(on?'إزالة من':'إضافة إلى')+' حقيبة الطباعة')+': '+r.title);
  if(action!=='favorite')button.title=action==='done'?(on?'تم الإنجاز؛ اضغط للتراجع':'تحديد كمُنجز'):(on?'إزالة من حقيبة الطباعة':'إضافة لحقيبة الطباعة');
 }
 const pathPlan=currentPathPlan();
 for(const note of $$('#plansView [data-note]'))if(note!==document.activeElement)note.value=pathPlan.notes[note.dataset.note]||'';
 for(const checkbox of $$('#plansView [data-complete-week]')){const week=Number(checkbox.dataset.completeWeek),done=pathPlan.weeks.includes(week),row=checkbox.closest('.plan-row');checkbox.checked=done;row?.classList.toggle('done',done);const number=row&&$('.week-number',row);if(number)number.textContent=done?'✓':ar(week);}
 const summary=$('.plan-summary');if(summary)summary.innerHTML=ar(pathPlan.weeks.length)+' <small>/ ١٠</small>';
 for(const [key,id]of [['school','schoolName'],['teacher','teacherName']]){const input=$('#'+id);if(input&&input!==document.activeElement&&input.value===previous[key]){input.value=saved[key];if(schoolFormBaseline)schoolFormBaseline[key]=saved[key];}}
}
function persist({replace=false}={}){
 // Capture each local intent, then merge inside the shared cross-tab lock.
 // Advancing the intent baseline now preserves add-then-remove while queued.
 const current=copySchoolState(saved),operation={base:copySchoolState(schoolBaseline),local:current,replace};schoolBaseline=copySchoolState(current);
 const task=schoolStore.write(operation);updateCounts();return task;
}
window.addEventListener('storage',event=>{
 if(event.key!==STORAGE||!event.newValue)return;const remote=readSchoolState();if(!remote)return;
 const previous=saved;saved=schoolStore.overlay(mergeSchoolState(schoolBaseline,copySchoolState(saved),remote));schoolBaseline=copySchoolState(saved);
 // Keep focus, typed text and open plan rows. No write or sync event is echoed.
 refreshSchoolControls(previous);
});
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3500);}
function toggleSaved(key,id){const at=saved[key].indexOf(id);at<0?saved[key].push(id):saved[key].splice(at,1);persist();return at<0;}
function normalize(s){return String(s).normalize('NFKD').replace(/[\u064b-\u065f\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).toLowerCase();}
function updateCounts(){
 $('#favCount').textContent=ar(saved.favorites.length);$('#queueCount').textContent=ar(saved.queue.length);$('#printCountPill').textContent=ar(saved.queue.length);$('#doneTotal').textContent=ar(saved.done.length);
 const completed=currentPathPlan().weeks.length,pct=completed*10;$('#sideProgress').textContent=ar(pct)+'٪';$('#sideProgressBar').style.width=pct+'%';$('#weekDoneText').textContent=ar(completed)+' من ١٠ أسابيع مكتملة';
}
function filterResources(){
 const words=normalize(filters.q).trim().split(/\s+/).filter(Boolean);
 return resources.filter(r=>
  r.id!=='form-reference'&&(view!=='tests'||r.kind==='test')&&(view!=='favorites'||saved.favorites.includes(r.id))&&
  (filters.grade==='all'||r.grade===filters.grade||r.grade==='all')&&
  (filters.subject==='all'||r.subject===filters.subject||r.subject==='all')&&
  (filters.week==='all'||r.weeks.includes(Number(filters.week)))&&
  (view==='tests'||filters.type==='all'||r.kind===filters.type)&&
  words.every(w=>r.normalized.includes(w))
 );
}
function resetFilters(){filters={q:'',grade:'all',subject:'all',week:'all',type:'all'};syncFilters();page=1;render();}
function syncFilters(){for(const id of ['grade','subject','week'])$('#'+id).value=filters[id];$('#search').value=filters.q;$('#subject option[value="science"]').disabled=filters.grade==='g3';$$('#typeTabs button').forEach(b=>{b.classList.toggle('active',b.dataset.type===filters.type);b.setAttribute('aria-pressed',String(b.dataset.type===filters.type));});}
const currentRoute=()=>location.hash||'#home';
let renderedRoute=null,routeRevision=0,scrollFrame=0;
function routeView(){return location.hash.startsWith('#activity/')?'activity':location.hash.startsWith('#improvement/')?'improvement':location.hash.startsWith('#resource/')?'library':(Object.hasOwn(viewTitles,location.hash.slice(1))?location.hash.slice(1):'home');}
function routedResource(){
 if(!location.hash.startsWith('#resource/'))return null;
 try{const id=decodeURIComponent(location.hash.slice(10));return resources.find(r=>r.id===id&&r.id!=='form-reference')||false;}catch{return false;}
}
function syncResourceSelection(resource){
 if(!resource||!['g3','g6','g9'].includes(resource.grade)||!['math','reading','science'].includes(resource.subject))return;
 const context=window.nafsLearning?.context();
 if(context&&(context.grade!==resource.grade||context.subject!==resource.subject))window.nafsLearning.setSelection(resource.grade,resource.subject);
}
function captureRouteState(){
 if(renderedRoute!==currentRoute())return;
 const state={hash:currentRoute(),top:Math.max(0,window.scrollY||0),left:Math.max(0,window.scrollX||0),page,filters:{...filters},openWeeks:$$('#plansView details[open]').map(row=>row.dataset.week)};
 history.replaceState({...history.state,nafsNavigation:state},'',location.href);
}
function closeRouteOverlays(){closeNav();$$('dialog[open]').forEach(dialog=>dialog.close());}
function navigateRoute(hash,options={}){
 if(typeof hash!=='string'||!hash.startsWith('#'))return;
 const changed=currentRoute()!==hash;
 if(!changed&&!options.refresh){closeNav();return;}
 captureRouteState();
 if(changed&&options.resetFilters)filters={q:'',grade:'all',subject:'all',week:'all',type:'all'};
 if(changed){const nextState={nafsNavigation:{hash,top:0,left:0,page:1,filters:{...filters},openWeeks:[]}};history[options.replace?'replaceState':'pushState'](nextState,'',hash);}
 routeRevision++;view=routeView();page=1;closeRouteOverlays();
 window.dispatchEvent(new CustomEvent('nafs-navigation',{detail:{view,history:false}}));
 render();window.nafsUI.focusPage();window.nafsUI.scrollTo({top:0,behavior:'instant'});
}
window.nafsUI.navigate=navigateRoute;
function go(next,options={}){
 if(!Object.hasOwn(viewTitles,next))next='home';
 navigateRoute('#'+next,{...options,resetFilters:next==='tests'||next==='favorites'});
}
function onRouteHistory(){
 // A browser traversal emits both popstate and hashchange. Render it once.
 if(currentRoute()===renderedRoute)return;
 const revision=++routeRevision,entry=history.state?.nafsNavigation,hash=currentRoute();
 closeRouteOverlays();view=routeView();page=1;
 if(entry?.hash===hash){if(entry.filters)filters={...entry.filters};page=entry.page||1;}
 window.dispatchEvent(new CustomEvent('nafs-navigation',{detail:{view,history:true}}));
 render();window.nafsUI.focusPage();
 if(view==='plans')for(const week of entry?.hash===hash?entry.openWeeks||[]:[]){const row=$('#plansView details[data-week="'+week+'"]');if(row)row.open=true;}
 requestAnimationFrame(()=>{if(revision!==routeRevision||currentRoute()!==hash)return;window.nafsUI.scrollTo({top:entry?.hash===hash?entry.top||0:0,left:entry?.hash===hash?entry.left||0:0,behavior:'instant'});});
}
try{history.scrollRestoration='manual';}catch{}
window.addEventListener('scroll',()=>{if(scrollFrame)return;scrollFrame=requestAnimationFrame(()=>{scrollFrame=0;captureRouteState();});},{passive:true});
function render(){
 renderedRoute=currentRoute();
 if(!data){$('#learningArea').hidden=true;$('#contentArea').hidden=true;$('#loadState').hidden=false;return;}
 $('#loadState').hidden=true;document.title=viewTitles[view]+' | نافس';
 const isLearning=['home','practice','progress','improvement','coach','games','activity','videos'].includes(view);
 $('#learningArea').hidden=!isLearning;$('#contentArea').hidden=isLearning;
 $$('.mobile-dock a').forEach(a=>{const current=a.dataset.mobileView===(view==='activity'?'games':view);a.classList.toggle('active',current);if(current)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 if(isLearning){$('#hero').hidden=true;$('#summary').hidden=true;$('#crumb').textContent=viewTitles[view];$$('#nav a').forEach(a=>{a.classList.toggle('active',a.dataset.view===(view==='activity'?'games':view));if(a.dataset.view===(view==='activity'?'games':view))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});updateCounts();if(window.renderLearning)window.renderLearning();return;}

 $('#crumb').textContent=viewTitles[view];$('#sectionTitle').textContent=viewTitles[view];
 $$('#nav a').forEach(a=>{a.classList.toggle('active',a.dataset.view===(view==='activity'?'games':view));if(a.dataset.view===(view==='activity'?'games':view))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 const isLibrary=view==='library',isPlan=view==='plans',isPrint=view==='print';
 $('#hero').hidden=true;$('#summary').hidden=true;$('#filters').hidden=isPlan||isPrint;$('#resultToolbar').hidden=isPlan||isPrint;$('#typeTabs').hidden=view==='tests';$('#resourceGrid').hidden=isPlan||isPrint;$('#pagination').hidden=isPlan||isPrint;$('#plansView').hidden=!isPlan;$('#printView').hidden=!isPrint;$('#openPrintBtn').hidden=isPrint;
 const desc={library:'ابحث عن مهارة، أو صفِّ المحتوى لتجد المورد المناسب.',plans:'دورة عمل من التشخيص إلى التهيئة، مع ملاحظاتك ومتابعة التنفيذ.',tests:'نسخ الطالب جاهزة للطباعة، ومفاتيح المعلم في عرض منفصل.',favorites:'الموارد التي حفظتها للعودة إليها بسرعة على هذا المتصفح.',print:'اجمع الموارد المطلوبة في ملف PDF واحد، أو اطبعها مباشرة.'};
 $('#sectionDescription').textContent=desc[view];$('#sectionEyebrow').textContent=isPlan?'خطة واضحة لكل خطوة.':isPrint?'محتواك المختار. جاهز للحصة.':'وصول أسرع. وقت أكثر للتعليم.';
 $('#contextNote').hidden=!isPlan&&view!=='tests';
 if(isPlan)$('#contextNote').textContent='خطة مقترحة قابلة للتخصيص وفق نتائج الطالب والوقت المتاح. تُحفظ الملاحظات والإنجاز لكل صف ومادة على حدة.';
 if(view==='tests')$('#contextNote').textContent='نماذج تدريبية مدرسية غير رسمية من ملفك الشامل. التنزيل والطباعة للحقيبة يستخدمان نسخة الطالب فقط؛ مفتاح الإجابة متاح بشكل منفصل داخل كل اختبار.';
 const directResource=routedResource();
 if(directResource){filters={q:'',grade:directResource.grade,subject:directResource.subject,week:'all',type:'all'};syncResourceSelection(directResource);}
 syncFilters();updateCounts();
 if(isPlan)return renderPlans();if(isPrint)return renderQueue();
 if(directResource===false){$('#resultCount').textContent='';$('#resourceGrid').innerHTML=empty('لم نعثر على هذا المورد','تحقق من الرابط، أو اختر المورد من المكتبة.','browse');$('#pagination').innerHTML='';return;}
 const rows=filterResources();const totalPages=Math.max(1,Math.ceil(rows.length/perPage));page=Math.min(page,totalPages);
 $('#resultCount').textContent='الموارد: '+ar(rows.length)+(rows.length?' • عرض '+ar((page-1)*perPage+1)+'–'+ar(Math.min(page*perPage,rows.length)):'');
 const noFavorites=view==='favorites'&&!resources.some(r=>r.id!=='form-reference'&&saved.favorites.includes(r.id));
 $('#resourceGrid').innerHTML=rows.length?rows.slice((page-1)*perPage,page*perPage).map(card).join(''):noFavorites?empty('لم تحفظ أي مورد بعد','استعرض المكتبة، واحفظ الموارد بعلامة المفضلة لتعود إليها بسهولة.','browse'):empty(view==='favorites'?'لا توجد موارد محفوظة تطابق اختيارك':'لم نجد موردًا بهذه التصفية',view==='favorites'?'غيّر عوامل التصفية، أو امسحها لعرض جميع مواردك المحفوظة.':'جرّب اسم مهارة أقصر، أو غيّر الصف أو المادة أو الأسبوع.','reset');
 $('#pagination').innerHTML=totalPages>1?`<button data-page="${page-1}" ${page===1?'disabled':''} aria-label="الصفحة السابقة">${icon('chevron')}</button>${Array.from({length:totalPages},(_,i)=>`<button data-page="${i+1}" class="${page===i+1?'current':''}" aria-label="صفحة النتائج ${ar(i+1)}" ${page===i+1?'aria-current="page"':''}>${ar(i+1)}</button>`).join('')}<button data-page="${page+1}" ${page===totalPages?'disabled':''} aria-label="الصفحة التالية">${icon('arrow')}</button>`:'';
 if(directResource&&!$('#resourceDialog').open){const hash=currentRoute();requestAnimationFrame(()=>{if(currentRoute()===hash&&!$('#resourceDialog').open)openResource(directResource.id);});}
}
function empty(title,description,action){return `<div class="empty-state">${icon(view==='favorites'?'bookmark':view==='print'?'print':'search')}<h3>${title}</h3><p>${description}</p><button class="button primary" data-action="${action}">${action==='browse'?'استعرض مكتبة المحتوى':'مسح التصفية'}</button></div>`;}
function card(r){
 const fav=saved.favorites.includes(r.id),done=saved.done.includes(r.id),queued=saved.queue.includes(r.id);
 const weekLabels=r.weeks.length>4?`<span>أسابيع متعددة</span>`:r.weeks.map(w=>`<span>الأسبوع ${ar(w)}</span>`).join('');
 return `<article class="resource-card" data-id="${r.id}"><div class="card-visual ${r.subject==='all'?'form':r.subject}"><div class="visual-label">${subjects[r.subject]}<small>${r.kind==='test'?'تطبيق • تحليل • تحسين':r.kind==='training'?'فهم • ممارسة • إتقان':'تخطيط • متابعة • أثر'}</small></div>${icon(r.kind==='test'?'test':subjectIcons[r.subject])}<button class="visual-corner ${fav?'saved':''}" data-action="favorite" aria-pressed="${fav}" aria-label="${fav?'إزالة من المفضلة':'حفظ في المفضلة'}: ${esc(r.title)}">${icon('bookmark')}</button></div><div class="card-body"><div class="card-meta"><span>${grades[r.grade]}</span><span class="type-label">${types[r.kind]}</span></div><h3><button class="card-title" data-action="open">${esc(r.title)}</button></h3><p class="card-description">${r.kind==='test'?'نسخة طالب مستقلة، مع مفتاح إجابة للمعلم.':r.kind==='training'?(r.term===1?'الفصل الدراسي الأول':'الفصل الدراسي الثاني')+' • '+pageLabel(r.pages.length)+' من التدريب الأصلي.':esc(r.description)}</p><div class="week-tags">${weekLabels}</div><div class="card-bottom"><button class="card-open" data-action="${r.kind==='test'?'solve':'open'}">${r.kind==='test'?'حلّ الاختبار':'عرض المحتوى'} ${icon('arrow')}</button><div class="card-tools"><button data-action="done" class="${done?'on':''}" aria-pressed="${done}" title="${done?'تم الإنجاز؛ اضغط للتراجع':'تحديد كمُنجز'}" aria-label="${done?'إلغاء إنجاز':'إنجاز'}: ${esc(r.title)}">${icon('check')}</button><button data-action="queue" class="${queued?'on':''}" aria-pressed="${queued}" title="${queued?'إزالة من حقيبة الطباعة':'إضافة لحقيبة الطباعة'}" aria-label="${queued?'إزالة من':'إضافة إلى'} حقيبة الطباعة: ${esc(r.title)}">${icon('print')}</button></div></div></div></article>`;
}
function planContextLabel(){
 const context=window.nafsLearning?.context();
 if(context?.bankError)return 'تعذّر تجهيز مسار التعلّم';
 return context?.bank?grades[context.grade]+' · '+subjects[context.subject]:'جارٍ تجهيز مسار التعلّم';
}
function refreshPlanContext(){
 const label=$('#plansView .plan-context-note b');
 if(label){const text=planContextLabel();if(label.textContent!==text)label.textContent=text;}
 if(view!=='plans')return;
 const context=window.nafsLearning?.context(),path=activePlanPath(),pathPlan=currentPathPlan();
 window.NafsSkillExports?.refreshPlans($('#plansView'),context);
 for(const row of $$('#plansView .plan-row')){
  const week=Number(row.dataset.week),body=$('.plan-week-content',row);
  if(body&&window.nafsImprovement?.weeklyMarkup){const markup=window.nafsImprovement.weeklyMarkup(week,context);if(body.innerHTML!==markup)body.innerHTML=markup;}
  const note=$('[data-note]',row),check=$('[data-complete-week]',row);
  if(note){note.disabled=!path;if(note!==document.activeElement)note.value=pathPlan.notes[week]||'';}
  if(check){check.disabled=!path;check.checked=pathPlan.weeks.includes(week);row.classList.toggle('done',check.checked);const number=$('.week-number',row);if(number)number.textContent=check.checked?'✓':ar(week);}
 }
 const grade=$('#planGrade'),subject=$('#planSubject');
 if(grade){grade.disabled=!path;grade.value=context?.grade||'g3';}
 if(subject){subject.disabled=!path;subject.value=context?.subject||'math';const science=$('option[value="science"]',subject);if(science)science.disabled=context?.grade==='g3';}
 const summary=$('.plan-summary');if(summary)summary.innerHTML=ar(pathPlan.weeks.length)+' <small>/ ١٠</small>';
 window.nafsVideos?.hydrate($('#plansView'));
 updateCounts();
}
window.addEventListener('nafs-learning-hydrated',refreshPlanContext);
window.addEventListener('nafs-learning-hydrated',()=>syncResourceSelection(routedResource()));
window.addEventListener('nafs-learning-failed',refreshPlanContext);
window.addEventListener('nafs-activities-ready',refreshPlanContext);
window.addEventListener('nafs-improvement-ready',refreshPlanContext);
function renderPlans(){
 const planPath=planContextLabel(),path=activePlanPath(),context=window.nafsLearning?.context(),pathPlan=currentPathPlan();
 const legacy=Object.entries(saved.notes).filter(([,note])=>note.trim());
 $('#plansView').innerHTML=`<div class="plan-intro"><div><h3>خطة أسبوعية. وخطوة واضحة.</h3><p>اختر المسار، ثم نفّذ ما يناسب احتياج الطالب في كل أسبوع.</p><p class="plan-context-note">خطة <b>${esc(planPath)}</b></p></div><span class="plan-summary" aria-label="الأسابيع المكتملة في المسار">${ar(pathPlan.weeks.length)} <small>/ ١٠</small></span></div>${window.NafsSkillExports?.toolbar(context)||''}<div class="plan-path-picker"><label for="planGrade">الصف<select id="planGrade" ${path?'':'disabled'}>${Object.entries(grades).filter(([key])=>key!=='all').map(([key,label])=>`<option value="${key}" ${context?.grade===key?'selected':''}>${label}</option>`).join('')}</select></label><label for="planSubject">المادة<select id="planSubject" ${path?'':'disabled'}>${Object.entries(subjects).filter(([key])=>key!=='all').map(([key,label])=>`<option value="${key}" ${context?.subject===key?'selected':''} ${context?.grade==='g3'&&key==='science'?'disabled':''}>${label}</option>`).join('')}</select></label><button class="button light" data-plan-improvement>${icon('chart')} خطة التحسين من النتائج</button></div>${data.plans.map(p=>`<details class="plan-row ${pathPlan.weeks.includes(p.week)?'done':''}" data-week="${p.week}"><summary><span class="week-number">${pathPlan.weeks.includes(p.week)?'✓':ar(p.week)}</span><div class="week-info"><small>الأسبوع ${ar(p.week)}</small><h3>${esc(p.title)}</h3></div><span class="week-focus">${esc(p.focus)}</span>${icon('chevron').replace('<svg','<svg class="summary-chevron"')}</summary><div class="plan-details"><div class="plan-week-content">${window.nafsImprovement?.weeklyMarkup(p.week,context)||'<p role="status">جارٍ تجهيز أنشطة المسار…</p>'}</div><label class="note-label" for="note-${p.week}">ملاحظات التنفيذ لهذا المسار <span>(تُحفظ تلقائيًا)</span></label><textarea id="note-${p.week}" class="plan-note" maxlength="2000" data-note="${p.week}" ${path?'':'disabled'} placeholder="الهدف، موعد التنفيذ، أو ملاحظة للمتابعة…">${esc(pathPlan.notes[p.week]||'')}</textarea><div class="plan-actions">${window.NafsSkillExports?.button(context,{scope:'week',week:p.week},'تنزيل مهارات الأسبوع')||''}<button class="button light" data-library-week="${p.week}">ملفات هذا المسار ${icon('file')}</button><label class="week-check"><input type="checkbox" data-complete-week="${p.week}" ${pathPlan.weeks.includes(p.week)?'checked':''} ${path?'':'disabled'}>اكتمل تنفيذ الأسبوع</label></div></div></details>`).join('')}${legacy.length?`<details class="plan-legacy"><summary>ملاحظات الخطة السابقة</summary><p>ملاحظاتك المحفوظة قبل تخصيص الخطة لكل صف ومادة.</p>${legacy.map(([week,note])=>`<section><h3>الأسبوع ${ar(week)}</h3><p>${esc(note)}</p></section>`).join('')}</details>`:''}`;
 window.nafsVideos?.hydrate($('#plansView'));
}
function renderQueue(){
 const rows=saved.queue.map(id=>resources.find(r=>r.id===id)).filter(Boolean);const count=rows.reduce((s,r)=>s+r.pages.length,0);
 if(!rows.length){$('#printView').innerHTML=empty('حقيبة الطباعة جاهزة لاختيارك','أضف الموارد عبر أيقونة الطباعة على البطاقات، ثم نزّلها مجتمعة بترتيب اختيارك.','browse');return;}
 $('#printView').innerHTML=`<div class="print-toolbar"><div><h3>الموارد: ${ar(rows.length)} • الصفحات: ${ar(count)}</h3><p>نسخ الطالب فقط، دون مفاتيح الإجابة. الترتيب حسب إضافتك للموارد.</p></div><div><button class="button primary" id="downloadBundle">${icon('download')}تنزيل الموارد PDF</button><button class="button light" id="printBundle">${icon('print')}طباعة الموارد</button></div></div><div class="queue-list">${rows.map((r,i)=>`<div class="queue-row" data-id="${r.id}"><span>${ar(i+1)}</span><div><h3>${esc(r.title)}</h3><small>${grades[r.grade]} · ${subjects[r.subject]} · ${pageLabel(r.pages.length)}</small></div><button data-action="move-up" ${i===0?'disabled':''} aria-label="تقديم ${esc(r.title)} في ترتيب الطباعة">↑</button><button data-action="move-down" ${i===rows.length-1?'disabled':''} aria-label="تأخير ${esc(r.title)} في ترتيب الطباعة">↓</button><button data-action="open">عرض</button><button class="remove" data-action="queue">إزالة</button></div>`).join('')}</div><div class="queue-footer"><span>للطباعة من الجوال: نزّل PDF ثم اختر الطباعة من عارض الملفات.</span><button class="reset-button" id="clearQueue">إزالة كل الموارد</button></div>`;
 $('#downloadBundle').onclick=()=>withBusy($('#downloadBundle'),()=>downloadPdf(rows,'حقيبة-نافس'));
 $('#printBundle').onclick=()=>printRows(rows,true);
 $('#clearQueue').onclick=()=>{saved.queue=[];persist();renderQueue();toast('تمت إزالة الموارد من حقيبة الطباعة');};
}
function openResource(id,asAnswer=false){
 const r=resources.find(x=>x.id===id&&x.id!=='form-reference');if(!r)return;
 const hash='#resource/'+encodeURIComponent(id);if(currentRoute()!==hash){navigateRoute(hash);return;}
 if(asAnswer&&!r.answerPages.length)asAnswer=false;
 currentResource=r;$('#solveResource').hidden=r.kind!=='test'||asAnswer;$('#solveResource').onclick=()=>{$('#resourceDialog').close();window.startNafsResource?.(r.id);};answerMode=asAnswer;currentPages=asAnswer?r.answerPages:r.pages;pageIndex=0;
 $('#dialogTitle').textContent=(asAnswer?'مفتاح الإجابة · ':'')+r.title;
 $('#dialogMeta').textContent=grades[r.grade]+' · '+subjects[r.subject]+' · '+types[r.kind];
 $('#answerResource').hidden=!r.answerPages.length;$('#answerResource').textContent=asAnswer?'العودة إلى نسخة الطالب':'مفتاح الإجابة للمعلم';
 $('#queueResource').hidden=asAnswer;updateDialogQueue();
 $('#downloadResource').innerHTML=icon('download')+(asAnswer?'تنزيل مفتاح الإجابة':'تنزيل PDF');
 if(r.kind==='training')$('#answerResource').textContent=asAnswer?'العودة إلى تدريب الطالب':'إجابات التدريب للمعلم';
 showPage();if(!$('#resourceDialog').open)$('#resourceDialog').showModal();
}
function updateDialogQueue(){if(!currentResource)return;$('#queueResource').innerHTML=icon(saved.queue.includes(currentResource.id)?'check':'plus')+(saved.queue.includes(currentResource.id)?'مضاف للحقيبة':'إضافة للحقيبة');}
function showPage(){
 const img=$('#pageImage');img.classList.remove('zoom');img.hidden=false;$('#imageError').hidden=true;img.alt=(answerMode?'مفتاح الإجابة: ':'')+currentResource.title+'، الصفحة '+ar(pageIndex+1);img.src=`pages/${currentResource.source}/${currentPages[pageIndex]}.webp`;
 const zoom=$('#zoomPage');if(zoom){zoom.setAttribute('aria-pressed','false');zoom.textContent='تكبير الصفحة';}
 $('#pageIndicator').textContent='صفحة '+ar(pageIndex+1)+' من '+ar(currentPages.length);$('#prevPage').disabled=pageIndex===0;$('#nextPage').disabled=pageIndex===currentPages.length-1;
 $('.page-stage').scrollTo(0,0);
}
async function withBusy(button,fn){
 if(button.disabled)return;
 const text=button.innerHTML,label='جارٍ التجهيز…';button.disabled=true;button.setAttribute('aria-busy','true');button.textContent=label;
 try{await fn();}catch(e){console.error('NAFS operation failed',e);toast('تعذّر تجهيز الملف. تحقق من الاتصال ثم أعد المحاولة.');}
 finally{button.disabled=false;button.removeAttribute('aria-busy');if(button.textContent===label)button.innerHTML=text;}
}
async function readAsset(url,format,timeout=20000){
 const controller=new AbortController();let timer;
 // Cover headers AND the response body. Even a stalled body releases its
 // waiting control, and a later response cannot replace a successful retry.
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('Asset request timed out'));},timeout);});
 try{return await Promise.race([(async()=>{const response=await fetch(url,{signal:controller.signal,credentials:'same-origin'});if(!response.ok)throw Error('Asset unavailable');return response[format]();})(),deadline]);}
 finally{clearTimeout(timer);}
}
function sourceBytes(source){
 if(!pdfCache.has(source)){
  const request=readAsset(data.sources[source].url,'arrayBuffer',45000).catch(error=>{if(pdfCache.get(source)===request)pdfCache.delete(source);throw error;});
  pdfCache.set(source,request);
 }
 return pdfCache.get(source);
}
let downloadCleanup=null;
function downloadBlob(blob,name){
 downloadCleanup?.();
 const previous=$('#downloadReady');if(previous){URL.revokeObjectURL(previous.dataset.url);previous.remove();}
 const url=URL.createObjectURL(blob),box=document.createElement('div');box.id='downloadReady';box.className='download-ready';box.dataset.url=url;box.setAttribute('role','status');box.innerHTML='<span class="download-copy"><strong>ملفك جاهز</strong><b class="download-name"></b><small>إذا لم يبدأ التنزيل، اضغط «تحميل الملف المجهّز». ولحفظ PDF على الجوال، يمكنك فتحه ثم اختيار الحفظ أو المشاركة من عارض الملف.</small></span><a class="button primary">تحميل الملف المجهّز</a><a class="button light" data-open-file hidden>فتح PDF</a><button class="button light" data-share-file hidden>حفظ / مشاركة الملف</button><button class="icon-button" data-close-download aria-label="إغلاق رابط التنزيل">'+icon('close')+'</button>';
 box.querySelector('.download-name').textContent=name;
 const link=box.querySelector('a');link.href=url;link.download=name;link.target='_blank';link.rel='noopener';const dialog=document.activeElement?.closest('dialog[open]')||$$('dialog[open]').at(-1);if(dialog)dialog.querySelector('.dialog-top').after(box);else document.body.append(box);
 let timer,closed=false;const cleanup=()=>{closed=true;clearTimeout(timer);URL.revokeObjectURL(url);box.remove();if(downloadCleanup===cleanup)downloadCleanup=null;};downloadCleanup=cleanup;box.querySelector('[data-close-download]').onclick=cleanup;
 const retain=()=>{clearTimeout(timer);if(!closed)timer=setTimeout(cleanup,600000);};retain();link.onclick=retain;
 const open=box.querySelector('[data-open-file]');if(blob.type==='application/pdf'){open.hidden=false;open.href=url;open.target='_blank';open.rel='noopener';open.onclick=retain;}
 // File preparation can outlast the browser's user-activation window. Offer
 // native sharing only from a fresh, explicit tap on an already prepared file.
 const share=box.querySelector('[data-share-file]');let file;
 try{if(typeof File==='function'&&typeof navigator!=='undefined'&&typeof navigator.share==='function'&&typeof navigator.canShare==='function'){file=new File([blob],name,{type:blob.type});share.hidden=!navigator.canShare({files:[file]});}}catch{share.hidden=true;}
 if(!share.hidden)share.onclick=async()=>{if(share.disabled)return;share.disabled=true;retain();try{await navigator.share({files:[file]});}catch(error){if(error?.name!=='AbortError')toast('تعذّرت المشاركة. استخدم تحميل الملف أو فتح PDF لحفظه.');}finally{share.disabled=false;retain();}};
 try{link.click();}catch{toast('ملفك جاهز. اضغط على «تحميل الملف المجهّز» لتنزيله.');}
}
let pdfLibraryPromise,pdfPreparing=false;
function loadPdfLibrary(){
 if(window.PDFLib)return Promise.resolve();
 if(!pdfLibraryPromise)pdfLibraryPromise=new Promise((resolve,reject)=>{
  const script=document.createElement('script');let settled=false,timer;
  const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);script.onload=null;script.onerror=null;if(error){script.remove();reject(error);}else resolve();};
  script.src='vendor/pdf-lib.min.js';script.onload=()=>finish(window.PDFLib?null:Error('PDF library unavailable'));script.onerror=()=>finish(Error('PDF library unavailable'));
  timer=setTimeout(()=>finish(Error('PDF library timed out')),15000);
  try{document.head.append(script);}catch(error){finish(error);}
 }).catch(error=>{pdfLibraryPromise=null;throw error;});
 return pdfLibraryPromise;
}
async function downloadPdf(rows,name,answer=false){
 if(pdfPreparing){toast('يجري تجهيز ملف آخر. انتظر اكتماله ثم أعد المحاولة.');return;}
 pdfPreparing=true;
 try{
 if(!window.PDFLib)await loadPdfLibrary();
 const merged=await PDFLib.PDFDocument.create();
 const requests=rows.flatMap(r=>(answer?r.answerPages:r.pages).map(page=>({source:r.source,index:page-1})));
 // Copy each source once so fonts, diagrams and logos are shared in the output.
 // Reassemble in the user's exact selection order, including repeated pages.
 for(const source of new Set(requests.map(r=>r.source))){const group=requests.filter(r=>r.source===source),doc=await PDFLib.PDFDocument.load(await sourceBytes(source)),pages=await merged.copyPages(doc,group.map(r=>r.index));group.forEach((r,i)=>r.page=pages[i]);}
 requests.forEach(r=>merged.addPage(r.page));
 merged.setTitle(name);merged.setCreator('NAFS School Workspace');
 downloadBlob(new Blob([await merged.save()],{type:'application/pdf'}),name+'.pdf');void window.NafsMetrics?.record('pdf_prepared');toast('ملف PDF جاهز للتنزيل.');
 }finally{pdfPreparing=false;}
}
function printRows(rows,cover=false,answer=false){
 const win=window.open('','_blank');if(!win){toast('اسمح بفتح نافذة الطباعة، أو استخدم تنزيل PDF.');return;}
 const total=rows.reduce((s,r)=>s+(answer?r.answerPages:r.pages).length,0);
 const header=cover?`<section class="cover"><div class="eyebrow">الملف المدرسي المتكامل</div><h1>حقيبة نافس</h1><p>${esc(saved.school||'المحتوى المختار للطباعة')}</p>${saved.teacher?'<p>إعداد: '+esc(saved.teacher)+'</p>':''}<p>الموارد: ${ar(rows.length)} · الصفحات: ${ar(total)}</p><ol>${rows.map(r=>`<li>${esc(r.title)}<small>${grades[r.grade]} · ${subjects[r.subject]}</small></li>`).join('')}</ol><footer>محتوى دعم مدرسي مستقل • نسخ الطالب دون مفاتيح الإجابة</footer></section>`:'';
 const images=rows.flatMap(r=>(answer?r.answerPages:r.pages).map(p=>`<section class="sheet"><img src="${new URL(`pages/${r.source}/${p}.webp`,location.href).href}" alt="${esc(r.title)}"></section>`)).join('');
 win.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>طباعة حقيبة نافس</title><style>@font-face{font-family:Plex;src:url('${new URL('fonts/arabic-400.ttf',location.href).href}')}*{box-sizing:border-box}body{margin:0;background:#edf0e7;font-family:Plex,Tahoma,sans-serif;color:#173f36}.tools{position:sticky;top:0;padding:14px;background:white;display:flex;gap:16px;align-items:center;z-index:2;font-size:12px}button{background:#173f36;color:white;border:0;border-radius:7px;padding:10px 18px;font:inherit;cursor:pointer}.sheet,.cover{width:210mm;margin:15px auto;background:white;page-break-after:always}.sheet img{width:100%;height:auto;display:block}.cover{min-height:297mm;padding:26mm 20mm}.cover h1{font-size:40px;font-weight:400}.cover p{font-size:17px}.cover .eyebrow{font-size:12px;color:#8aa46b}.cover ol{padding-right:20px;font-size:15px;line-height:2}.cover small{display:block;color:#889576;font-size:11px}.cover footer{margin-top:40px;font-size:11px;color:#91a080}.sheet:last-child{page-break-after:auto}@media(max-width:820px){.sheet,.cover{width:100%;min-height:auto}.cover{padding:25px}.tools{font-size:10px}}@media print{body{background:white}.tools{display:none}.sheet,.cover{margin:0;width:210mm;break-inside:avoid}.sheet img{width:210mm;max-height:297mm;object-fit:contain}.cover{height:auto;min-height:297mm;break-inside:auto}.cover li{break-inside:avoid}.sheet,.cover{page-break-after:always}.sheet:last-child{page-break-after:auto}}@page{size:A4;margin:0}</style></head><body><div class="tools"><button id="doPrint" disabled>جارٍ تجهيز الصفحات…</button><span>اختر A4 للطباعة، أو احفظ نسخة PDF من نافذة الطباعة.</span></div>${header}${images}</body></html>`);win.document.close();
 const identity=window.NafsPrintBrand?.ready(win.document)||Promise.reject(Error('print-identity')),imgs=[...win.document.images];Promise.all([identity,...imgs.map(im=>im.decode())]).then(async()=>{if(win.closed)return;await win.document.fonts.ready;const b=win.document.getElementById('doPrint');b.disabled=false;b.textContent='طباعة / حفظ PDF';b.onclick=()=>win.print();win.focus();}).catch(()=>{if(!win.closed)win.document.getElementById('doPrint').textContent='تعذّر تحميل صفحة. أعد المحاولة أو نزّل PDF.';});
}

function closeNav(){const toolsNav=$('#nav .teacher-nav');if(toolsNav)toolsNav.open=false;document.body.classList.remove('nav-open');$('#menuBtn').setAttribute('aria-expanded','false');}
$('#nav').onclick=e=>{const a=e.target.closest('[data-view]');if(a&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&(!('button' in e)||e.button===0)){e.preventDefault();go(a.dataset.view);}};
$('.skip')?.addEventListener('click',e=>{e.preventDefault();window.nafsUI.focus($('#main'));window.nafsUI.scrollIntoView($('#main'),{block:'start',behavior:'instant'});});
$('#heroPlan').onclick=()=>go('plans');$('#openPrintBtn').onclick=()=>go('print');
$('#menuBtn').onclick=()=>{const open=document.body.classList.toggle('nav-open');$('#menuBtn').setAttribute('aria-expanded',String(open));};$('#navShade').onclick=closeNav;
$('#search').oninput=e=>{filters.q=e.target.value;page=1;render();};
for(const name of ['grade','subject','week'])$('#'+name).onchange=e=>{filters[name]=e.target.value;if(filters.grade==='g3'&&filters.subject==='science')filters.subject='all';page=1;render();};
$('#resetFilters').onclick=resetFilters;
$('#typeTabs').onclick=e=>{const b=e.target.closest('[data-type]');if(b){filters.type=b.dataset.type;page=1;render();}};
$('#pagination').onclick=e=>{const b=e.target.closest('[data-page]');if(b&&!b.disabled){page=Number(b.dataset.page);render();window.nafsUI.scrollIntoView($('#filters'),{block:'start'});}};
$('#contentArea').addEventListener('click',e=>{
 const week=e.target.closest('[data-show-week]');if(week){if(window.nafsActivities){window.nafsActivities.setWeek(week.dataset.showWeek);return;}filters.week=week.dataset.showWeek;filters.q='';filters.type='all';go('library');window.nafsUI.scrollIntoView($('#filters'));return;}
 const files=e.target.closest('[data-library-week]');if(files){const path=window.nafsLearning?.context();filters={q:'',grade:path?.grade||'all',subject:path?.subject||'all',week:files.dataset.libraryWeek,type:'all'};go('library');return;}
 const open=e.target.closest('[data-open-id]');if(open){openResource(open.dataset.openId);return;}
 const b=e.target.closest('[data-action]');if(!b)return;
 if(b.dataset.action==='browse'){filters={q:'',grade:'all',subject:'all',week:'all',type:'all'};return go('library');}if(b.dataset.action==='reset')return resetFilters();
 const id=b.closest('[data-id]')?.dataset.id;if(!id)return;
 if(b.dataset.action==='solve'){window.startNafsResource?.(id);return;}
 if(b.dataset.action==='open')return openResource(id);
 if(b.dataset.action==='favorite'){const on=toggleSaved('favorites',id);toast(on?'أضيف المورد إلى المفضلة':'أزيل المورد من المفضلة');render();}
 if(b.dataset.action==='done'){const on=toggleSaved('done',id);toast(on?'تم تسجيل إنجاز المورد':'تم إلغاء علامة الإنجاز');render();}
 if(b.dataset.action==='queue'){const on=toggleSaved('queue',id);toast(on?'أضيف المورد إلى حقيبة الطباعة':'أزيل المورد من حقيبة الطباعة');render();}
 if(b.dataset.action==='move-up'||b.dataset.action==='move-down'){const i=saved.queue.indexOf(id),j=i+(b.dataset.action==='move-up'?-1:1);if(j>=0&&j<saved.queue.length){[saved.queue[i],saved.queue[j]]=[saved.queue[j],saved.queue[i]];persist();renderQueue();}}
});
$('#plansView').oninput=e=>{const path=activePlanPath();if(path&&e.target.dataset.note){const plan=saved.pathPlans[path]??=copyPathPlan();plan.notes[e.target.dataset.note]=e.target.value;persist();}};
$('#plansView').onchange=e=>{
 if(e.target.id==='planGrade'||e.target.id==='planSubject'){
  const grade=$('#planGrade').value;let subject=$('#planSubject').value;if(grade==='g3'&&subject==='science')subject='math';
  window.nafsLearning?.setSelection(grade,subject);renderPlans();$('#'+e.target.id)?.focus();return;
 }
 const path=activePlanPath();if(path&&e.target.dataset.completeWeek){const plan=saved.pathPlans[path]??=copyPathPlan(),week=Number(e.target.dataset.completeWeek);plan.weeks=e.target.checked?[...new Set([...plan.weeks,week])]:plan.weeks.filter(w=>w!==week);persist();const row=e.target.closest('.plan-row');row.classList.toggle('done',e.target.checked);$('.week-number',row).textContent=e.target.checked?'✓':ar(week);$('.plan-summary').innerHTML=ar(currentPathPlan().weeks.length)+' <small>/ ١٠</small>';toast(e.target.checked?'تم تسجيل اكتمال الأسبوع لهذا المسار':'تم إلغاء اكتمال الأسبوع');}
};
$('#plansView').addEventListener('click',e=>{if(e.target.closest('[data-plan-improvement]'))window.nafsImprovement?.open();});
function closeDialog(dialog){dialog.close();if(dialog.id==='resourceDialog'&&location.hash.startsWith('#resource/'))navigateRoute('#library',{replace:true});}
$$('.close-dialog').forEach(b=>b.onclick=()=>closeDialog(b.closest('dialog')));
$$('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeDialog(d);}}));
$('#resourceDialog').addEventListener('cancel',e=>{e.preventDefault();closeDialog($('#resourceDialog'));});
$('#prevPage').onclick=()=>{if(pageIndex>0){pageIndex--;showPage();}};$('#nextPage').onclick=()=>{if(pageIndex<currentPages.length-1){pageIndex++;showPage();}};
function togglePageZoom(){const zoomed=$('#pageImage').classList.toggle('zoom'),button=$('#zoomPage');if(button){button.setAttribute('aria-pressed',String(zoomed));button.textContent=zoomed?'تصغير الصفحة':'تكبير الصفحة';}}
$('#pageImage').onclick=togglePageZoom;$('#zoomPage')?.addEventListener('click',togglePageZoom);$('#pageImage').onerror=()=>{$('#pageImage').hidden=true;$('#imageError').hidden=false;};
$('#answerResource').onclick=()=>openResource(currentResource.id,!answerMode);
$('#queueResource').onclick=()=>{const id=currentResource.id;if(!saved.queue.includes(id)){saved.queue.push(id);persist();render();toast('أضيف المورد إلى حقيبة الطباعة');}updateDialogQueue();};
$('#downloadResource').onclick=()=>withBusy($('#downloadResource'),()=>downloadPdf([currentResource],(answerMode?'مفتاح-الإجابة-':'')+currentResource.title,answerMode));
$('#printResource').onclick=()=>printRows([currentResource],false,answerMode);
$('#settingsBtn').onclick=()=>{closeNav();schoolFormBaseline={school:saved.school,teacher:saved.teacher};$('#schoolName').value=saved.school;$('#teacherName').value=saved.teacher;$('#settingsDialog').showModal();};
$('#importStateButton')?.addEventListener('click',()=>$('#importState').click());
let settingsSaving=false;
$('#settingsForm').onsubmit=async e=>{
 e.preventDefault();if(settingsSaving)return;settingsSaving=true;
 const button=$('#settingsForm button[type="submit"]'),fields=[$('#schoolName'),$('#teacherName')],label=button.textContent;
 button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='جارٍ الحفظ…';fields.forEach(field=>{field.disabled=true;});
 try{
  for(const [key,id]of [['school','schoolName'],['teacher','teacherName']]){const value=$('#'+id).value.trim();if(!schoolFormBaseline||value!==schoolFormBaseline[key])saved[key]=value;}
  if(!await persist())return;
  schoolFormBaseline=null;$('#settingsDialog').close();toast('تم حفظ بيانات المدرسة');
 }finally{settingsSaving=false;button.disabled=false;button.removeAttribute('aria-busy');button.textContent=label;fields.forEach(field=>{field.disabled=false;});}
};
$('#exportState').onclick=async()=>{await window.whenNafsSchoolSaved();downloadBlob(new Blob([JSON.stringify(saved,null,2)],{type:'application/json'}),'متابعة-نافس.json');$('#backupStatus').textContent='نسخة المتابعة جاهزة للتنزيل.';};
$('#importState').onchange=async e=>{const file=e.target.files[0];if(!file||e.target.disabled)return;e.target.disabled=true;try{if(file.size>1024*1024)throw Error();const obj=JSON.parse(await file.text());if(obj.version!==1)throw Error();const validIds=new Set(resources.map(r=>r.id));for(const key of ['favorites','queue','done'])if(!Array.isArray(obj[key])||obj[key].some(id=>typeof id!=='string'||!validIds.has(id)))throw Error();if(!Array.isArray(obj.weeks)||obj.weeks.some(w=>!Number.isInteger(w)||w<1||w>10))throw Error();const clean=blankState();for(const key of ['favorites','queue','done','weeks'])clean[key]=[...new Set(obj[key])];for(let i=1;i<=10;i++)if(typeof obj.notes?.[i]==='string')clean.notes[i]=obj.notes[i].slice(0,2000);for(const path of planPaths)if(obj.pathPlans?.[path])clean.pathPlans[path]=copyPathPlan(obj.pathPlans[path]);clean.school=String(obj.school||'').slice(0,100);clean.teacher=String(obj.teacher||'').slice(0,100);saved=clean;if(!await persist({replace:true})){$('#backupStatus').textContent='فُتحت النسخة، لكن تعذّر حفظها على الجهاز. احتفظ بالملف وأعد المحاولة.';render();return;}render();$('#backupStatus').textContent='تمت استعادة النسخة الاحتياطية واستبدال المتابعة الحالية.';}catch{$('#backupStatus').textContent='تعذّر الاستيراد. اختر نسخة متابعة صحيحة صُدّرت من موقع نافس.';}finally{e.target.value='';e.target.disabled=false;}};
window.addEventListener('popstate',onRouteHistory);
window.addEventListener('hashchange',onRouteHistory);
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeNav();if(e.key==='/'&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)&&!$$('dialog[open]').length){e.preventDefault();if(view!=='library'&&view!=='tests'&&view!=='favorites')go('library');$('#search').focus();}});
async function init(){try{
 data=await readAsset('content.json?v=12','json');resources=data.resources.map(r=>({...r,normalized:normalize([r.title,r.description,grades[r.grade],subjects[r.subject],r.searchText].join(' '))}));
 const ids=new Set(resources.map(r=>r.id));for(const key of ['favorites','queue','done'])saved[key]=Array.isArray(saved[key])?[...new Set(saved[key].filter(id=>ids.has(id)))]:[];saved.weeks=Array.isArray(saved.weeks)?[...new Set(saved.weeks.filter(w=>Number.isInteger(w)&&w>=1&&w<=10))]:[];if(!saved.notes||typeof saved.notes!=='object')saved.notes={};
 for(let w=1;w<=10;w++)$('#week').insertAdjacentHTML('beforeend',`<option value="${w}">الأسبوع ${ar(w)}</option>`);
 $('#loadState').hidden=true;$('#contentArea').hidden=false;$('#resourceTotal').textContent=ar(resources.filter(r=>r.id!=='form-reference').length);view=routeView();render();if(!storageAvailable)toast('الحفظ المحلي غير متاح. يمكنك تصدير متابعتك من الإعدادات.');
 }catch(e){console.error('NAFS content load failed',e);$('#loadState').innerHTML='تعذّر تحميل المحتوى. تحقق من اتصالك ثم <button class="button light" id="retryLoad">أعد المحاولة</button>';$('#retryLoad').onclick=()=>location.reload();}}
init();
