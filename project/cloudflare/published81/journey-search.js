(function journeySearchModule(){
'use strict';
if(typeof window==='undefined'||window.NafsJourneySearch)return;
const GRADES={g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'};
const SUBJECTS={math:'الرياضيات',reading:'القراءة',science:'العلوم'};
const KINDS={skill:'مهارة',question:'سؤال تدريب',activity:'نشاط',resource:'ورقة / PDF',video:'فيديو'};
const ID=/^[A-Za-z0-9_-]{1,160}$/;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const text=(value,max=1200)=>typeof value==='string'?value.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,max):'';
const normalize=value=>String(value??'').normalize('NFKD').replace(/[\u064b-\u065f\u0670\u0640\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^\p{L}\p{N}]+/gu,' ').toLowerCase().trim();
const pathOK=(grade,subject)=>Object.hasOwn(GRADES,grade)&&Object.hasOwn(SUBJECTS,subject)&&!(grade==='g3'&&subject==='science');
const safeId=id=>typeof id==='string'&&ID.test(id);
const num=n=>Number(n).toLocaleString('ar-SA-u-nu-arab');
function safeVideo(value){
 try{const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
  if(['youtube.com','www.youtube.com'].includes(url.hostname)&&url.pathname==='/watch'&&/^[A-Za-z0-9_-]{11}$/.test(url.searchParams.get('v')||''))return url.href;
  if(url.hostname==='youtu.be'&&/^\/[A-Za-z0-9_-]{11}$/.test(url.pathname))return url.href;
  if(['nagwa.com','www.nagwa.com'].includes(url.hostname)&&/^\/(?:ar|en)\//.test(url.pathname))return url.href;
  if(url.hostname==='scorm.ekb.eg'&&/^\/scorm-rte\//.test(url.pathname))return url.href;
 }catch{}return null;
}
function buildCatalog(raw){
 if(!raw||!Array.isArray(raw.questions)||!raw.questions.length||raw.questions.length>10000||!Array.isArray(raw.units)||!Array.isArray(raw.resources)||!Array.isArray(raw.videos))throw Error('invalid_catalog');
 const withdrawn=new Set((Array.isArray(raw.withdrawnQuestionIds)?raw.withdrawnQuestionIds:[]).filter(safeId)),all=new Map(),rows=[],groups=new Map();
 for(const q of raw.questions){if(!q||!safeId(q.id)||!pathOK(q.grade,q.subject)||!text(q.skill)||all.has(q.id))throw Error('invalid_catalog');all.set(q.id,q);}
 const active=new Map([...all].filter(([id])=>!withdrawn.has(id)));
 const anchor=q=>[q.baseQuestionId,q.referenceQuestionId,q.id].find(id=>{const known=active.get(id);return safeId(id)&&known?.grade===q.grade&&known.subject===q.subject;});
 const add=row=>rows.push({...row,search:normalize([row.title,row.detail,row.extra||''].join(' '))});
 for(const q of active.values()){
  const base=anchor(q),skillId=text(q.skillId,180)||text(active.get(base)?.skillId,180)||(base?'skill-'+base:normalize(q.skill)),key=[q.grade,q.subject,skillId].join('|');
  if(!groups.has(key))groups.set(key,{grade:q.grade,subject:q.subject,skill:text(q.skill,200),skillId,questions:[]});
  groups.get(key).questions.push(q);
  if(q.reassessment===true||!text(q.question))continue;
  if(!base)continue;
  add({kind:'question',id:q.id,grade:q.grade,grades:[q.grade],subject:q.subject,title:text(q.question,1000),detail:[GRADES[q.grade],SUBJECTS[q.subject],text(q.skill,200),'يفتح خطة المهارة'].join(' · '),extra:q.group,href:'/#improvement/'+q.grade+'/'+q.subject+'/'+base,anchorId:base,questionIds:[q.id]});
 }
 for(const group of groups.values()){
  const training=group.questions.filter(q=>q.reassessment!==true),first=training.find(q=>!q.baseQuestionId&&!q.referenceQuestionId)||training[0];if(!first)continue;
  const base=anchor(first);if(!base)continue;
  add({kind:'skill',id:[group.grade,group.subject,group.skillId||first.id].join(':'),grade:group.grade,grades:[group.grade],subject:group.subject,title:group.skill,detail:[GRADES[group.grade],SUBJECTS[group.subject],num(training.length)+' سؤال تدريب'].join(' · '),extra:group.questions.map(q=>q.group||'').join(' '),href:'/#improvement/'+group.grade+'/'+group.subject+'/'+base,anchorId:base,questionIds:training.map(q=>q.id)});
 }
 for(const unit of raw.units){
  if(!unit||!safeId(unit.id)||!pathOK(unit.grade,unit.subject)||!text(unit.title)||!Array.isArray(unit.modes))continue;
  const ids=(Array.isArray(unit.questionIds)?unit.questionIds:[]).filter(id=>{const q=active.get(id);return q?.grade===unit.grade&&q.subject===unit.subject;});
  if(unit.questionIds?.length&&!ids.length)continue;
  const mode=unit.modes.includes('quiz')?'quiz':unit.modes.find(safeId);if(!mode)continue;
  const skills=[...new Set(ids.map(id=>active.get(id).skill))];
  add({kind:'activity',id:unit.id,grade:unit.grade,grades:[unit.grade],subject:unit.subject,title:text(unit.title,240),detail:[GRADES[unit.grade],SUBJECTS[unit.subject],'نشاط تفاعلي'].join(' · '),extra:skills.join(' '),questionIds:ids,href:'/#activity/'+unit.id+'/'+mode});
 }
 for(const resource of raw.resources){
  if(!resource||resource.id==='form-reference'||!safeId(resource.id)||!['all',...Object.keys(GRADES)].includes(resource.grade)||!['all',...Object.keys(SUBJECTS)].includes(resource.subject)||resource.grade==='g3'&&resource.subject==='science'||!text(resource.title))continue;
  add({kind:'resource',id:resource.id,grade:resource.grade,grades:resource.grade==='all'?Object.keys(GRADES):[resource.grade],subject:resource.subject,title:text(resource.title,240),detail:[GRADES[resource.grade]||'جميع الصفوف',SUBJECTS[resource.subject]||'مورد عام','ورقة / PDF'].join(' · '),extra:[text(resource.description,1500),text(resource.searchText,80000)].join(' '),href:'/#resource/'+resource.id});
 }
 for(const video of raw.videos){
  const href=safeVideo(video?.url),grades=(video?.grades||[]).filter(grade=>pathOK(grade,video.subject));
  if(!href||!safeId(video.id)||!grades.length||!text(video.title))continue;
  const linked=(video.questionIds||[]).map(id=>active.get(id)).filter(Boolean);
  add({kind:'video',id:video.id,grades,subject:video.subject,title:text(video.title,320),detail:[grades.map(g=>GRADES[g]).join('، '),SUBJECTS[video.subject],'يفتح لدى الناشر في تبويب جديد'].join(' · '),extra:[...linked.map(q=>q.skill),text(video.note),...(video.topics||[]).map(x=>text(x)),...(video.skillTags||[]).map(x=>text(x))].join(' '),href,external:true});
 }
 return {rows,sourceCount:all.size,activeCount:active.size,trainingCount:[...active.values()].filter(q=>q.reassessment!==true).length,withdrawnCount:withdrawn.size,generatedCount:[...active.values()].filter(q=>/^gen(?:26|27)-/.test(q.id)).length,activityCount:rows.filter(row=>row.kind==='activity').length};
}
function search(catalog,{query='',kind='all',grade='all',subject='all',context={}}={}){
 const words=normalize(query).split(/\s+/).filter(Boolean);
 const matches=catalog.rows.filter(row=>(kind==='all'||row.kind===kind)&&(grade==='all'||row.grades.includes(grade))&&(subject==='all'||row.subject===subject||row.subject==='all')&&words.every(word=>row.search.includes(word))).map((row,index)=>{
  const title=normalize(row.title),exact=words.length&&title===normalize(query),current=row.grades.includes(context.grade)&&(row.subject===context.subject||row.subject==='all');
  return {...row,current,rank:exact?0:current?1:2,index};
 }).sort((a,b)=>a.rank-b.rank||a.index-b.index);
 // Keep exact matches and the selected course ahead of unrelated courses.
 // Mix content types only inside each relevance tier, not across tiers.
 const ordered=[];
 for(const rank of [0,1,2]){
  const buckets=Object.keys(KINDS).map(kind=>matches.filter(row=>row.kind===kind&&row.rank===rank));
  for(let offset=0;buckets.some(bucket=>bucket.length>offset);offset++)for(const bucket of buckets)if(bucket[offset])ordered.push(bucket[offset]);
 }
 return ordered;
}
function createLoader(fetcher,{timeoutMs=15000}={}){
 let value=null,pending=null;
 return {peek:()=>value,async load(){
  if(value)return value;if(pending)return pending;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
  pending=(async()=>{const response=await fetcher('/journey-catalog.json',{cache:'no-store',signal:controller.signal});if(!response.ok)throw Error('catalog_unavailable');const raw=await response.text();if(raw.length>6000000)throw Error('catalog_too_large');let parsed;try{parsed=JSON.parse(raw);}catch{throw Error('invalid_catalog');}value=buildCatalog(parsed);return value;})().finally(()=>{clearTimeout(timer);pending=null;});
  return pending;
 }};
}
const studentRoute=(pathname,hash)=>/^\/classroom(?:\.html)?\/?$/.test(pathname)&&/^#(?:join|student|report\/)/.test(hash);
function pageGuide({pathname='/',hash='',formVisible=true,previewVisible=false,linkVisible=false}={}){
 if(studentRoute(pathname,hash))return null;
 // The existing three-stage indicator and the selected test already identify
 // the task here. Keep a single set of instructions through preview/sharing.
 if(pathname==='/create-test'||pathname==='/create-test/')return null;
 if(/^\/classroom(?:\.html)?\/?$/.test(pathname))return null;
 if(pathname==='/easy-reports')return{current:'تقارير الفترة',next:'حدد الفترة والصف والمادة، ثم جهّز تقرير النتائج.',href:'#report-app',label:'انتقل إلى التقرير'};
 if(pathname==='/easy-school'||pathname==='/easy-school.html')return{current:'لوحة المدرسة',next:'اختر نطاق العمل المصرح لك، ثم تابع بيانات المدرسة وتقاريرها.',href:'/easy-help',label:'دليل الاستخدام'};
 if(pathname==='/easy-help'||pathname==='/help'||pathname==='/help.html')return{current:'دليل الاستخدام',next:'اختر المهمة التي تحتاجها، ثم عد لتطبيق الخطوات.',href:'/create-test',label:'معاينة اختبار'};
 if(pathname==='/'||pathname==='/index.html'){
  if(/^#improvement(?:\/(?:g3|g6|g9)\/(?:math|reading|science))?$/.test(hash))return{current:'اختر مهارة',next:'ابحث عن المهارة التي تريدها، ثم افتح خطتها للشرح والتطبيق وإعادة القياس.',href:'#journeySkillSearch',label:'ابحث عن مهارة'};
  if(hash.startsWith('#improvement/'))return{current:'خطة المهارة',next:'ابدأ من الشرح أو موضع محاولتك، ثم طبّق وراجع النتيجة. فتح الخطوة وحده لا يغيّر درجتك.',href:'#skillLearn',label:'الشرح والتدريب'};
  if(hash.startsWith('#activity/'))return{current:'تطبيق في نشاط',next:'أكمل محاولتك ثم راجع تفسير الإجابات وحدود النتيجة.',href:'/#progress',label:'محاولاتي'};
  if(hash==='#videos')return{current:'شروحات الفيديو',next:'اختر شرحًا مرتبطًا بمهارتك، ثم عد إلى التطبيق. فتح الفيديو لا يسجل إتقانًا.',href:'/#games',label:'التدريب والأنشطة'};
  if(hash==='#progress')return{current:'متابعة المحاولات',next:'راجع المهارات التي تحتاج دعمًا، ثم افتح خطة المهارة المناسبة.',href:'/#improvement',label:'خطط المهارات'};
  if(hash==='#games')return{current:'التدريب والأنشطة',next:'اختر الصف والمادة ثم نشاطًا يناسب المهارة المطلوبة.',href:'/#improvement',label:'خطط المهارات'};
  // The published home already has the complete three-choice form and its
  // primary action. A second instruction strip repeats that same task and
  // pushes the form down, especially on phones.
  return null;
 }
 return null;
}
function skillStageGuide(stages,selection=0){
 if(!stages.length)return null;
 const selected=Math.max(0,Math.min(Number.isInteger(selection)?selection:0,stages.length-1)),next=stages[selected+1];
 return{contextLabel:'الخطوة المختارة',current:'خطة المهارة · '+stages[selected].label,next:next?'الخطوة التالية: '+next.label+'. يمكنك الرجوع لأي خطوة؛ التنقل لا يغيّر الدرجة.':'راجع تطبيقك وسجل موعد متابعة مناسبًا. الإكمال يحتاج دليلًا من المحاولة.',href:next?'#'+next.id:'/#progress',label:next?'انتقل إلى '+next.label:'اعرض محاولاتي',selected};
}
function resultsMarkup(rows,total,{limit=24}={}){
 const visible=rows.slice(0,limit);
 if(!visible.length)return '<div class="journey-empty" role="status"><h3>لا توجد نتائج بهذه التصفية</h3><p>جرّب كلمة أقصر، أو غيّر الصف ونوع المحتوى.</p><button type="button" data-journey-reset>مسح البحث والتصفية</button></div>';
 return '<p class="journey-result-count" role="status">عرض '+num(visible.length)+' من '+num(total)+' نتيجة</p><div class="journey-result-list">'+visible.map((row,index)=>'<a class="journey-result" data-journey-result="'+index+'" href="'+esc(row.href)+'"'+(row.external?' target="_blank" rel="noopener noreferrer"':'')+'><span class="journey-result-kind">'+KINDS[row.kind]+'</span><strong dir="auto">'+esc(row.title)+'</strong><small>'+esc(row.detail)+'</small><span class="journey-result-action">'+(row.kind==='question'?'افتح مهارة هذا السؤال':row.external?'شاهد لدى الناشر':'افتح المحتوى')+' <span aria-hidden="true">←</span></span></a>').join('')+'</div>'+(total>visible.length?'<div class="journey-more"><button type="button" data-journey-more>عرض نتائج أكثر</button></div>':'');
}
const api={version:'public81-ux-v1',normalize,escape:esc,pathOK,safeVideo,buildCatalog,search,createLoader,studentRoute,pageGuide,skillStageGuide,resultsMarkup};
window.NafsJourneySearch=api;
if(typeof document==='undefined')return;
function boot(){
 if(document.getElementById('nafsJourneySearch'))return;
 const dialog=document.createElement('dialog');dialog.id='nafsJourneySearch';dialog.className='journey-search-dialog';dialog.setAttribute('aria-labelledby','journeySearchTitle');
 dialog.innerHTML='<div class="journey-search-heading"><h2 id="journeySearchTitle">ابحث في منصة نافس</h2><button type="button" data-journey-close aria-label="إغلاق البحث">إغلاق</button></div><label class="journey-search-input">مهارة أو سؤال أو مورد<input id="journeySearchInput" type="search" autocomplete="off" placeholder="مثال: الكسور، القيمة المنزلية، القراءة…"></label><div class="journey-search-filters"><label>نوع المحتوى<select data-journey-kind><option value="all">كل المحتوى</option>'+Object.entries(KINDS).map(([kind,label])=>'<option value="'+kind+'">'+label+'</option>').join('')+'</select></label><label>الصف<select data-journey-grade><option value="all">كل الصفوف</option>'+Object.entries(GRADES).map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')+'</select></label><label>المادة<select data-journey-subject><option value="all">كل المواد</option>'+Object.entries(SUBJECTS).map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')+'</select></label></div><div class="journey-search-status" data-journey-status role="status" aria-live="polite"></div><div class="journey-search-results" data-journey-results></div><p class="journey-search-foot">الأسهم للتنقل بين النتائج · Esc للإغلاق. الفيديو يفتح في تبويب جديد لدى ناشره.</p>';
 document.body.append(dialog);
 const input=dialog.querySelector('input'),status=dialog.querySelector('[data-journey-status]'),results=dialog.querySelector('[data-journey-results]');
 const loader=createLoader((...args)=>fetch(...args));let filters={kind:'all',grade:'all',subject:'all'},limit=24,loading=false,error=false,trigger=null,scheduled=0,guideStamp='';const skillPositions=new Map();
 let pendingResultRoute=null;
 function context(){
  const shared=window.NafsJourneyExperience?.context?.();if(shared&&pathOK(shared.grade,shared.subject))return shared;
  for(const [container,gradeId,subjectId]of [['#easy-home','#nafs-quick-grade','#nafs-quick-subject'],['#easy-form-panel','#easy-grade','#easy-subject']]){
   const form=document.querySelector(container);if(!form||form.hidden||!form.getClientRects().length)continue;
   const grade=document.querySelector(gradeId)?.value,subject=document.querySelector(subjectId)?.value;
   if(pathOK(grade,subject))return{grade,subject};
  }
  const current=window.nafsLearning?.context?.();return current&&pathOK(current.grade,current.subject)?current:{};
 }
 function updateFilters(){
  for(const key of ['kind','grade','subject'])dialog.querySelector('[data-journey-'+key+']').value=filters[key];
  const science=dialog.querySelector('[data-journey-subject] option[value="science"]');science.disabled=filters.grade==='g3';
 }
 function render(){
  const catalog=loader.peek();
  status.innerHTML=loading?'جارٍ تحميل فهرس المحتوى…':error?'تعذّر تجهيز البحث. لم تتغير اختيارات الاختبار. <button type="button" data-journey-retry>إعادة المحاولة</button>':'';
  status.setAttribute('role',error?'alert':'status');
  if(!catalog){results.replaceChildren();return;}
  const rows=search(catalog,{query:input.value,...filters,context:context()});results.innerHTML=resultsMarkup(rows,rows.length,{limit});
 }
 async function load(){
  loading=true;error=false;render();try{await loader.load();}catch{error=true;}finally{loading=false;if(dialog.open)render();}
 }
 function open(control){
  if(studentRoute(location.pathname,location.hash)||document.querySelector('dialog[open]:not(#nafsJourneySearch)'))return;
  trigger=control||document.activeElement;limit=24;updateFilters();if(!dialog.open)dialog.showModal();input.focus();if(loader.peek())render();else load();
 }
 api.open=open;
 dialog.querySelector('[data-journey-close]').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{if(trigger?.isConnected)trigger.focus({preventScroll:true});trigger=null;});
 dialog.addEventListener('cancel',()=>{});
 input.addEventListener('input',()=>{limit=24;render();});
 dialog.addEventListener('change',event=>{for(const key of ['kind','grade','subject'])if(event.target.hasAttribute('data-journey-'+key)){filters[key]=event.target.value;limit=24;if(filters.grade==='g3'&&filters.subject==='science')filters.subject='all';updateFilters();render();break;}});
 dialog.addEventListener('click',event=>{
  if(event.target.closest('[data-journey-retry]'))load();
  if(event.target.closest('[data-journey-reset]')){filters={kind:'all',grade:'all',subject:'all'};input.value='';limit=24;updateFilters();render();input.focus();}
  if(event.target.closest('[data-journey-more]')){const before=limit;limit+=24;render();results.querySelector('[data-journey-result="'+before+'"]')?.focus();}
  const link=event.target.closest('[data-journey-result]');if(!link)return;
  if(!link.hasAttribute('target')){const url=new URL(link.href,location.href);if(url.origin===location.origin&&url.pathname===location.pathname&&url.hash&&window.nafsUI?.navigate){event.preventDefault();dialog.close();window.nafsUI.navigate(url.hash,{refresh:true});return;}}
  dialog.close();
 });
 dialog.addEventListener('keydown',event=>{
  if(event.isComposing||event.keyCode===229)return;
  const links=[...results.querySelectorAll('[data-journey-result]')];
  if(event.key==='Enter'&&event.target===input&&input.value.trim()&&links.length){event.preventDefault();links[0].click();return;}
  if(!['ArrowDown','ArrowUp'].includes(event.key)||!links.length)return;
  if(event.target.tagName==='SELECT')return;
  event.preventDefault();const current=links.indexOf(document.activeElement),next=current===-1?(event.key==='ArrowDown'?0:links.length-1):(current+(event.key==='ArrowDown'?1:-1)+links.length)%links.length;links[next].focus();
 });
 function installButton(){
  const student=studentRoute(location.pathname,location.hash);let button=document.querySelector('[data-open-journey-search]');
  const original=document.getElementById('studioSearchButton');
  if(original){original.setAttribute('aria-controls','nafsJourneySearch');original.setAttribute('aria-haspopup','dialog');original.setAttribute('aria-label','ابحث في المهارات والأسئلة والأنشطة والملفات والفيديو');original.hidden=student;return;}
  if(!button){const nav=document.querySelector('.easy-top nav,.top nav,.teacher-dropdown')||document.querySelector('header nav');if(!nav)return;nav.classList.add('journey-nav-tools');button=document.createElement('button');button.type='button';button.className='journey-search-trigger';button.dataset.openJourneySearch='';button.textContent='بحث في المنصة';button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-controls','nafsJourneySearch');nav.append(button);}
  button.hidden=student;
 }
 function dedupeResultActions(){
  const primary=document.querySelector('#learningArea .result-hero .result-actions [data-do="new-round"]');
  // A full-score result already offers this same action in its main result
  // block. Keep the review-section action whenever the main action is review.
  for(const secondary of document.querySelectorAll('#learningArea .answers-review .learn-section-heading [data-do="new-round"]')){
   if(primary){secondary.setAttribute('data-journey-duplicate','new-round');secondary.hidden=true;if(document.activeElement===secondary)primary.focus({preventScroll:true});}
   else if(secondary.getAttribute('data-journey-duplicate')==='new-round'){secondary.hidden=false;secondary.removeAttribute('data-journey-duplicate');}
  }
 }
 function guide(){
  scheduled=0;installButton();dedupeResultActions();
  if(pendingResultRoute!==location.hash)pendingResultRoute=null;
  const preview=document.getElementById('easy-preview'),form=document.getElementById('easy-form-panel'),link=document.getElementById('easy-link-result');
  let model=pageGuide({pathname:location.pathname,hash:location.hash,previewVisible:!!preview&&!preview.hidden,formVisible:!!form&&!form.hidden,linkVisible:!!link&&!link.hidden}),stages=[];
  if((location.pathname==='/'||location.pathname==='/index.html')&&location.hash.startsWith('#improvement/')){
   const steps=[...document.querySelectorAll('.improve-steps>.improve-step')],followup=document.querySelector('.improve-followup');
   stages=[['review-skill-learn','الشرح والتدريب',steps[0]],['review-skill-activity','النشاط',steps[1]],['review-skill-check','التقويم والنتيجة',steps[2]],['review-skill-remeasurement','إعادة القياس',steps[3]],['review-skill-followup','متابعة التطبيق',followup]].filter(row=>row[2]).map(([id,label,element])=>{if(!element.id)element.id=id;return{id:element.id,label};});
   if(pendingResultRoute&&steps[2]){
    const action=steps[2].querySelector('[data-skill-recommended-action]');
    if(action){
     pendingResultRoute=null;
     skillPositions.set(location.hash,stages.findIndex(stage=>stage.id===steps[2].id));
     steps[2].scrollIntoView({block:'start',behavior:'instant'});
     action.focus({preventScroll:true});
    }
   }
   if(stages.length)model=skillStageGuide(stages,skillPositions.get(location.hash)||0);
  }
  const stamp=JSON.stringify({model,stages});let host=document.getElementById('nafsJourneyGuide');if(stamp===guideStamp&&(host||!model))return;guideStamp=stamp;
  if(!model){host?.remove();return;}
  // A small context strip complements the published quick form and existing
  // progress indicators; it never replaces a page or creates an assignment.
  if(!host){const main=document.querySelector('main,article');if(!main)return;host=document.createElement('nav');host.id='nafsJourneyGuide';host.className='journey-page-guide';host.setAttribute('aria-label','موضعك والخطوة التالية');main.prepend(host);}
  const target=model.href.startsWith('#')?document.getElementById(model.href.slice(1)):null;
  host.innerHTML='<div><span>'+esc(model.contextLabel||'أنت هنا')+'</span><strong>'+esc(model.current)+'</strong><p>'+esc(model.next)+'</p></div>'+(!stages.length&&(!model.href.startsWith('#')||target)?'<a href="'+esc(model.href)+'" data-journey-guide-link>'+esc(model.label)+' <span aria-hidden="true">←</span></a>':'')+(stages.length?'<div class="journey-skill-stages" role="group" aria-label="خطوات خطة المهارة">'+stages.map((stage,index)=>'<button type="button" data-journey-skill-stage="'+index+'" data-journey-skill-target="'+esc(stage.id)+'"'+(index===model.selected?' aria-current="step"':'')+'>'+num(index+1)+' '+esc(stage.label)+'</button>').join('')+'</div>':'');
 }
 function schedule(){if(!scheduled)scheduled=requestAnimationFrame(guide);}
 document.addEventListener('click',event=>{
  const skillLink=event.target.closest('a[data-improvement-route]');
  if(skillLink&&!event.defaultPrevented&&event.button===0&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey){
   pendingResultRoute=skillLink.hasAttribute('data-improve-review-result')?skillLink.getAttribute('href'):null;
  }
  const button=event.target.closest('#studioSearchButton,[data-open-journey-search]');if(button){event.preventDefault();event.stopImmediatePropagation();open(button);return;}
  const stageButton=event.target.closest('[data-journey-skill-stage]');if(stageButton){const target=document.getElementById(stageButton.dataset.journeySkillTarget);if(!target)return;event.preventDefault();skillPositions.set(location.hash,Number(stageButton.dataset.journeySkillStage));guide();target.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});const heading=target.querySelector('h2,h3')||target;heading.setAttribute('tabindex','-1');heading.focus({preventScroll:true});return;}
  const link=event.target.closest('[data-journey-guide-link]');if(!link||!link.getAttribute('href')?.startsWith('#'))return;
  const target=document.getElementById(link.getAttribute('href').slice(1));if(!target)return;event.preventDefault();const stage=[...document.querySelectorAll('[data-journey-skill-target]')].find(button=>button.dataset.journeySkillTarget===target.id);if(stage){skillPositions.set(location.hash,Number(stage.dataset.journeySkillStage));guide();}target.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});const field=target.querySelector('input,select,button,h1,h2')||target;if(!field.matches('input,select,button,a'))field.setAttribute('tabindex','-1');field.focus({preventScroll:true});
 },true);
 window.addEventListener('keydown',event=>{if(studentRoute(location.pathname,location.hash)||event.isComposing||event.keyCode===229)return;const editing=/INPUT|TEXTAREA|SELECT/.test(event.target.tagName)||event.target.isContentEditable;if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'||event.key==='/'&&!editing&&!document.querySelector('dialog[open]')){event.preventDefault();event.stopImmediatePropagation();open(document.getElementById('studioSearchButton')||document.querySelector('[data-open-journey-search]'));}},true);
 for(const name of ['hashchange','popstate','nafs-navigation','nafs-learning-hydrated'])window.addEventListener(name,schedule);
 const observer=new MutationObserver(schedule);for(const element of document.querySelectorAll('#workspace,#learningArea,#easy-preview,#easy-form-panel,#easy-link-result'))observer.observe(element,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
 guide();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
