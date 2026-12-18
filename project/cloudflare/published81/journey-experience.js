(function journeyExperience() {
 'use strict';
 if (typeof window === 'undefined' || window.NafsJourneyExperience) return;
 const GRADES = {g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'};
 const SUBJECTS = {math:'الرياضيات',reading:'القراءة',science:'العلوم'};
 const validPath = (grade, subject) => Object.hasOwn(GRADES, grade) && Object.hasOwn(SUBJECTS, subject) && !(grade === 'g3' && subject === 'science');
 const normalize = value => String(value || '').normalize('NFKD').replace(/[\u064b-\u065f\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^\p{L}\p{N}]+/gu,' ').toLowerCase().trim();
 const matches = (value, query) => normalize(query).split(/\s+/).filter(Boolean).every(word => normalize(value).includes(word));
 const number = value => Number(value).toLocaleString('ar-SA-u-nu-arab');
 const skillRoute = (grade, subject) => validPath(grade, subject) ? '#improvement/' + grade + '/' + subject : null;
 const guides = {
  student: [
   ['اختر صفّك ومادتك','من الرئيسية، اختر «تعلّم مهارة» وحدد الصف والمادة، ثم افتح المهارة التي تريدها.','home','اختر مسارك'],
   ['افهم الفكرة وطبّقها','ابدأ بمثال محلول وتدريب موجّه للمهارة، ثم طبّق في المختبر التفاعلي المرتبط بها.','improvement','تصفّح المهارات والدروس'],
   ['اختبر فهمك بعد التدريب','أكمل التحقّق المستقل للمهارة أو انتقل إلى محاكي الاختبار لقياس مستواك العام في المادة.','improvement','اختر مهارة وتدرّب'],
   ['راجع نتيجتك وخطوتك التالية','افتح «تقدّمي» للرجوع إلى محاولاتك والمهارات التي تحتاج مراجعة مركّزة.','progress','افتح تقدّمي'],
  ],
  teacher: [
   ['جهّز اختبارك','حدد الصف والمادة وعدد الأسئلة، ثم جهّز النموذج. يمكنك تعديل اختياراتك قبل المشاركة.','/create-test','إنشاء اختبار'],
   ['عاين النموذج والورقة','جرّب الحل، وافتح تبويب الورقة والطباعة، ثم احفظ المسودة. مفتاح الإجابة داخل أدوات المعلم.','/create-test','معاينة وإعداد النموذج'],
   ['شارك رابط الطلاب','من أدوات المعلم، أكمل بيانات المعلم إذا طُلبت ثم أنشئ رابط التكليف. أرسله إلى طلابك ليجيبوا ويسلّموا.','/classroom','لوحة المعلم والتكليفات'],
   ['تابع النتائج وحدّد الدعم','من لوحة المعلم، افتح التكليف وراجع الإجابات، ثم جهّز الدعم أو الإثراء وإعادة القياس المناسبة.','/classroom','متابعة التكليفات'],
  ],
 };
 const api = {version:'journey-experience-v2',validPath,normalize,matches,skillRoute,guides};
 window.NafsJourneyExperience = api;
 if (typeof document === 'undefined') return;
 const visible = element => Boolean(element && !element.hidden && element.getClientRects().length);
 function context() {
  const home = document.getElementById('easy-home');
  const grade = document.getElementById('nafs-quick-grade'), subject = document.getElementById('nafs-quick-subject');
  if (visible(home) && grade && subject && validPath(grade.value, subject.value)) return {grade:grade.value,subject:subject.value};
  const formGrade = document.getElementById('easy-grade'), formSubject = document.getElementById('easy-subject');
  if (visible(document.getElementById('easy-form-panel')) && formGrade && formSubject && validPath(formGrade.value, formSubject.value)) return {grade:formGrade.value,subject:formSubject.value};
  const current = window.nafsLearning?.context?.();
  return validPath(current?.grade, current?.subject) ? {grade:current.grade,subject:current.subject} : {};
 }
 api.context = context;
 function navigate(hash) {
  if (window.nafsUI?.navigate) window.nafsUI.navigate(hash,{refresh:true});
  else location.hash = hash;
 }
 function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
 }
 function mountHome() {
  const form = document.getElementById('nafs-quick-form');
  if (!form || form.dataset.journeyExperience) return;
  const grade = form.elements.grade, subject = form.elements.subject, count = form.elements.count;
  const heading = document.getElementById('nafs-quick-title'), submit = form.querySelector('button[type="submit"]');
  if (!grade || !subject || !count || !heading || !submit) return;
  form.dataset.journeyExperience = 'v1';
  // One selector serves both journeys. The teacher's original form action and
  // controls stay intact; choosing a student path never submits a teacher form.
  const picker = element('div','journey-role-picker');
  picker.setAttribute('role','group');picker.setAttribute('aria-label','ماذا تريد أن تفعل؟');
  const roles = [['student','تعلّم مهارة'],['teacher','جهّز اختبارًا']];
  const controls = roles.map(([id,label]) => {
   const button = element('button','',label);button.type = 'button';button.dataset.journeyRole = id;
   picker.append(button);return button;
  });
  form.prepend(picker);
  const student = element('div','journey-student-actions');student.id = 'journeyStudentActions';
  const start = element('a','nafs-start-button','اختر مهارتك وابدأ الدرس');start.dataset.journeyStart = 'skill';
  const quickBtn = element('button','journey-secondary-action journey-quick-practice','جولة محاكاة سريعة (٥ أسئلة)');quickBtn.type = 'button';quickBtn.dataset.journeyQuick = 'practice';
  const resumeBtn = element('button','journey-secondary-action journey-resume-round','استأنف جولتك المحفوظة');resumeBtn.type = 'button';resumeBtn.dataset.journeyQuick = 'resume';resumeBtn.hidden = true;
  const games = element('a','journey-secondary-action','المختبرات والألعاب التفاعلية');games.href = '#games';games.dataset.journeyStart = 'activity';
  const status = element('p','journey-home-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  student.append(start,quickBtn,resumeBtn,games,status);submit.before(student);
  const countLabel = count.closest('label'), note = form.querySelector('.nafs-form-note');
  let mode = 'student';
  function hasSavedRound() {
   try {
    const scopedKey = window.nafsSession?.storageKey?.('nafs-learning-v2') || 'nafs-learning-v2:guest';
    for (const k of [scopedKey, 'nafs-learning-v2']) {
     const raw = window.localStorage?.getItem?.(k);
     if (!raw) continue;
     const parsed = JSON.parse(raw);
     const active = parsed?.active;
     const list = active?.ids || active?.questions;
     if (active && active.finished !== true && Array.isArray(list) && list.length > 0) return true;
    }
    return false;
   } catch { return false; }
  }
  function update() {
   const path = skillRoute(grade.value,subject.value);
   start.href = path || '#improvement';
   start.setAttribute('aria-label',path ? 'اختر مهارة في '+GRADES[grade.value]+' · '+SUBJECTS[subject.value] : 'اختر مهارتك');
   resumeBtn.hidden = !hasSavedRound();
   if (!path) status.textContent = 'اختر صفًا ومادة متاحين لبدء التعلّم.';
   else status.textContent = '';
  }
  function setMode(next) {
   if (!roles.some(([id]) => id === next)) return;
   mode = next;form.dataset.journeyMode = mode;
   controls.forEach(button => button.setAttribute('aria-pressed',String(button.dataset.journeyRole === mode)));
   student.hidden = mode !== 'student';submit.hidden = mode === 'student';
   if (countLabel) countLabel.hidden = mode === 'student';
   heading.textContent = mode === 'student' ? 'ابدأ من مهارة واحدة' : 'جهّز اختبارك';
   const tag = form.querySelector('.nafs-tag');if(tag)tag.hidden = mode === 'student';
   if (note) note.textContent = mode === 'student' ? 'اختر الصف والمادة، ثم ابحث عن المهارة. الشرح والنشاط وإعادة القياس في مسار واحد.' : 'تظهر المعاينة أولًا. رابط الطلاب يُنشأ من أدوات المعلم.';
   update();
  }
  function startPath(kind) {
   update();const path = skillRoute(grade.value,subject.value);if(!path){
    const pill = form.querySelector('.nx-pill-group[data-pill-kind="grade"] button.nx-pill:not(:disabled)');
    if (pill) pill.focus(); else grade.focus();
    return;
   }
   const choose = window.nafsLearning?.setSelection;
   if (kind === 'activity' && typeof choose !== 'function') {status.textContent = 'جارٍ تجهيز الأنشطة. أعد المحاولة بعد لحظات.';return;}
   if (typeof choose === 'function') choose(grade.value,subject.value);
   navigate(kind === 'activity' ? '#games' : path);
  }
  controls.forEach(button => button.addEventListener('click',() => setMode(button.dataset.journeyRole)));
  api.setHomeMode=setMode;
  for (const link of [start,games]) link.addEventListener('click',event => {event.preventDefault();event.stopPropagation();startPath(link.dataset.journeyStart);});
  quickBtn.addEventListener('click',() => {
   update();const path = skillRoute(grade.value,subject.value);
   if(!path){const pill = form.querySelector('.nx-pill-group[data-pill-kind="grade"] button.nx-pill:not(:disabled)');if(pill)pill.focus();else grade.focus();return;}
   window.nafsLearning?.setSelection?.(grade.value,subject.value);
   if(typeof window.nafsLearning?.startQuick === 'function')window.nafsLearning.startQuick();
   else navigate('#practice');
  });
  resumeBtn.addEventListener('click',() => {
   if (typeof window.nafsLearning?.resumeRound === 'function') window.nafsLearning.resumeRound();
   else navigate('#practice');
  });
  form.addEventListener('submit',event => {if(mode === 'student'){event.preventDefault();event.stopImmediatePropagation();startPath('skill');}},true);
  let syncing=false;
  function syncSelection() {
   if(mode!=='student'||syncing)return;
   const selected=window.nafsLearning?.context?.();
   if(!validPath(selected?.grade,selected?.subject)||!visible(document.getElementById('easy-home')))return;
   syncing=true;
   if(grade.value!==selected.grade){grade.value=selected.grade;grade.dispatchEvent(new Event('change',{bubbles:true}));}
   subject.value=selected.subject;update();syncing=false;
  }
  api.syncHomeSelection=syncSelection;
  const home=document.getElementById('easy-home');
  if(home)new MutationObserver(syncSelection).observe(home,{attributes:true,attributeFilter:['hidden','style','class']});
  form.addEventListener('change',()=>{
   update();
   if(!syncing&&mode==='student'&&validPath(grade.value,subject.value))window.nafsLearning?.setSelection?.(grade.value,subject.value);
  });
  for(const name of ['hashchange','nafs-navigation','nafs-learning-hydrated','nafs-state-change'])window.addEventListener(name,()=>requestAnimationFrame(syncSelection));
  // The shared form now owns the student entry. Remove the older duplicate
  // that used a saved/default course instead of the visible selection.
  const oldLink = document.querySelector('#easy-home .review-home-paths a[href="#improvement"]');
   if(oldLink){oldLink.remove();}
  setMode(mode);syncSelection();
 }
 function updateOnboarding() {
  const dialog = document.getElementById('gettingStartedDialog');
  if (!dialog || dialog.dataset.journeyExperience) return;
  dialog.dataset.journeyExperience = 'v1';
  for (const [role,rows] of Object.entries(guides)) {
   const panel = document.getElementById(role === 'student' ? 'guideStudent' : 'guideTeacher');
   const steps = panel?.querySelector('.guide-steps');if(!steps)continue;
   steps.replaceChildren();
   rows.forEach(([title,description,route,label],index)=>{
    const li = element('li'), counter = element('span','guide-step-number',number(index+1)), copy = element('div');
    const heading = element('h3','',title), paragraph = element('p','',description);
    let action;
    if(route.startsWith('/')){action=element('a','journey-guide-action',label);action.href=route;}
    else {
     action=element('button','',label);action.type='button';action.dataset.guideRoute=route;
     action.addEventListener('click',()=>{
      if(route==='home')api.setHomeMode?.('student');
      const selected=context();
      if(route==='improvement'&&validPath(selected.grade,selected.subject))window.nafsLearning?.setSelection?.(selected.grade,selected.subject);
     });
    }
    copy.append(heading,paragraph,action);li.append(counter,copy);steps.append(li);
   });
   const tip = panel.querySelector('.guide-tip p');
   if(tip && role === 'teacher')tip.textContent='التكليفات المرسلة عبر رابط الطلاب تظهر في لوحة المعلم. أمّا التدريب الشخصي فيُعرض في متابعة صاحبه.';
  }
 }
 const skillSearchState = new Map();
 function mountSkillSearch() {
  if(!/^#improvement(?:\/(?:g3|g6|g9)\/(?:math|reading|science))?$/.test(location.hash))return;
  const list = document.querySelector('#learningArea .improve-list');
  if(!list || list.dataset.journeySearch)return;
  const cards = [...list.querySelectorAll('.improve-card')];if(!cards.length)return;
  list.dataset.journeySearch='v1';list.id='journeySkillList';
  const current=window.nafsLearning?.context?.(),key=validPath(current?.grade,current?.subject)?current.grade+':'+current.subject:location.hash;
  const state=skillSearchState.get(key)||{query:'',limit:12};skillSearchState.set(key,state);
  const toolbar=element('div','journey-skill-search'),label=element('label','', 'ابحث عن مهارة');
  const input=element('input');input.id='journeySkillSearch';input.type='search';input.autocomplete='off';input.placeholder='مثل: الكسور، الفكرة الرئيسة…';input.value=state.query;
  input.setAttribute('aria-controls','journeySkillList');label.htmlFor=input.id;
  const status=element('p','journey-skill-count');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const reset=element('button','journey-secondary-action','مسح البحث');reset.type='button';
  toolbar.append(label,input,reset,status);list.before(toolbar);
  const empty=element('div','journey-skill-empty');empty.hidden=true;
  empty.append(element('p','','لا توجد مهارة تطابق هذا البحث في التصفية الحالية. جرّب كلمة أقصر أو غيّر التصفية.'));
  const more=element('button','button light journey-skill-more','عرض المزيد من المهارات');more.type='button';
  list.after(empty,more);
  const text=cards.map(card=>[card.querySelector('h2')?.textContent,card.querySelector('.subject-tag')?.textContent].filter(Boolean).join(' '));
  let lastVisible=0;
  function apply() {
   let total=0,shown=0;
   cards.forEach((card,index)=>{const match=matches(text[index],state.query);if(match)total++;const show=match&&shown<state.limit;if(show)shown++;if(card.hidden===show)card.hidden=!show;});
   status.textContent=(state.query?'نتائج البحث المعروضة: ':'المهارات المعروضة: ')+number(shown)+' من '+number(total);
   reset.hidden=!state.query;empty.hidden=total!==0;more.hidden=shown>=total;lastVisible=shown;
  }
  input.addEventListener('input',()=>{state.query=input.value;state.limit=12;apply();});
  reset.addEventListener('click',()=>{state.query='';state.limit=12;input.value='';apply();input.focus();});
  more.addEventListener('click',()=>{const before=lastVisible;state.limit+=12;apply();cards.filter(card=>!card.hidden)[before]?.querySelector('a,button')?.focus();});
  apply();
 }
 // Keep the actual controls and their listeners. Secondary explanations and
 // printing tools should not push the first learning action below the fold.
 const disclosureState=new Map();let printOpenDetails=null,disclosureFocus=null;
 document.addEventListener('focusin',event=>{if(disclosureFocus&&event.target!==disclosureFocus.node)disclosureFocus=null;},true);
 document.addEventListener('pointerdown',event=>{if(disclosureFocus&&!disclosureFocus.node.contains(event.target))disclosureFocus=null;},true);
 function disclosure(label,kind) {
  const route=location.hash,key=route+'|'+kind,details=element('details','journey-disclosure '+kind),summary=element('summary','',label);
  details.dataset.journeyDisclosure=kind;
  details.append(summary);details.open=disclosureState.get(key)===true;
  summary.addEventListener('focus',()=>{disclosureFocus={route,kind,node:summary};});
  summary.addEventListener('blur',()=>{if(disclosureFocus?.node===summary&&summary.isConnected)disclosureFocus=null;});
  details.addEventListener('toggle',()=>{
   if(printOpenDetails)return;
   disclosureState.delete(key);disclosureState.set(key,details.open);
   if(disclosureState.size>80)disclosureState.delete(disclosureState.keys().next().value);
  });
  return details;
 }
 function restoreDisclosureFocus(area) {
  const prior=disclosureFocus;if(!prior)return;
  if(prior.route!==location.hash){disclosureFocus=null;return;}
  if(prior.node.isConnected)return;
  disclosureFocus=null;
  // A removed summary leaves focus on the body until the observer rebuilds
  // these controls. Recover only that gap; any new focus or pointer intent wins.
  const active=document.activeElement;
  if(!visible(area)||document.hasFocus?.()===false||active&&active!==document.body&&active!==document.documentElement)return;
  const details=[...area.querySelectorAll('.journey-disclosure')].find(node=>node.dataset.journeyDisclosure===prior.kind);
  details?.querySelector('summary')?.focus({preventScroll:true});
 }
 function simplifySkillLayout() {
  if(!/^#improvement(?:\/|$)/.test(location.hash)){disclosureFocus=null;return;}
  const area=document.getElementById('learningArea');if(!area)return;
  const wrap=(node,label,kind)=>{
   if(!node||node.closest('.journey-disclosure'))return;
   const details=disclosure(label,kind);node.before(details);details.append(node);
  };
  wrap(area.querySelector('.skill-export-entry'),'أوراق المهارات والطباعة','journey-optional-tools');
  wrap(area.querySelector('.improve-evidence'),'لماذا هذه الخطوة؟','journey-evidence-details');
  const heading=area.querySelector('.learn-heading');
  if(heading&&!heading.dataset.journeyTools){
   const controls=[...heading.children].filter(node=>node.tagName==='BUTTON');
   if(controls.length){
    const details=disclosure('الورقة والخطة والطباعة','journey-optional-tools journey-heading-tools'),actions=element('div','journey-print-actions');
    actions.append(...controls);details.append(actions);heading.append(details);
   }
   heading.dataset.journeyTools='v1';
  }
  restoreDisclosureFocus(area);
 }
 api.mountHome=mountHome;api.updateOnboarding=updateOnboarding;api.mountSkillSearch=mountSkillSearch;api.simplifySkillLayout=simplifySkillLayout;
 function boot() {
  mountHome();updateOnboarding();mountSkillSearch();simplifySkillLayout();
  let scheduled=false;
  const schedule=()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;mountSkillSearch();simplifySkillLayout();});};
  const area=document.getElementById('learningArea');if(area)new MutationObserver(schedule).observe(area,{childList:true,subtree:true});
  for(const name of ['hashchange','nafs-navigation','nafs-learning-hydrated'])window.addEventListener(name,schedule);
  window.addEventListener('beforeprint',()=>{
   printOpenDetails=[...document.querySelectorAll('.journey-evidence-details')].filter(node=>!node.open);
   for(const node of printOpenDetails)node.open=true;
  });
  window.addEventListener('afterprint',()=>{
   const opened=printOpenDetails||[];for(const node of opened)node.open=false;printOpenDetails=null;
  });
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
