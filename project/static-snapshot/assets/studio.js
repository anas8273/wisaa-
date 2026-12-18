'use strict';
(() => {
 const area=document.querySelector('#learningArea');
 const preferenceKey='nafs-ui-motion-v1',systemMotion=matchMedia('(prefers-reduced-motion: reduce)');
 let reduced=false,animationFrame=0,pendingFocus=null,searchRows=[];
 window.addEventListener('nafs-navigation',()=>{pendingFocus=null;clearCelebration();});
 try{reduced=localStorage.getItem(preferenceKey)==='reduce';}catch{}
 const noMotion=()=>reduced||systemMotion.matches;
 function syncMotion(){document.body.classList.toggle('motion-reduced',noMotion());if(noMotion()){window.NafsExperience?.cancel();clearCelebration();}const button=$('#motionToggle');button?.setAttribute('aria-pressed',String(reduced));if(button){button.title=noMotion()?'الحركة مخففة':'تخفيف الحركة';button.setAttribute('aria-label',reduced?'استخدام إعداد حركة الجهاز':'تخفيف الحركة');}}
 syncMotion();systemMotion.addEventListener?.('change',syncMotion);
 $('#motionToggle')?.addEventListener('click',()=>{reduced=!reduced;try{localStorage.setItem(preferenceKey,reduced?'reduce':'system');}catch{}syncMotion();toast(noMotion()?'تم تخفيف الحركات البصرية.':'تعمل الحركات وفق إعداد جهازك.');});

 const routeChoices=[['home','home','الرئيسية','الأنشطة المناسبة لصفّك ومادتك'],['games','game','الأنشطة والألعاب','المطابقة والصناديق والبطاقات والمختبر'],['videos','play','شروحات الفيديو','مقاطع تعليمية مرتبطة بالدروس والمهارات'],['practice','test','اختبر نفسك','تدريب موجّه واستكشاف واختبار'],['progress','chart','تقدّمي','نتائجك وما يحتاج إلى مراجعة'],['improvement','chart','خطة التحسين','خطوتك التالية وعلاج المهارات وإعادة القياس'],['coach','spark','مساعد التعلّم','شرح الفكرة خطوة بخطوة'],['plans','calendar','الخطة الأسبوعية','خطة مقترحة قابلة للتخصيص'],['library','book','مكتبة المعلم','الملفات وأوراق العمل'],['tests','test','الاختبارات المحاكية','نسخ الطالب ومفاتيح الإجابة للمعلم'],['print','print','حقيبة الطباعة','أوراق الأنشطة والموارد المختارة'],['favorites','bookmark','المفضلة','الموارد التي حفظتها للعودة إليها']];
 const searchDialog=$('#studioSearchDialog'),searchInput=$('#studioSearchInput'),searchResults=$('#studioSearchResults');
 const searchText=value=>normalize(value||'').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 function searchMarkup(){
  const q=searchText(searchInput.value),terms=q.split(/\s+/).filter(Boolean),context=window.nafsLearning?.context();
  const matches=text=>terms.every(term=>searchText(text).includes(term));
  const routes=routeChoices.filter(x=>matches(x[2]+' '+x[3])).map(x=>({kind:'route',id:x[0],icon:x[1],title:x[2],detail:x[3],group:'routes'}));
  // Search stable question links, never guessed title-to-skill associations.
  // Build from the currently hydrated bank so a cold-start search can recover.
  const candidates=(window.nafsActivities?.units()||[]).map((u,index)=>{
   const skills=[...new Set((u.questionIds||[]).map(id=>window.nafsLearning?.questionById?.(id)).filter(item=>item&&item.grade===u.grade&&item.subject===u.subject&&typeof item.skill==='string').map(item=>item.skill))];
   const current=u.grade===context?.grade&&u.subject===context?.subject;
   const title=searchText(u.title),text=[u.title,grades[u.grade],subjects[u.subject],...skills].join(' ');
   const matchedSkill=q?skills.map(skill=>({skill,hits:terms.filter(term=>searchText(skill).includes(term)).length})).sort((a,b)=>b.hits-a.hits).find(item=>item.hits)?.skill:'';
   return {kind:'activity',id:u.id,icon:subjectIcons[u.subject],title:u.title,detail:grades[u.grade]+' · '+subjects[u.subject]+' · نشاط تفاعلي',skill:matchedSkill||'',group:current?'current':'other',rank:current?0:u.grade===context?.grade?1:2,relevance:q?(title===q?3:title.startsWith(q)?2:title.includes(q)?1:0):0,index,match:q?matches(text):current};
  }).filter(row=>row.match).sort((a,b)=>a.rank-b.rank||b.relevance-a.relevance||a.index-b.index);
  const units=candidates.slice(0,q?12:4);
  const guide={kind:'guide',id:'guide',icon:'info',title:'دليل البداية',detail:'كيف أبدأ؟ خطوات واضحة للطالب والمعلم'};
  const guides=matches(guide.title+' '+guide.detail)?[{...guide,group:'routes'}]:[];
  searchRows=[...units,...routes,...guides];
  const total=candidates.length+routes.length+guides.length,groups={current:'أنشطة في مسارك',other:'أنشطة من مسارات أخرى',routes:'أقسام الموقع'};
  const notice=context?.bank?'':`<p class="studio-search-caption" role="status">${context?.bankError?'تعذّر تحميل الأنشطة. يمكنك الوصول إلى الأقسام وإعادة المحاولة من صفحة الأنشطة.':'جارٍ تجهيز الأنشطة للبحث… يمكنك الوصول إلى الأقسام الآن.'}</p>`;
  searchResults.innerHTML=notice+(searchRows.length?`<p class="studio-search-caption" role="status">${q?(total>searchRows.length?'عرض '+ar(searchRows.length)+' من '+ar(total)+' نتيجة':ar(searchRows.length)+' نتيجة'):'ابدأ من مسارك أو انتقل إلى قسم'}</p>`+searchRows.map((r,i)=>`${i===0||r.group!==searchRows[i-1].group?`<h3 class="studio-search-group">${groups[r.group]}</h3>`:''}<button type="button" data-studio-result="${i}"><span class="studio-search-result-icon">${icon(r.icon)}</span><div><strong>${esc(r.title)}</strong><small>${esc(r.detail)}</small>${r.skill?`<small class="studio-search-skill">المهارة: ${esc(r.skill)}</small>`:''}</div>${r.kind==='activity'?`<span class="studio-search-scope ${r.group==='other'?'other':''}">${r.group==='current'?'مسارك الحالي':'مسار آخر'}</span>`:''}${icon('arrow')}</button>`).join(''):'<div class="studio-search-empty" role="status">لم نجد نتيجة. جرّب اسم مهارة أو صف أو قسم.</div>');
 }
 for(const event of ['nafs-learning-hydrated','nafs-learning-failed','nafs-activities-ready'])window.addEventListener(event,()=>{if(searchDialog?.open&&document.activeElement===searchInput)searchMarkup();});
 function openSearch(){if(!searchDialog||document.querySelector('dialog[open]:not(#studioSearchDialog)'))return;closeNav();searchInput.value='';searchMarkup();if(!searchDialog.open)searchDialog.showModal();searchInput.focus();}
 function navigate(next){
  // A navigation must commit during its click. Deferring go() to a native
  // transition callback lets an earlier click overwrite a later destination.
  // Content reveal animations run after the synchronous route update instead.
  pendingFocus=null;
  go(next);
 }
 $('#studioSearchButton')?.addEventListener('click',openSearch);
 $('#studioSearchClose')?.addEventListener('click',()=>searchDialog.close());
 searchInput?.addEventListener('input',searchMarkup);
 searchDialog?.addEventListener('click',e=>{const button=e.target.closest('[data-studio-result]');if(!button)return;const row=searchRows[Number(button.dataset.studioResult)];if(!row)return;searchDialog.close();if(row.kind==='guide'){window.nafsGuide?.open($('#studioSearchButton'));}else if(row.kind==='activity'){window.nafsActivities?.open(row.id);window.nafsUI?.focusPage();}else navigate(row.id);});
 searchDialog?.addEventListener('keydown',e=>{
  if(e.isComposing||e.keyCode===229)return;
  const buttons=[...searchResults.querySelectorAll('button[data-studio-result]')];
  if(e.key==='Enter'&&e.target===searchInput){
   if(searchInput.value.trim()&&buttons.length){e.preventDefault();buttons[0].click();}
   return;
  }
  if(!['ArrowDown','ArrowUp'].includes(e.key)||!buttons.length)return;
  e.preventDefault();const pos=buttons.indexOf(document.activeElement);
  const next=pos===-1?(e.key==='ArrowDown'?0:buttons.length-1):(pos+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;
  buttons[next].focus();
 });
 document.addEventListener('keydown',e=>{
  const editing=/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.target.isContentEditable;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();e.stopImmediatePropagation();openSearch();}
  else if(e.key==='/'&&!editing&&!document.querySelector('dialog[open]')){e.preventDefault();e.stopImmediatePropagation();const input=$('#activitySearch');if(input&&!area.hidden){input.scrollIntoView({behavior:noMotion()?'instant':'smooth',block:'center'});input.focus({preventScroll:true});}else openSearch();}
 },true);
 document.addEventListener('click',e=>{
  if(e.target.closest('[data-footer-top]')){window.nafsUI.focusPage();window.nafsUI.scrollTo({top:0});return;}
  if(e.target.closest('[data-footer-settings]')){$('#settingsBtn').click();return;}
  const browse=e.target.closest('[data-studio-browse]');if(browse){const path=$('#studioPath');path?.scrollIntoView({behavior:noMotion()?'instant':'smooth',block:'start'});window.nafsUI?.focus(path?.querySelector('[data-grade].selected,[data-grade]'));return;}
  const nav=e.target.closest('#nav a[data-view],.site-header .brand[href="#home"],.platform-footer a[data-view]');if(nav&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();e.stopImmediatePropagation();navigate(nav.dataset.view||'home');return;}
  rememberFocus(e);
 },true);
 // These views replace their contents after an answer. Preserve a logical place
 // in the task instead of leaving keyboard focus on a removed DOM element.
 function rememberFocus(event){
  const control=event.target.closest('button,input,select,a[href]');
  if(!control||!control.closest('#learningArea,#contentArea')||control.matches('[data-step-up],[data-step-down]'))return;
  if(event.type==='click'&&event.detail!==0&&document.activeElement!==control)return;
  const attributes=[...control.attributes].filter(a=>a.name.startsWith('data-')).map(a=>[a.name,a.value]);
  const action=control.dataset.do||control.dataset.playAction||'',resource=control.closest('[data-id]')?.dataset.id;
  let intent='same';
  if(control.matches('[data-activity-open],[data-activity-sheet],[data-activity-resume],[data-activity-nav],[data-week-assessment],[data-start-subject],[data-review-one]')||['start','quick','finish','finish-force','resume','pause','new-round','discard','result-review','review-all','games','library','diagnostic','coach'].includes(action))intent='page';
  if(control.matches('[data-jump],[data-open-box]')||['next','previous','first-unanswered','card-next','card-prev'].includes(action))intent='question';
  if(control.matches('[data-link-right]'))intent='match';
  if(action.startsWith('check-'))intent='activity-check';
  if(action==='hint'||action==='order-hint')intent='hint';
  if(control.matches('[data-video-clear]'))intent='video-search';
  if(control.matches('[data-video-more]'))intent='video-more';
  const snapshot={original:control,id:control.id,attributes,resource,intent,videoOffset:intent==='video-more'?$('#videoResults')?.querySelectorAll('.video-card').length:0};pendingFocus=snapshot;
  // A native event may run microtasks between capture and bubble listeners.
  // Wait until the event task ends before discarding a request that did not
  // replace its control; the later bubbling handler still needs this snapshot.
  setTimeout(()=>{if(pendingFocus===snapshot&&control.isConnected)pendingFocus=null;},0);
 }
 document.addEventListener('change',rememberFocus,true);
 document.addEventListener('submit',event=>{if(event.target.id==='answerForm')pendingFocus={intent:'practice-check'};},true);
 function restoreFocus(){
  if(!pendingFocus)return;const request=pendingFocus;pendingFocus=null;
  if(request.original?.isConnected)return;
  const root=area.hidden?$('#contentArea'):area;
  const visible=element=>element&&!element.disabled&&element.getClientRects().length;
  const first=selector=>[...root.querySelectorAll(selector)].find(visible);
  const firstOf=(...selectors)=>selectors.map(first).find(Boolean);
  let target=null;
  if(request.intent==='practice-check')target=firstOf('[data-do="next"],[data-do="finish"]','.feedback');
  if(request.intent==='activity-check')target=firstOf('.activity-result h2','.play-feedback');
  if(request.intent==='page')target=firstOf('.activity-result h2','.learn-heading h1','.activity-heading h1','h1,h2,legend');
  if(request.intent==='question')target=firstOf('.activity-result h2','.play-question','#answerForm legend','.flip-card','.question-boxes button:not(:disabled)','.play-title');
  if(request.intent==='hint')target=first('.hint-box,.play-feedback');
  if(request.intent==='video-search')target=first('#videoSearch');
  if(request.intent==='video-more')target=first('#videoResults .video-card:nth-child('+(request.videoOffset+1)+') a');
  if(!target&&request.id)target=[...root.querySelectorAll('[id]')].find(el=>el.id===request.id&&visible(el));
  if(!target&&request.attributes?.length){const [name,value]=request.attributes[0];target=[...root.querySelectorAll('['+name+']')].find(el=>visible(el)&&el.getAttribute(name)===value&&request.attributes.every(([key,val])=>el.getAttribute(key)===val)&&(!request.resource||el.closest('[data-id]')?.dataset.id===request.resource));}
  if(!target&&request.intent==='match')target=first('[data-link-left]:not(:disabled),.activity-result h2');
  target||=firstOf('.activity-result h2','.play-actions .button:not(:disabled)','.session-navigation .button:not(:disabled)','.play-options button:not(:disabled)','h1,h2,legend');
  window.nafsUI?.focus(target);
 }

 var celebrationTimer,celebrationSuspended=false;
 function clearCelebration(){clearTimeout(celebrationTimer);document.querySelector('.studio-celebration')?.remove();}
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clearCelebration();});
 window.addEventListener('beforeprint',()=>{celebrationSuspended=true;clearCelebration();});window.addEventListener('afterprint',()=>{celebrationSuspended=false;});window.addEventListener('pagehide',()=>{celebrationSuspended=true;clearCelebration();});window.addEventListener('pageshow',()=>{celebrationSuspended=false;});
 const playedCelebrations=new Set();
 function celebrate(){
  if(noMotion()||document.hidden||celebrationSuspended)return;
  const result=$('.activity-result'),a=window.nafsActivities?.getActive();if(!result||!a?.done)return;
  const id=a.unitId+':'+a.mode+':'+a.started;if(playedCelebrations.has(id))return;playedCelebrations.add(id);
  // Completion gets a brief visual reward; no sound or blocking overlay.
  const layer=document.createElement('div');layer.className='studio-celebration';layer.setAttribute('aria-hidden','true');
  const colors=['#52B5C3','#4DB27B','#F5A053','#94D0AF'];
  for(let i=0;i<12;i++){const piece=document.createElement('i');piece.style.cssText=`left:${28+Math.random()*44}%;background:${colors[i%4]};--x:${(Math.random()-.5)*420}px;--y:${150+Math.random()*310}px;--r:${Math.round(Math.random()*600-300)}deg;animation-delay:${Math.random()*.12}s`;layer.appendChild(piece);}
  clearCelebration();document.body.appendChild(layer);celebrationTimer=setTimeout(()=>layer.remove(),1300);
 }
 function decorate(){
  animationFrame=0;const context=window.nafsLearning?.context();document.body.dataset.screen=typeof view==='string'?view:'home';if(context?.subject)document.body.dataset.currentSubject=context.subject;
  restoreFocus();
  window.NafsExperience?.refresh();
  celebrate();
 }
 const observer=new MutationObserver(()=>{window.NafsExperience?.refreshFocus();if(!animationFrame)animationFrame=requestAnimationFrame(decorate);});
 observer.observe(area,{childList:true,subtree:true});observer.observe($('#contentArea'),{childList:true,subtree:true});
 decorate();
})();
