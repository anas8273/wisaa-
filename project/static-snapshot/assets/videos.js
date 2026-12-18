'use strict';
(() => {
 const area=$('#learningArea'),core=window.NafsVideoCore,dialog=$('#videoDialog');
 let catalog=null,pending=null,failed=false,selection=null,selectionTouched=false,visibleCount=12,dialogOrigin=null,dialogRequest=0,activeGroup=null;
 const labels={g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'};
 const dateLabel=value=>new Intl.DateTimeFormat('ar-SA',{day:'numeric',month:'long',year:'numeric',calendar:'gregory',timeZone:'Asia/Aden'}).format(new Date(value+'T12:00:00Z'));
 const units=()=>window.nafsActivities?.units()||[];
 const bank=()=>window.nafsLearning?.context()?.bank;
 const all=()=>catalog?.videos||[];
 const related=(kind,id)=>core.related(all(),kind,id,bank(),units());
 const pathLabel=video=>video.grades.length===1?labels[video.grades[0]]:'مهارة مشتركة بين الصفوف';
 const countLabel=count=>count===0?'لا توجد شروحات':count===1?'شرح واحد':count===2?'شرحان':ar(count)+(count<=10?' شروحات':' شرحًا');
 const providerLabel=video=>video.provider==='nagwa'?'نجوى · بنك المعرفة المصري':'YouTube';
 const durationLabel=seconds=>seconds>0?ar(Math.floor(seconds/60))+':'+ar(seconds%60).padStart(2,'٠'):'';
 function load(){
  if(catalog)return Promise.resolve(catalog);
  if(pending)return pending;
  failed=false;
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
  pending=fetch('videos.json?v=2',{signal:controller.signal}).then(response=>{if(!response.ok)throw Error('Video catalog unavailable');return response.json();}).then(raw=>{catalog=core.validate(raw);return catalog;}).catch(error=>{failed=true;throw error;}).finally(()=>{clearTimeout(timeout);pending=null;});
  return pending;
 }
 function defaultSelection(){const context=window.nafsLearning?.context();return {grade:context?.grade||'g3',subject:context?.subject||'math',topic:'all',q:''};}
 function card(video,compact=false){
  return `<article class="video-card ${compact?'is-compact':''}" data-video-id="${esc(video.id)}"><a class="video-cover ${video.subject}" data-video-watch="${esc(video.id)}" href="${esc(video.url)}" target="_blank" rel="noopener noreferrer" aria-label="شاهد ${esc(video.title)} على ${esc(providerLabel(video))} — يفتح في تبويب جديد"><span class="video-cover-art" aria-hidden="true">${icon(subjectIcons[video.subject])}<span>شاهد الفكرة</span><strong>${esc(video.topics[0]||subjects[video.subject])}</strong></span><span class="video-play" aria-hidden="true">${icon('play')}</span><span class="video-provider">${esc(video.provider==='nagwa'?'نجوى':'YouTube')} ${icon('external')}</span>${video.durationSeconds?`<span class="video-duration" aria-label="مدة الفيديو">${durationLabel(video.durationSeconds)}</span>`:''}</a><div class="video-card-body"><div class="video-card-meta"><span>${esc(subjects[video.subject])}</span><span>${esc(pathLabel(video))}</span></div><h3><a data-video-watch="${esc(video.id)}" href="${esc(video.url)}" target="_blank" rel="noopener noreferrer">${esc(video.title)}</a></h3><p class="video-channel">${icon('play')}${esc(video.channel)}</p><p class="video-relevance">${esc(video.note)}</p><div class="video-card-footer"><a class="video-watch" data-video-watch="${esc(video.id)}" href="${esc(video.url)}" target="_blank" rel="noopener noreferrer">شاهد الشرح ${icon('external')}<span class="sr-only">على ${esc(providerLabel(video))}، يفتح في تبويب جديد</span></a><span class="video-scope">${video.scope==='skill'?'شرح مهارة':'شرح درس'}</span></div></div></article>`;
 }
 function contextMarkup(kind,id){return `<section class="lesson-video-entry" data-video-context-kind="${esc(kind)}" data-video-context-id="${esc(id)}" aria-label="الشروحات المرئية المرتبطة"><span class="video-context-loading">${icon('play')}جارٍ تجهيز الشروحات المرتبطة…</span></section>`;}
 function contextTitle(kind,id){
  if(kind==='activity')return units().find(unit=>unit.id===id)?.title||'النشاط';
  if(kind==='question')return bank()?.questions?.find(question=>question.id===id)?.skill||'المهارة';
  return resources.find(resource=>resource.id===id)?.title||'المورد';
 }
 function fillContext(element){
  const kind=element.dataset.videoContextKind,id=element.dataset.videoContextId;
  if(!element.isConnected)return;
  const match=related(kind,id),count=match.videos.length;
  if(!count){element.hidden=true;return;}
  const title=match.level==='domain'?'شروحات مرتبطة بالمجال':'افهمها بالفيديو';
  const hint=match.level==='domain'?'اختر شرحًا للمهارة التي تحتاجها من هذا المجال.':kind==='activity'?'شاهد الفكرة، ثم أكمل نشاطك.':'شروحات مختارة تساعدك على فهم المهارة.';
  element.hidden=false;element.innerHTML=`<span class="lesson-video-icon" aria-hidden="true">${icon('play')}</span><div><h3>${title}</h3><p>${hint}</p><button class="text-button" type="button" data-video-group-kind="${esc(kind)}" data-video-group-id="${esc(id)}">عرض الشروحات <span>(${ar(count)})</span>${icon('arrow')}</button></div>`;
 }
 function hydrate(root=document){
  for(const element of root.querySelectorAll('[data-video-context-kind]:not([data-video-ready])')){
   element.dataset.videoReady='loading';
   load().then(()=>{if(!element.isConnected)return;const returnFocus=element.contains(document.activeElement);element.dataset.videoReady='true';fillContext(element);if(returnFocus&&!element.hidden)window.nafsUI?.focus(element.querySelector('button'));}).catch(()=>{if(!element.isConnected)return;const returnFocus=element.contains(document.activeElement);element.dataset.videoReady='error';element.hidden=false;element.innerHTML=`<p>تعذّر تجهيز الشروحات المرئية.</p><button class="text-button" type="button" data-video-context-retry>إعادة المحاولة ${icon('refresh')}</button>`;if(returnFocus)window.nafsUI?.focus(element.querySelector('button'));});
  }
 }
 function videoResults(){
  const target=$('#videoResults');if(!target)return;
  const rows=core.filter(all(),selection),pageRows=rows.slice(0,visibleCount);
  $('#videoResultCount').textContent=countLabel(rows.length)+(rows.length>visibleCount?' · عرض '+ar(visibleCount):'');
  target.innerHTML=rows.length?`<div class="video-grid">${pageRows.map(video=>card(video)).join('')}</div>${rows.length>visibleCount?'<div class="video-more"><button class="button light" type="button" data-video-more>عرض المزيد من الشروحات</button></div>':''}`:'<div class="empty-state"><h2>لم نجد شرحًا بهذه التصفية</h2><p>جرّب مهارة أخرى أو اعرض جميع شروحات الصف والمادة.</p><button class="button primary" type="button" data-video-clear>مسح البحث والتصفية</button></div>';
 }
 function topicOptions(){return [...new Set(core.filter(all(),{grade:selection.grade,subject:selection.subject}).flatMap(video=>video.topics))].sort((a,b)=>a.localeCompare(b,'ar'));}
 function render(){
  if(!catalog){area.innerHTML=failed?'<div class="welcome-empty"><h1>تعذّر تحميل شروحات الفيديو</h1><p>تحقق من الاتصال وأعد المحاولة. أنشطتك ومتابعتك محفوظة.</p><button class="button primary" type="button" data-video-retry>إعادة المحاولة</button><a href="#games" class="button light" data-video-route="games">الأنشطة والألعاب</a></div>':'<div class="learning-loading" role="status">جارٍ تجهيز شروحات الفيديو…</div>';if(!failed)load().then(()=>{if(view==='videos'){render();window.nafsUI?.focusPage();}}).catch(()=>{if(view==='videos')render();});return;}
  selection ||= defaultSelection();
  const topics=topicOptions();if(!topics.includes(selection.topic))selection.topic='all';
  area.innerHTML=`<div class="page-heading video-page-heading"><span class="page-eyebrow">شاهد، افهم، ثم طبّق</span><h1>شروحات الفيديو</h1><p>مقاطع مرتبطة بالدروس والمهارات. اختر ما تحتاجه، وشاهده من مصدره الأصلي، ثم عد إلى التدريب.</p></div><div class="video-intro"><span class="video-intro-icon" aria-hidden="true">${icon('play')}</span><div><strong>شرح يرافق تعلّمك</strong><p>تجد الشروحات داخل الأنشطة أيضًا. شاهد الفكرة ثم عد للتطبيق؛ فتح المقطع لا يُسجّل إنجازًا ولا يغيّر درجتك.</p></div><span class="video-catalog-count"><b>${ar(all().length)}</b> شرحًا مختارًا</span></div><section class="video-filters" aria-label="تصفية شروحات الفيديو"><label class="video-search">${icon('search')}<input id="videoSearch" type="search" placeholder="ابحث عن درس أو مهارة…" aria-label="ابحث في شروحات الفيديو" value="${esc(selection.q)}" autocomplete="off"></label><div class="video-filter-selects"><label>الصف<select id="videoGrade">${Object.entries(labels).map(([id,title])=>`<option value="${id}" ${selection.grade===id?'selected':''}>${title}</option>`).join('')}</select></label><label>المادة<select id="videoSubject">${['math','reading',...(selection.grade==='g3'?[]:['science'])].map(subject=>`<option value="${subject}" ${selection.subject===subject?'selected':''}>${subjects[subject]}</option>`).join('')}</select></label><label>المهارة<select id="videoTopic"><option value="all">جميع المهارات</option>${topics.map(topic=>`<option value="${esc(topic)}" ${selection.topic===topic?'selected':''}>${esc(topic)}</option>`).join('')}</select></label></div></section><div class="video-results-heading"><span id="videoResultCount" role="status" aria-live="polite"></span><p>${icon('external')}المشاهدة من المصدر الأصلي في تبويب جديد</p></div><div id="videoResults"></div><p class="video-rights-note">حقوق المقاطع لأصحابها. تفتح المشاهدة في موقع الناشر، وقد تتطلب إعدادات أو إذنًا بحسب المصدر.</p>`;
  videoResults();
 }
 async function openGroup(kind,id,trigger){
  const request=++dialogRequest,isRetry=dialog.open&&trigger?.closest('#videoDialog');if(!dialog.open)dialogOrigin=trigger||document.activeElement;activeGroup={kind,id};
  $('#videoDialogTitle').textContent='شروحات مرئية · '+contextTitle(kind,id);$('#videoDialogContext').textContent='اختر الشرح الأقرب لما تحتاجه. تظل إجابتك ونشاطك محفوظين أثناء المشاهدة.';
  $('#videoDialogContent').innerHTML='<div class="video-dialog-loading" role="status">جارٍ تجهيز الشروحات…</div>';
  if(!dialog.open)dialog.showModal();
  try{
   await load();if(request!==dialogRequest||!dialog.open)return;
   const match=related(kind,id);
   $('#videoDialogContext').textContent=match.level==='domain'?'هذه شروحات لمهارات المجال. اختر المقطع الذي يطابق ما تريد مراجعته.':kind==='question'?'شروحات للمهارة المرتبطة بالسؤال. تظل إجابتك محفوظة أثناء المشاهدة.':'شروحات مرتبطة بمهارات هذا المحتوى. عد إلى نشاطك لتطبيق الفكرة.';
   $('#videoDialogContent').innerHTML=match.videos.length?`<div class="video-dialog-grid">${match.videos.map(video=>card(video,true)).join('')}</div>`:'<div class="video-dialog-empty"><h3>لا يوجد شرح مطابق حاليًا</h3><p>يمكنك متابعة الشرح المراجع أو الرجوع إلى النشاط.</p></div>';
   if(isRetry)window.nafsUI?.focus(dialog.querySelector('[data-video-close]'));
  }catch{if(request!==dialogRequest||!dialog.open)return;$('#videoDialogContent').innerHTML=`<div class="video-dialog-empty"><h3>تعذّر تحميل الشروحات</h3><p>تحقق من اتصالك وأعد المحاولة.</p><button class="button primary" type="button" data-video-group-kind="${esc(kind)}" data-video-group-id="${esc(id)}">إعادة المحاولة</button></div>`;}
 }
 function trackVideoOpen(control){const video=all().find(item=>item.id===control.dataset.videoWatch);if(video&&activeGroup&&dialog.open)window.dispatchEvent(new CustomEvent('nafs-video-open',{detail:{...activeGroup,videoId:video.id,skillTags:[...video.skillTags]}}));}
 document.addEventListener('auxclick',event=>{if(event.button!==1)return;const link=event.target.closest('a[data-video-watch]');if(link)trackVideoOpen(link);});
 document.addEventListener('click',event=>{
  const control=event.target.closest('button,a');if(!control)return;
  if(control.hasAttribute('data-video-watch')){trackVideoOpen(control);return;}
  if(control.hasAttribute('data-video-group-kind')){openGroup(control.dataset.videoGroupKind,control.dataset.videoGroupId,control);return;}
  if(control.hasAttribute('data-video-context-retry')){const entry=control.closest('[data-video-context-kind]');if(entry){delete entry.dataset.videoReady;hydrate(entry.parentElement);}return;}
  if(control.hasAttribute('data-video-close')){dialog.close();return;}
  if(control.hasAttribute('data-video-retry')){failed=false;render();return;}
  if(control.hasAttribute('data-video-more')){selectionTouched=true;const previous=visibleCount;visibleCount+=12;videoResults();window.nafsUI?.focus($('#videoResults .video-card:nth-child('+(previous+1)+') a'));return;}
  if(control.hasAttribute('data-video-clear')){selectionTouched=true;selection.q='';selection.topic='all';render();window.nafsUI?.focus($('#videoSearch'));return;}
  if(control.hasAttribute('data-video-route')&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){event.preventDefault();go(control.dataset.videoRoute);}
 });
 area.addEventListener('input',event=>{if(event.target.id!=='videoSearch')return;selectionTouched=true;selection.q=event.target.value;visibleCount=12;videoResults();});
 area.addEventListener('change',event=>{
  const id=event.target.id;if(!['videoGrade','videoSubject','videoTopic'].includes(id))return;
  selectionTouched=true;
  if(id==='videoGrade'){selection.grade=event.target.value;if(selection.grade==='g3'&&selection.subject==='science')selection.subject='math';selection.topic='all';}
  if(id==='videoSubject'){selection.subject=event.target.value;selection.topic='all';}
  if(id==='videoTopic')selection.topic=event.target.value;
  visibleCount=12;render();window.nafsUI?.focus($('#'+id));
 });
 window.addEventListener('nafs-learning-hydrated',()=>{
  if(selectionTouched)return;
  const focusedId=area.contains(document.activeElement)?document.activeElement.id:'';
  selection=defaultSelection();visibleCount=12;
  if(view==='videos'&&catalog){render();if(focusedId)window.nafsUI?.focus($('#'+focusedId));}
 });
 dialog?.addEventListener('close',()=>{dialogRequest++;activeGroup=null;$('#videoDialogContent').replaceChildren();const trigger=dialogOrigin;dialogOrigin=null;if(trigger?.isConnected)window.nafsUI?.focus(trigger);});
 const baseOpenResource=openResource;
 openResource=function(id,asAnswer=false){
  baseOpenResource(id,asAnswer);if(currentResource?.id!==id)return;
  let button=$('#resourceVideoButton');
  if(!button){button=document.createElement('button');button.id='resourceVideoButton';button.type='button';button.className='button light';$('.dialog-actions').append(button);}
  button.hidden=true;button.dataset.videoGroupKind='resource';button.dataset.videoGroupId=id;
  if(asAnswer)return;
  load().then(()=>{if(currentResource?.id!==id||answerMode||!button.isConnected)return;const count=related('resource',id).videos.length;button.hidden=!count;button.innerHTML=icon('play')+'شروحات مرتبطة ('+ar(count)+')';}).catch(()=>{});
 };
 if(typeof MutationObserver==='function'){
  const observer=new MutationObserver(()=>hydrate());
  [area,$('#resourceDialog')].filter(Boolean).forEach(root=>observer.observe(root,{childList:true,subtree:true}));
 }
 window.renderNafsVideos=render;
 window.nafsVideos={contextMarkup,hydrate,openGroup,related,videos:all};
 hydrate();
})();
