/* Upgrade Nafes · teacher workspace enhancement, integrated with the current source.
 * No authentication, API, scoring or permissions are changed by this module.
 * All original controls are moved, never cloned; their IDs and handlers survive.
 */
(() => {
 'use strict';
 if (window.NafsTeacherUX) return;
 const root=document.querySelector('#workspace');
 if (!root) return;
 const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
 const visible=e=>!!e&&e.getClientRects().length>0;
 const arabic=n=>Number(n).toLocaleString('ar-SA');
 const icons={
  home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
  test:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v4H9zM8 12h8M8 16h5"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  chart:'<path d="M4 3v17h17M8 16v-5M13 16V7M18 16v-8"/>',
  spark:'<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z"/>',
  group:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M17 6a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 5"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4m0 3h.01"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  print:'<path d="M7 8V3h10v5M7 17H3V9h18v8h-4M7 14h10v7H7zM17 11h.01"/>',
  copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V3H3v13h5"/>',
  share:'<circle cx="18" cy="4" r="3"/><circle cx="5" cy="12" r="3"/><circle cx="18" cy="20" r="3"/><path d="m8 10 7-4m-7 8 7 4"/>',
  refresh:'<path d="M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 13-3l2 3M4 16l2 3a8 8 0 0 0 13-3"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4m-4 5v2"/>',
  exit:'<path d="M10 4H4v16h6m4-12 4 4-4 4m-5-4h12"/>',
  more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  back:'<path d="m13 5 7 7-7 7M4 12h16"/>',
  next:'<path d="m11 5-7 7 7 7M4 12h16"/>',
  folder:'<path d="M3 7V4h6l3 3h9v13H3Z"/>',
  book:'<path d="M12 5v16m0-16C8 2 4 3 2 4v15c4-1 7-1 10 2 3-3 6-3 10-2V4c-2-1-6-2-10 1Z"/>'
 };
 const icon=(el,name)=>{if(!el||!icons[name]||el.dataset.nuIcon===name)return;el.dataset.nuIcon=name;el.classList.add('nu-icon-action');el.style.setProperty('--nu-icon',`url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>')}")`);};
 const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
 function announce(text){const el=$('#message');if(el)el.textContent=text;}
 let header=null,menuToggle=null,backdrop=null,scheduled=false,observer=null;
 let drawerOpen=false,oldOverflow='';
 const backgroundInert=new Map();
 const localObservers=new Map();
 function observeLocal(element,callback){
  if(!element||localObservers.has(element))return;
  const watcher=new MutationObserver(callback);watcher.observe(element,{childList:true});localObservers.set(element,watcher);
 }
 function releaseDetachedObservers(){for(const [element,watcher]of localObservers)if(!element.isConnected){watcher.disconnect();localObservers.delete(element);}}
 function drawer(open){
  if(!header)return;const changed=drawerOpen!==!!open;drawerOpen=!!open;header.inert=matchMedia('(max-width:1080px)').matches&&!drawerOpen;header.classList.toggle('nu-open',drawerOpen);menuToggle?.setAttribute('aria-expanded',String(drawerOpen));if(backdrop)backdrop.hidden=!drawerOpen;
  if(drawerOpen&&changed){oldOverflow=document.body.style.overflow;document.body.style.overflow='hidden';header.setAttribute('role','dialog');header.setAttribute('aria-modal','true');header.setAttribute('aria-label','التنقل في مساحة المعلم');for(const el of [root,$('#nu-workbar'),$('.page-footer')].filter(Boolean)){backgroundInert.set(el,el.inert);el.inert=true;}const close=$('#nu-close-navigation');close?.focus({preventScroll:true});}
  else if(!drawerOpen&&changed){document.body.style.overflow=oldOverflow;for(const[el,inert]of backgroundInert)el.inert=inert;backgroundInert.clear();header.removeAttribute('role');header.removeAttribute('aria-modal');header.removeAttribute('aria-label');}
 }
 function shell(){
  const unifiedHeader=$('.nafs-shell-header');
  if(unifiedHeader){
   header=null;
   if(!$('#nu-workbar')){
    const bar=node('div','nu-workbar nu-workbar-inline');bar.id='nu-workbar';
    const place=node('div','nu-location');place.append(node('span','nu-location-label','مساحة المعلم'),node('strong','nu-location-title','الاختبارات والمتابعة'));
    const hint=node('span','nu-workbar-note','إعداد • مشاركة • متابعة');bar.append(place,hint);
    root.before(bar);
   }
   const nav=$('.nafs-shell-nav',unifiedHeader);
   if(nav){
    $$('a[href]',nav).forEach(a=>{
     const target=new URL(a.href,location.href),samePath=target.pathname.replace(/\.html$/,'')===location.pathname.replace(/\.html$/,'');
     const here=samePath&&(target.hash===location.hash||(!target.hash&&(!location.hash||location.hash==='#')));
     if(here)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
    });
   }
   return;
  }
  header=$('header.top');if(!header)return;header.inert=matchMedia('(max-width:1080px)').matches&&!drawerOpen;
  if(!$('#nu-workbar')){
   const bar=node('div','nu-workbar');bar.id='nu-workbar';
   menuToggle=node('button','nu-menu-toggle','القائمة');menuToggle.id='nu-menu-toggle';menuToggle.type='button';menuToggle.setAttribute('aria-controls','nu-teacher-navigation');menuToggle.setAttribute('aria-expanded','false');icon(menuToggle,'menu');menuToggle.onclick=()=>drawer(!drawerOpen);
   const place=node('div','nu-location');place.append(node('span','nu-location-label','مساحة المعلم'),node('strong','nu-location-title','الاختبارات والمتابعة'));
   const hint=node('span','nu-workbar-note','إعداد • مشاركة • متابعة');bar.append(menuToggle,place,hint);header.after(bar);
   header.id='nu-teacher-navigation';const close=node('button','nu-close-navigation','إغلاق القائمة');close.id='nu-close-navigation';close.type='button';close.onclick=()=>{drawer(false);menuToggle.focus();};header.prepend(close);
   backdrop=node('button','nu-backdrop');backdrop.id='nu-backdrop';backdrop.type='button';backdrop.hidden=true;backdrop.setAttribute('aria-label','إغلاق قائمة التنقل');backdrop.onclick=()=>{drawer(false);menuToggle.focus();};header.after(backdrop);
   header.addEventListener('click',ev=>{if(ev.target.closest('a')&&drawerOpen)drawer(false);});
   document.addEventListener('keydown',ev=>{
    if(!drawerOpen)return;if(ev.key==='Escape'){ev.preventDefault();drawer(false);menuToggle.focus();}
    if(ev.key==='Tab'){const focusable=$$('a[href],button:not([disabled])',header).filter(visible),first=focusable[0],last=focusable.at(-1);if(ev.shiftKey&&document.activeElement===first){ev.preventDefault();last?.focus();}else if(!ev.shiftKey&&document.activeElement===last){ev.preventDefault();first?.focus();}}
   });
   matchMedia('(min-width: 1081px)').addEventListener('change',ev=>{if(ev.matches&&drawerOpen)drawer(false);if(header)header.inert=!ev.matches&&!drawerOpen;});
  }
  const brand=$('.brand',header);if(brand&&!brand.dataset.nuBrand){
   brand.dataset.nuBrand='1';
   const logo=document.createElement('img');
   logo.className='nu-brand-logo';
   logo.src='/brand/nafs-light.svg';
   logo.alt='';
   logo.width=38;logo.height=40;
   logo.setAttribute('aria-hidden','true');
   brand.prepend(logo);
  }
  const nav=$('nav',header);if(nav){
   $$('a',nav).forEach(a=>{const text=a.textContent.trim();icon(a,/مدرسة|الأسرة/.test(text)?'group':/بطاقة|خطة|تقارير|التقارير/.test(text)?'chart':/دليل|مساعدة/.test(text)?'help':/تعلّم|بنك/.test(text)?'book':/اقتراحات/.test(text)?'spark':/الإدارة|تفعيل/.test(text)?'lock':'home');const target=new URL(a.href,location.href),samePath=target.pathname.replace(/\.html$/,'')===location.pathname.replace(/\.html$/,'');const here=samePath&&target.hash===location.hash;if(here)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
   icon($('#logout'),'exit');
  }
 }
 const CARD_PRIORITY_KEY='nafes-school-card-priority';
 const plainYear=new Intl.NumberFormat('ar-SA',{useGrouping:false,maximumFractionDigits:0});
 let currentTeacherId=null,meResolved=false,pendingPriorityApply=false;
 async function ensureTeacherIdentity(){
  if(meResolved)return currentTeacherId;
  meResolved=true;
  try{
   const res=await fetch('/api/classroom/me',{credentials:'same-origin',cache:'no-store'});
   if(res.ok){
    const data=await res.json();
    currentTeacherId=data?.teacher?.id||null;
   }
  }catch{}
  return currentTeacherId;
 }
 function readCardPriority(){
  for(const store of [()=>window.sessionStorage,()=>window.localStorage]){
   try{
    const s=store();
    const raw=s?.getItem(CARD_PRIORITY_KEY);
    if(!raw)continue;
    const parsed=JSON.parse(raw);
    if(!parsed||typeof parsed!=='object'||!parsed.skill)continue;
    if(parsed.savedAt&&Date.now()-Number(parsed.savedAt)>86400000){s.removeItem(CARD_PRIORITY_KEY);continue;}
    if(currentTeacherId){
     if(parsed.teacherId&&parsed.teacherId!==currentTeacherId)continue;
     if(!parsed.teacherId){
      parsed.teacherId=currentTeacherId;
      try{s.setItem(CARD_PRIORITY_KEY,JSON.stringify(parsed));}catch{}
     }
    }else if(parsed.teacherId){
     continue;
    }
    return parsed;
   }catch{}
  }
  return null;
 }
 function clearCardPriority(){
  for(const store of [()=>window.sessionStorage,()=>window.localStorage]){
   try{store()?.removeItem(CARD_PRIORITY_KEY);}catch{}
  }
  pendingPriorityApply=false;
  $('#nu-card-priority-banner')?.remove();
 }
 function applyCardPriorityToForm(priority){
  const form=$('#create',root);
  if(!form){
   pendingPriorityApply=true;
   if(location.hash==='#new')window.dispatchEvent(new HashChangeEvent('hashchange'));
   else location.hash='#new';
   return;
  }
  pendingPriorityApply=false;
  const stepZero=$('[data-nu-step="0"]',form);
  if(stepZero)stepZero.click();
  const gradeSelect=$('#grade',form),subjectSelect=$('#subject',form);
  if(gradeSelect&&priority.grade&&gradeSelect.value!==priority.grade){
   gradeSelect.value=priority.grade;
   gradeSelect.dispatchEvent(new Event('change',{bubbles:true}));
  }
  if(subjectSelect&&priority.subject&&subjectSelect.value!==priority.subject){
   subjectSelect.value=priority.subject;
   subjectSelect.dispatchEvent(new Event('change',{bubbles:true}));
  }
  const titleInput=$('[name="title"]',form),groupInput=$('[name="className"]',form);
  if(titleInput&&!titleInput.value.trim())titleInput.value='متابعة أولوية بطاقة نافس · '+priority.skill;
  if(groupInput&&!groupInput.value.trim()&&priority.school)groupInput.value=priority.school;
  for(const input of [titleInput,groupInput])input?.dispatchEvent(new Event('input',{bubbles:true}));
  const manual=$('.nu-manual-bank',form);
  if(manual)manual.open=true;
  const searchInput=$('#questionSearch',form);
  if(searchInput&&!searchInput.value.trim()){
   searchInput.value=priority.skill;
   searchInput.dispatchEvent(new Event('input',{bubbles:true}));
  }
  const matchQuestion=()=>{
   const choices=$$('#catalog [name="question"]',form);
   if(!choices.length)return 0;
   const norm=s=>String(s||'').replace(/[\u064b-\u065f\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').trim();
   const target=norm(priority.skill);
   let matched=0;
   for(const box of choices){
    const labelText=norm(box.closest('label')?.textContent||'');
    if(target&&labelText.includes(target)&&matched<8){
     if(!box.checked){box.checked=true;box.dispatchEvent(new Event('change',{bubbles:true}));}
     matched++;
    }
   }
   return matched;
  };
  const count=matchQuestion();
  if(!count){
   for(const delay of [180,450,950])setTimeout(()=>{
    if(!form.isConnected||$$('#catalog [name="question"]:checked',form).length)return;
    const later=matchQuestion();
    if(later)announce('حُدّدت '+arabic(later)+' أسئلة مرتبطة بمهارة «'+priority.skill+'» من أولوية بطاقة نافس.');
   },delay);
  }
  manual?.scrollIntoView?.({block:'nearest',behavior:'smooth'});
  announce(count?'طُبّقت أولوية بطاقة نافس وحُدّدت '+arabic(count)+' أسئلة لمهارة «'+priority.skill+'».':'طُبّق الصف والمادة وعنوان التكليف لأولوية «'+priority.skill+'». اختر الأسئلة المناسبة من البنك.');
 }
 function cardPriorityBanner(){
  if(!meResolved){void ensureTeacherIdentity().then(()=>schedule());return;}
  const priority=readCardPriority();
  const existing=$('#nu-card-priority-banner',root);
  if(!priority){existing?.remove();return;}
  if(pendingPriorityApply&&$('#create',root)){applyCardPriorityToForm(priority);}
  if(existing&&existing.dataset.skill===priority.skill)return;
  existing?.remove();
  const grades={g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'};
  const subjects={math:'الرياضيات',reading:'القراءة',science:'العلوم'};
  const banner=node('section','panel nu-card-priority-banner');
  banner.id='nu-card-priority-banner';
  banner.dataset.skill=priority.skill;
  banner.setAttribute('aria-label','أولوية واردة من تحليل بطاقة نافس');
  const kicker=node('span','eyebrow','أولوية واردة من تحليل بطاقة نافس · مؤشر مدرسي مجمّع');
  const title=node('h2','','متابعة مهارة: '+priority.skill);
  const formattedYear=priority.year?plainYear.format(Number(priority.year)||0):'';
  const meta=[priority.school,grades[priority.grade]||priority.grade,subjects[priority.subject]||priority.subject,priority.percent!==undefined&&priority.percent!==''?'النسبة المنشورة: '+priority.percent+'٪':'',formattedYear?'سنة البطاقة: '+formattedYear:'',priority.reference].filter(Boolean).join(' · ');
  const desc=node('p','muted',meta||'استخدم هذه الأولوية لإعداد تكليف تشخيصي أو علاجي لطلابك دون خلط مؤشر البطاقة بدرجات الأفراد.');
  const actions=node('div','actions');
  const applyBtn=node('button','primary','تطبيق الأولوية على التكليف');
  applyBtn.type='button';applyBtn.id='nu-apply-card-priority';icon(applyBtn,'spark');
  applyBtn.onclick=()=>applyCardPriorityToForm(priority);
  const dismissBtn=node('button','','إخفاء الإشعار');
  dismissBtn.type='button';dismissBtn.id='nu-dismiss-card-priority';
  dismissBtn.onclick=clearCardPriority;
  actions.append(applyBtn,dismissBtn);
  banner.append(kicker,title,desc,actions);
  root.prepend(banner);
 }
 function dashboard(){
  const heading=$('.dashboard-heading',root);if(!heading)return;
  const h=$('h1',heading);if(h)h.textContent='اختباراتك ونتائج طلابك';
  heading.classList.add('nu-dashboard-heading');
  $$('a[href="/create-test"]',heading).forEach(a=>icon(a,'plus'));icon($('[data-advanced-builder]',heading),'test');
  const operations=$('#openOperations');if(operations&&!operations.closest('.nu-more-tools')){
   const d=node('details','nu-more-tools');const s=node('summary','','أدوات إضافية');icon(s,'more');d.append(s);operations.before(d);d.append(operations);
  }
  const summary=$('.dashboard-summary',root);if(summary)summary.setAttribute('aria-label','ملخص الاختبارات والمشاركات');
  const cards=$$('.assignment-card',root);
  cards.forEach(card=>{card.setAttribute('aria-label',$('h3',card)?.textContent||'اختبار');icon($('a.button.primary',card),'chart');icon($('[data-copy-assignment]',card),'copy');icon($('[data-share-assignment]',card),'share');});
  $$('.empty a[href="#new"]',root).forEach(a=>a.setAttribute('href','/create-test'));
 }
 function newWizard(){
  const form=$('#create');if(!form||form.dataset.nuWizard)return;
  const panels=$$(':scope > section.panel',form);if(panels.length!==3)return;
  const [setup,content,review]=panels;
  const contextGrid=$(':scope > .grid',setup),smart=$('#smartDraft',content),catalogue=$('#catalog',content);
  const fields=['title','className','dueAt'].map(name=>$('[name="'+name+'"]',setup));
  const labelsToMove=fields.map(field=>field?.closest('label'));
  const reviewHeading=$('h2',review),share=$('#createButton',form);
  if(!contextGrid||!smart||!catalogue||!reviewHeading||!share||labelsToMove.some(label=>!label))return;
  const [titleField,groupField,dueField]=fields;
  const sections=[setup,review];
  form.dataset.nuWizard='1';
  contextGrid.classList.add('nu-assignment-context');
  const assignmentDetails=node('div','grid nu-assignment-details');
  assignmentDetails.append(...labelsToMove);
  reviewHeading.after(assignmentDetails);
  const manual=node('details','nu-manual-bank');
  const manualSummary=node('summary','','اختيار يدوي من بنك الأسئلة والأنشطة');
  icon(manualSummary,'book');
  manual.append(manualSummary,catalogue);
  setup.append(smart,manual);
  content.remove();

  let step=0,invalidCycle=false,createRequested=false;
  const labels=['إعداد المحتوى','المراجعة وإنشاء الرابط'];
  const title=$('h1',root);if(title)title.textContent='جهّز تكليفك';
  const stepper=node('nav','nu-stepper');stepper.setAttribute('aria-label','مراحل إعداد التكليف');
  const list=node('ol');stepper.append(list);
  labels.forEach((label,i)=>{const li=node('li'),btn=node('button');btn.type='button';btn.dataset.nuStep=i;btn.append(node('span','nu-step-index',arabic(i+1)),node('span','nu-step-name',label));btn.onclick=()=>move(i);li.append(btn);list.append(li);});form.prepend(stepper);
  sections.forEach((s,i)=>{s.classList.add('nu-wizard-panel');s.dataset.nuPanel=i;const h=$('h2',s);if(h){h.textContent=labels[i];h.tabIndex=-1;}});
  const preview=node('section','nu-review');preview.setAttribute('aria-label','مراجعة التكليف قبل الإنشاء');assignmentDetails.after(preview);
  const footer=node('div','nu-wizard-footer'),status=node('p','nu-wizard-status');status.id='nu-wizard-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const previous=node('button','nu-previous','تعديل المحتوى');previous.type='button';icon(previous,'back');previous.onclick=()=>move(step-1);
  const next=node('button','primary nu-next','راجع التكليف');next.type='button';icon(next,'next');next.onclick=()=>move(step+1);footer.append(previous,status,next);form.append(footer);
  share.type='button';
  share.addEventListener('click',requestCreation);
  icon(share,'share');
  const selection=()=>({questions:$$('#catalog [name="question"]:checked',form).length,activities:$$('#catalog [name="activity"]:checked',form).length});
  function requestCreation(){
   if(step!==1||share.disabled||form.dataset.busy||!dataValid()||!contentValid())return;
   createRequested=true;
   try{
    form.requestSubmit();
    if(form.dataset.busy)share.disabled=true;
   }
   finally{createRequested=false;}
  }
  function dataValid(){
   if(!titleField.value.trim()){
    status.textContent='أدخل عنوان التكليف.';titleField.focus();return false;
   }
   if(!groupField.value.trim()){
    status.textContent='أدخل اسم المجموعة أو الشعبة.';groupField.focus();return false;
   }
   if(dueField.value&&new Date(dueField.value).getTime()<=Date.now()){
    status.textContent='اختر موعد تسليم لاحقًا، أو اترك الموعد دون تحديد.';dueField.focus();return false;
   }
   return true;
  }
  function contentValid(){
   const n=selection();
   if(!n.questions&&!n.activities){
    step=0;render();status.textContent='استخدم المساعد أو اختر سؤالًا أو نشاطًا من البنك.';
    const suggest=$('#smartSuggest',form);
    if(suggest&&!suggest.disabled&&visible(suggest))suggest.focus();
    else{manual.open=true;manualSummary.focus();}
    return false;
   }
   if(n.questions>60||n.activities>8){step=0;render();status.textContent='الحد الأقصى ٦٠ سؤالًا و٨ أنشطة.';return false;}
   return true;
  }
  function renderReview(){
   const n=selection();preview.replaceChildren();
   const dl=node('dl','nu-review-grid');
   const path=['#grade','#subject','[name="kind"]'].map(selector=>$(selector,form)?.selectedOptions?.[0]?.textContent).filter(Boolean).join(' · ');
   const values=[['المسار',path],['المحتوى',`${arabic(n.questions)} أسئلة · ${arabic(n.activities)} أنشطة`]];
   values.forEach(([k,v])=>{const row=node('div');row.append(node('dt','',k),node('dd','',v||'—'));dl.append(row);});preview.append(dl);
   const chosen=$$('#catalog [name="question"]:checked',form),byId=new Map(chosen.map(input=>[input.value,input]));
   const ordered=window.NafsSmart?.orderedQuestionIds?window.NafsSmart.orderedQuestionIds(form,[...byId.keys()]):[...byId.keys()];
   if(ordered.length){
    const review=node('details','nu-question-review');review.open=true;review.append(node('summary','',`مراجعة الأسئلة وترتيبها · ${arabic(ordered.length)}`));const list=node('ol','nu-question-order');review.append(list);
    ordered.forEach((id,index)=>{const input=byId.get(id);if(!input)return;const row=node('li');row.dataset.nuQuestion=id;
     const {question,skill}=catalogueQuestion(input);
     const text=node('p','nu-question-label',[question,skill?'المهارة: '+skill:''].filter(Boolean).join('\n'));
     row.append(text);
     appendCatalogueMaterial(row,text,input);
     const actions=node('div','nu-order-actions');
     for(const[direction,label]of[[-1,'تقديم السؤال'],[1,'تأخير السؤال']]){
      const button=node('button','nu-order-question',label);button.type='button';button.disabled=index+direction<0||index+direction>=ordered.length;button.setAttribute('aria-label',label+' '+arabic(index+1));button.dataset.nuMove=String(direction);icon(button,direction<0?'back':'next');
      button.onclick=()=>{const nextIndex=index+direction;if(form.dataset.busy||button.disabled||nextIndex<0||nextIndex>=ordered.length)return;const updated=[...ordered];[updated[index],updated[nextIndex]]=[updated[nextIndex],updated[index]];form.dataset.smartQuestionOrder=JSON.stringify(updated);form.dispatchEvent(new Event('input',{bubbles:true}));renderReview();status.textContent='حُدّث ترتيب الأسئلة. راجع حالة حفظ المسودة.';const moved=$$('.nu-question-order [data-nu-question]',preview).find(item=>item.dataset.nuQuestion===id);$('button:not([disabled])',moved||preview)?.focus({preventScroll:true});};actions.append(button);
     }
     row.append(actions);list.append(row);
    });preview.append(review);
   }
   const activities=$$('#catalog [name="activity"]:checked',form);
   if(activities.length){
    const activityReview=node('details','nu-activity-review');activityReview.open=true;
    const list=node('ul','nu-activity-list');
    for(const input of activities){
     const label=input.closest('label');
     const activityTitle=$('span',label)?.textContent?.trim()||label.textContent.trim();
     const mode=$('select[data-activity-mode]',label.parentElement)?.selectedOptions?.[0]?.textContent;
     list.append(node('li','',[activityTitle,mode].filter(Boolean).join(' · ')));
    }
    activityReview.append(node('summary','','مراجعة الأنشطة'),list);preview.append(activityReview);
   }
  }
  function contentStatus(){
   const n=selection(),name=titleField.value.trim();
   if(!n.questions&&!n.activities)return '';
   const counts=`${arabic(n.questions)} أسئلة و${arabic(n.activities)} أنشطة محددة.`;
   return name?`${name} · ${counts}`:counts;
  }
  function render(focus=false){
   titleField.required=step===1;
   groupField.required=step===1;
   sections.forEach((s,i)=>{s.hidden=i!==step;});
   $$('[data-nu-step]',stepper).forEach((b,i)=>{b.setAttribute('aria-current',i===step?'step':'false');b.classList.toggle('nu-complete',i<step);});
   previous.hidden=step===0;next.hidden=step===1;
   status.textContent=step===0?contentStatus():'';
   if(step===1)renderReview();
   if(focus){$('h2',sections[step])?.focus({preventScroll:true});sections[step].scrollIntoView({block:'start',behavior:'auto'});}
  }
  function move(to){
   if(to<0||to>1||to===step)return;
   if(to===1&&!contentValid())return;
   step=to;render(true);
  }
  function guardCreation(ev){
   if(step===1&&createRequested)return;
   ev.preventDefault();ev.stopImmediatePropagation();
  }
  // Enter on a form input can activate the submit button implicitly.
  function blockImplicitSubmit(ev){
   if(ev.key==='Enter'&&!ev.isComposing&&ev.target.matches('input'))ev.preventDefault();
  }
  form.addEventListener('submit',guardCreation,true);
  form.addEventListener('keydown',blockImplicitSubmit);
  form.addEventListener('invalid',ev=>{
   // One native validation pass can report several hidden invalid fields.
   // Keep the first field visible so later events cannot hide its stage again.
   if(invalidCycle)return;
   invalidCycle=true;setTimeout(()=>{invalidCycle=false;},0);
   const s=ev.target.closest('[data-nu-panel]');if(s){step=Number(s.dataset.nuPanel);render();}
   status.textContent='راجع الحقل المحدد ثم حاول مجددًا.';
   // Native validation may target a field inside the inactive catalog tab or
   // a collapsed AI section. Reveal that field before the browser focuses it.
   const pane=ev.target.closest('.nu-catalog-pane');
   if(pane){const tab=document.getElementById(pane.getAttribute('aria-labelledby'));tab?.click();}
   for(let details=ev.target.closest('details');details;details=details.parentElement?.closest('details'))details.open=true;
  },true);
  function updateStatus(){if(step===0)status.textContent=contentStatus();}
  form.addEventListener('input',updateStatus);
  form.addEventListener('change',updateStatus);
  form.addEventListener('click',ev=>{if(ev.target.closest('#selectQuestions,#clearQuestions'))updateStatus();});
  observeLocal(catalogue,()=>{catalogueTabs(catalogue);updateStatus();});catalogueTabs(catalogue);
  observeLocal(smart,()=>smartUI(smart));smartUI(smart);
  render();
 }
 function catalogueQuestion(input){
  const label=input.closest('label'),content=label?.querySelector?.(':scope > span');
  const skillNode=content?.querySelector(':scope > small');
  const question=content?[...content.childNodes].filter(child=>child!==skillNode).map(child=>child.textContent).join('').trim():(label?.textContent||input.value).trim();
  return {question,skill:skillNode?.textContent?.trim()||''};
 }
 function appendCatalogueMaterial(container,text,input){
  if(!input.dataset?.bankMaterial)return;
  if(window.NafsText)text.innerHTML=window.NafsText.format(text.textContent);
  const {stimulus}=JSON.parse(input.dataset.bankMaterial);
  if(stimulus&&window.NafsQuestionVisuals){
   const visual=node('div','nu-review-material');
   visual.innerHTML=window.NafsQuestionVisuals.render({stimulus});container.append(visual);
  }
 }
 function balancedBankQuestions(candidates,limit){
  const groups=new Map(),proposed=[];
  for(const item of candidates){
   if(!groups.has(item.skill))groups.set(item.skill,[]);
   groups.get(item.skill).push(item);
  }
  const queues=[...groups.values()];
  // Offer one question per skill before taking a second from any skill.
  for(let round=0;proposed.length<limit&&queues.some(group=>round<group.length);round++){
   for(const group of queues){if(group[round])proposed.push(group[round]);if(proposed.length===limit)break;}
  }
  return proposed;
 }
 function installBankSuggestion(catalogue,questionPane){
  const form=catalogue.closest('form'),count=$('#questionCount',questionPane),add=$('#selectQuestions',questionPane);
  if(!form||!count||!add)return;
  const suggest=node('button','','اقتراح من بنك نافس');
  suggest.type='button';suggest.id='smartBankSuggest';
  const output=node('div','nu-bank-suggestion');output.id='smartBankResult';
  const message=node('p','report-note');message.setAttribute('role','status');
  const preview=node('div');output.append(preview,message);
  add.after(suggest);
  add.closest('.actions').after(output);
  function clear(){preview.replaceChildren();message.textContent='';}
  const currentSelection=()=>$$('input[name="question"]:checked',catalogue).map(input=>input.value);
  const available=()=>$$('[data-question-row]:not([hidden]) input[name="question"]',catalogue).filter(input=>!input.checked&&!input.disabled);
  // Each catalog refresh replaces the question pane and its filter inputs.
  $('#questionSearch',catalogue)?.addEventListener('input',clear);
  $('#skillFilter',catalogue)?.addEventListener('change',clear);
  count.addEventListener('input',clear);
  questionPane.addEventListener('change',event=>{if(event.target.matches('[name="question"]'))clear();});
  questionPane.addEventListener('click',event=>{if(event.target.closest('#selectQuestions,#clearQuestions'))clear();});
  suggest.onclick=()=>{
   clear();
   const requested=Number(count.value),room=60-currentSelection().length;
   if(!Number.isInteger(requested)||requested<1||requested>60){message.textContent='أدخل عددًا من ١ إلى ٦٠ سؤالًا.';count.focus();return;}
   const candidates=available().map(input=>({input,...catalogueQuestion(input)}));
   const proposed=balancedBankQuestions(candidates,Math.min(requested,room));
   if(!proposed.length){message.textContent=room<=0?'اكتمل حد التكليف البالغ ٦٠ سؤالًا.':'لا توجد أسئلة إضافية في نتائج التصفية.';return;}
   const choices=node('fieldset','smart-draft');
   choices.append(node('legend','','الأسئلة المقترحة · '+arabic(proposed.length)));
   for(const {input,question,skill} of proposed){
    const label=node('label','choice'),checkbox=node('input'),text=node('span','',question);
    checkbox.type='checkbox';checkbox.checked=true;checkbox.value=input.value;checkbox.dataset.bankQuestion='';
    label.append(checkbox,text);choices.append(label);
    appendCatalogueMaterial(choices,text,input);
    if(skill)text.append(node('small','',skill));
   }
   const apply=node('button','primary','إضافة المحدد إلى التكليف');apply.type='button';apply.id='applyBankQuestions';
   const marked=()=>$$('[data-bank-question]:checked',choices).map(input=>input.value);
   choices.addEventListener('change',()=>{apply.disabled=marked().length===0;});
   apply.onclick=()=>{
    const ids=marked(),eligible=new Map(available().map(input=>[input.value,input])),existing=currentSelection();
    if(!ids.length||existing.length+ids.length>60||ids.some(id=>!eligible.has(id))){
     clear();message.textContent='تغيّرت اختيارات البنك. اطلب اقتراحًا جديدًا.';suggest.focus();return;
    }
    const order=window.NafsSmart?.orderedQuestionIds?.(form,existing)||existing;
    form.dataset.smartQuestionOrder=JSON.stringify([...order,...ids]);
    for(const id of ids)eligible.get(id).checked=true;
    catalogue.dispatchEvent(new Event('change',{bubbles:true}));
    form.dispatchEvent(new Event('input',{bubbles:true}));
    clear();message.textContent='أُضيف إلى التكليف '+arabic(ids.length)+' من الأسئلة المقترحة.';suggest.focus();
   };
   choices.append(apply);preview.append(choices);
   message.textContent=proposed.length<requested?'هذا عدد الأسئلة المتاحة ضمن التصفية والحد المتبقي للتكليف.':'راجع المقترحات وحدّد الأسئلة التي تريد إضافتها.';
  };
 }
 function catalogueTabs(catalogue){
  if($('.nu-content-tabs',catalogue))return;const grid=$(':scope > .grid',catalogue);if(!grid||grid.children.length!==2)return;
  const panes=[...grid.children];panes.forEach((p,i)=>{p.classList.add('nu-catalog-pane');p.id='nu-content-pane-'+i;});grid.classList.add('nu-catalog-grid');
  const tabs=node('div','nu-content-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','نوع المحتوى');
  ['أسئلة التكليف','الأنشطة · اختياري'].forEach((label,i)=>{const b=node('button','',label);b.type='button';b.id='nu-content-tab-'+i;b.setAttribute('role','tab');b.setAttribute('aria-controls',panes[i].id);icon(b,i?'group':'test');b.onclick=()=>select(i);b.onkeydown=ev=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(ev.key)){ev.preventDefault();const j=ev.key==='Home'?0:ev.key==='End'?1:1-i;select(j);tabs.children[j].focus();}};panes[i].setAttribute('role','tabpanel');panes[i].setAttribute('aria-labelledby',b.id);tabs.append(b);});
  grid.before(tabs);function select(i){panes.forEach((p,j)=>p.hidden=i!==j);[...tabs.children].forEach((b,j)=>{b.setAttribute('aria-selected',String(i===j));b.tabIndex=i===j?0:-1;});}select(0);
  icon($('#selectQuestions'),'plus');icon($('#clearQuestions'),'refresh');
  installBankSuggestion(catalogue,panes[0]);
 }
 function smartUI(panel){
  const details=$('details.smart-panel',panel);if(!details||details.dataset.nuSmart)return;details.dataset.nuSmart='1';
  icon($('summary',details),'spark');icon($('#smartSuggest',panel),'spark');
 }
 function reportTools(){
  const toolbar=$('.assignment-toolbar',root);if(!toolbar||toolbar.dataset.nuReport)return;toolbar.dataset.nuReport='1';
  const actions=$(':scope > .actions',toolbar);if(!actions)return;actions.classList.add('nu-report-primary');
  const d=node('details','nu-report-more'),s=node('summary','','المزيد من أدوات التقرير');icon(s,'more');d.append(s);const content=node('div','nu-report-menu');d.append(content);
  ['assignmentPaper','assignmentKey','printReport','shareReport','exportReport'].forEach(id=>{const button=$('#'+id);if(button)content.append(button);});
  const close=$('#closeAssignment');if(close){const divider=node('div','nu-danger-group');divider.append(close);content.append(divider);close.addEventListener('click',ev=>{const reopening=close.textContent.includes('إعادة فتح');const ok=confirm(reopening?'هل تريد إعادة فتح استقبال إجابات الطلاب؟':'إغلاق التسليم يمنع استقبال إجابات جديدة، وتبقى النتائج محفوظة. هل تريد المتابعة؟');if(!ok){ev.preventDefault();ev.stopImmediatePropagation();}},true);}
  actions.append(d);
  const names={refresh:'refresh',downloadReport:'download',printReport:'print',shareReport:'share',exportReport:'download',openRemediation:'spark',closeAssignment:'lock',assignmentQr:'share',copyLink:'copy'};
  Object.entries(names).forEach(([id,i])=>icon($('#'+id),i));
  const share=$('.report-sharing',root);if(share){const heading=$('h2',share);if(heading)heading.textContent='رابط الطلاب وإعدادات التقرير';const controls=$('.actions',share);if(controls)controls.classList.add('nu-report-filters');}
 }
 function landing(){
  document.body.classList.remove('nu-teacher');if(drawerOpen)drawer(false);if(header)header.inert=false;
  const student=/^#(?:student|join\/|report\/)/.test(location.hash)||!!$('#studentQuestions',root);
  if(!student&&root&&!$('#nu-gateway-role-note',root)&&(root.textContent||'').includes('Google')){
   const note=node('p','muted nu-gateway-role-note','بوابة موحّدة لتسجيل دخول المعلم وقائد المدرسة وولي الأمر بحساب Google؛ بعد الدخول يمكنك متابعة الاختبارات هنا أو الانتقال إلى جاهزية المدرسة (/school-readiness) أو متابعة الأسرة (/family).');
   note.id='nu-gateway-role-note';
   root.append(note);
  }
 }
 function enhance(){
  scheduled=false;releaseDetachedObservers();const student=/^#(?:student|join\/|report\/)/.test(location.hash)||!!$('#studentQuestions',root);
  document.body.classList.toggle('nu-student-view',student);
  const teacher=!student&&!!(($('#logout')&&!$('#logout').hidden)||$('#profile',root)||$('#create',root)||$('#reportContent',root)||$('.dashboard-heading',root));
  document.body.classList.toggle('nu-teacher',teacher);
  if(!teacher){currentTeacherId=null;meResolved=false;landing();return;}
  $('#nu-gateway-role-note',root)?.remove();
  shell();dashboard();newWizard();reportTools();cardPriorityBanner();
  const label=$('#nu-workbar .nu-location-title');if(label)label.textContent=$('#create')?'إعداد تكليف جديد':$('#reportContent')?'النتائج والمتابعة':/^#school/.test(location.hash)?'لوحة المدرسة':/^#reports/.test(location.hash)?'تقارير الفترة':'الاختبارات والمتابعة';
 }
 function schedule(){if(scheduled)return;scheduled=true;requestAnimationFrame(enhance);}
 observer=new MutationObserver(schedule);observer.observe(root,{childList:true});
 window.addEventListener('hashchange',()=>{if(drawerOpen)drawer(false);schedule();});
 window.addEventListener('nafs-classroom-view-change',()=>{if(drawerOpen)drawer(false);for(const watcher of localObservers.values())watcher.disconnect();localObservers.clear();schedule();});
 document.addEventListener('click',event=>{for(const details of $$('.nu-report-more[open],.nu-more-tools[open]',root))if(!details.contains(event.target))details.open=false;});
 document.addEventListener('keydown',event=>{if(event.key!=='Escape'||drawerOpen)return;const opened=$$('.nu-report-more[open],.nu-more-tools[open]',root);if(opened.length){const active=opened.find(details=>details.contains(document.activeElement));opened.forEach(details=>details.open=false);if(active)$('summary',active)?.focus();event.preventDefault();}});
 document.addEventListener('nafs:workspace-rendered',schedule);schedule();
 window.NafsTeacherUX={version:'teacher-workspace-2026-11-09.2',refresh:schedule,closeMenu:()=>drawer(false)};
})();
