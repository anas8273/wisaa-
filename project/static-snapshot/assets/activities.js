'use strict';
(() => {
 const area=$('#learningArea'),KEY=window.nafsSession?.storageKey('nafs-games-v1')||'nafs-games-v1:guest',core=window.NafsActivityCore;
 const templates={quiz:{title:'تحدّي الأسئلة',short:'تحدّي الأسئلة',icon:'test',help:'اختر الإجابة. سيظهر شرحها بعد التحقق.'},boxes:{title:'صناديق الأسئلة',short:'صناديق الأسئلة',icon:'grid',help:'افتح صندوقًا، وأجب عن سؤاله، ثم انتقل إلى صندوق آخر.'},cards:{title:'بطاقات المراجعة',short:'بطاقات المراجعة',icon:'book',help:'فكّر في الإجابة، ثم اقلب البطاقة لتراجع الشرح. هذه مراجعة بلا درجات.'},match:{title:'المطابقة',short:'المطابقة',icon:'bookmark',help:'اختر بطاقة من اليمين، ثم البطاقة التي تناسبها من اليسار.'},order:{title:'ترتيب الخطوات',short:'ترتيب الخطوات',icon:'calendar',help:'انقل الخطوات بالسهمين أو اسحبها حتى يكتمل التسلسل.'},error:{title:'اكتشف الخطأ',short:'اكتشف الخطأ',icon:'target',help:'حدّد العبارة غير الدقيقة، ثم تحقّق من التصحيح.'},evidence:{title:'الدليل من النص',short:'الدليل من النص',icon:'book',help:'اقرأ النص، ثم اختر الجملة التي تثبت الادعاء مباشرة.'},number:{title:'مختبر الأعداد',short:'مختبر الأعداد',icon:'math',help:'غيّر النموذج، ولاحظ ما يحدث، ثم تحقّق من إجابتك.'}};
 let catalogData=null,packs=null,failed=false,templateFilter='all',search='',weekFilter='all',resourceFilter=null,sheetKey=false,dragIndex=null;
 let catalogContextExpanded=false,catalogFiltersExpanded=false;
 area.addEventListener('toggle',event=>{
  if(!event.target.isConnected)return;
  if(event.target.id==='studioPath'&&event.target.tagName==='DETAILS')catalogContextExpanded=event.target.open;
  if(event.target.id==='catalogAdvancedFilters')catalogFiltersExpanded=event.target.open;
 },true);
 let state={version:1,history:[],active:null,drafts:{},printQueue:[]};
 try{const raw=JSON.parse(localStorage.getItem(KEY)||'null');if(raw?.version===1&&Array.isArray(raw.history))state={...raw,drafts:raw.drafts&&typeof raw.drafts==='object'?raw.drafts:{},printQueue:Array.isArray(raw.printQueue)?raw.printQueue:[]};}catch{}
 let activityBaseline=JSON.parse(JSON.stringify(state));
 const ctx=()=>window.nafsLearning?.context();
 const num=s=>window.nafsLearning.numberSpan(s);
 const bagKey=q=>[q.unitId,q.mode,q.seed||''].join(':');
 function mergeList(base,local,remote,key){
  const before=new Set(base.map(key)),current=new Set(local.map(key)),removed=new Set(base.filter(row=>!current.has(key(row))).map(key));
  const rows=new Map(remote.filter(row=>!removed.has(key(row))).map(row=>[key(row),row]));
  for(const row of local)if(!before.has(key(row)))rows.set(key(row),row);
  return [...rows.values()];
 }
 function mergeActivities(raw,{keepBoard=false,baseline=activityBaseline,current=state}={}){
  const remote={...raw,drafts:raw.drafts&&typeof raw.drafts==='object'?raw.drafts:{},printQueue:Array.isArray(raw.printQueue)?raw.printQueue:[]};
  const history=mergeList(baseline.history,current.history,remote.history,h=>h.id).filter(historyValid).sort((a,b)=>a.time-b.time).slice(-60);
  const printQueue=mergeList(baseline.printQueue||[],current.printQueue||[],remote.printQueue,bagKey).slice(0,12);
  const drafts={...remote.drafts},base=baseline.drafts||{},local=current.drafts||{};
  for(const key of new Set([...Object.keys(base),...Object.keys(local)]))if(JSON.stringify(base[key])!==JSON.stringify(local[key])){if(local[key])drafts[key]=local[key];else delete drafts[key];}
  const changed=JSON.stringify(current.active)!==JSON.stringify(baseline.active);
  const active=keepBoard||changed?current.active:remote.active;
  // The other tab's distinct board remains resumable; never replace the board
  // that is accepting a response in this tab.
  if(active&&validActive(remote.active)&&(remote.active.unitId!==active.unitId||remote.active.mode!==active.mode)){
   const key=remote.active.unitId+':'+remote.active.mode;drafts[key]=newestValidRound(remote.active,drafts[key]);
  }
  const boundedDrafts=Object.fromEntries(Object.entries(drafts).filter(([,a])=>validActive(a)).sort((a,b)=>roundTime(b[1])-roundTime(a[1])).slice(0,8));
  return {version:1,history,active,drafts:boundedDrafts,printQueue};
 }
 const copyActivity=value=>JSON.parse(JSON.stringify(value));
 const activityStore=window.NafsStateStore.create({
  key:KEY,normalize:raw=>raw?.version===1&&Array.isArray(raw.history)?raw:null,
  merge:(base,local,remote)=>mergeActivities(remote,{baseline:base,current:local,keepBoard:local.active!=null}),
  onCommit(durable){if(JSON.stringify(durable.active)===JSON.stringify(state.active))durable.active=state.active;state=durable;activityBaseline=copyActivity(state);window.dispatchEvent(new Event('nafs-state-change'));updateCounts();},
  onError(reason){toast(reason==='queue-full'?'توقّف الحفظ التلقائي مؤقتًا. صدّر متابعة هذه الجلسة قبل إغلاق الصفحة، ثم استعدها عند توفر الحفظ.':'تعذّر الحفظ على الجهاز. يمكنك تصدير المتابعة.');},
 });
 const save=({replace=false}={})=>{
  const entries=Object.entries(state.drafts||{}).filter(([,a])=>a&&typeof a==='object').sort((a,b)=>(b[1].updated||b[1].started)-(a[1].updated||a[1].started));state.drafts=Object.fromEntries(entries.slice(0,8));if(state.active)state.active.updated=Date.now();
  const operation={base:copyActivity(activityBaseline),local:copyActivity(state),replace};activityBaseline=copyActivity(state);
  return activityStore.write(operation);
 };
 const units=()=>[...(catalogData?.activities||[]),...(ctx()?.bank?.activityUnits||[])];
 let activitiesAnnounced=false;function announceActivities(){if(!activitiesAnnounced&&catalogData&&ctx()?.bank){activitiesAnnounced=true;window.dispatchEvent(new Event('nafs-activities-ready'));}}
 window.addEventListener('nafs-learning-hydrated',announceActivities);
 const questionCount=n=>n===1?'سؤال واحد':n===2?'سؤالان':ar(n)+(n<=10?' أسئلة':' سؤالًا');
 const activityCount=n=>n===1?'نشاط واحد':n===2?'نشاطان':ar(n)+(n>=3&&n<=10?' أنشطة':' نشاطًا');
 const unitById=id=>units().find(u=>u.id===id);
 const questions=u=>(u.questionIds||[]).map(id=>window.nafsLearning.questionById(id)).filter(Boolean);
 const pack=u=>{const key={match:'matches',order:'orders',error:'errors',evidence:'evidence'}[u.kind];return packs?.[key]?.find(p=>(p.id||p.passage)===u.packId);};
 const sentences=p=>p.body.match(/[^.؟!?]+[.؟!?]?/g)?.map(s=>s.trim()).filter(Boolean)||[];
 const passage=u=>ctx()?.bank?.passages[u.passage];
 const modeFor=u=>u.modes.includes(templateFilter)?templateFilter:u.modes[0];
 const roundTime=a=>Number.isFinite(a.updated)?a.updated:a.started;
 const savedRound=(u,mode)=>newestValidRound(state.active?.unitId===u.id&&state.active.mode===mode?state.active:null,state.drafts?.[u.id+':'+mode]);
 const liveRoute=()=>{const [path,query='']=location.hash.split('?'),m=path.match(/^#activity\/([a-z0-9-]+)(?:\/([a-z]+))?$/);if(!m)return null;const params=new URLSearchParams(query);return {id:m[1],mode:m[2],from:params.get('from'),seed:params.get('n')};};
 const currentMode=u=>{const r=liveRoute();return r?.id===u.id?(r.mode==='worksheet'?(u.modes.includes(r.from)?r.from:u.modes[0]):r.mode):modeFor(u);};
 const numberState=u=>{const r=liveRoute(),seed=r?.id===u.id?r.seed:null;return core.fromSeed(u.grade,seed)||(state.active?.unitId===u.id&&state.active.mode==='number'?state.active:state.drafts?.[u.id+':number'])||defaultNumber(u.grade);};
 const activityUrl=(u,mode=currentMode(u),model=u.kind==='number'?numberState(u):null)=>{const base=new URL('/',location.href).href;const hash='#activity/'+u.id+'/'+(u.modes.includes(mode)?mode:u.modes[0]);const seed=model?core.toSeed(model):null;return base+hash+(seed?'?n='+encodeURIComponent(seed):'');};
 const qrHtml=(u,mode=currentMode(u),model=u.kind==='number'?numberState(u):null)=>{try{const qr=qrcode(0,'M');qr.addData(activityUrl(u,mode,model));qr.make();return '<div class="sheet-qr" role="img" aria-label="رمز العودة إلى نفس النشاط وطريقة اللعب">'+qr.createSvgTag({cellSize:2,margin:8,scalable:true})+'</div>';}catch{return '<small>استخدم رابط النشاط أسفل الورقة.</small>';}};
 function historyValid(h){return typeof h?.id==='string'&&Number.isFinite(h.time)&&['g3','g6','g9'].includes(h.grade)&&['math','reading','science'].includes(h.subject)&&Number.isInteger(h.attempts)&&h.attempts>=0&&typeof h.assisted==='boolean';}
 function validActive(a){
  if(!a||!unitById(a.unitId)||!templates[a.mode]||!Number.isFinite(a.started)||typeof a.done!=='boolean'||!Number.isInteger(a.attempts)||a.attempts<0)return false;
  const u=unitById(a.unitId);if(!u.modes.includes(a.mode)||a.grade!==u.grade||a.subject!==u.subject)return false;
  const expected=u.questionIds||[];if(!Array.isArray(a.ids)||a.ids.length!==expected.length||new Set(a.ids).size!==a.ids.length||!a.ids.every((id,i)=>id===expected[i]))return false;
  const length=['quiz','boxes'].includes(a.mode)||a.mode==='cards'&&u.kind==='bank'?a.ids.length:a.mode==='cards'?pairs(u).length:1;if(!Number.isInteger(a.index)||a.index<0||a.index>=length||!a.responses||typeof a.responses!=='object'||!a.orders||!Array.isArray(a.reviewed)||!Array.isArray(a.matched))return false;
  if(a.hints!==undefined&&(!a.hints||typeof a.hints!=='object'||Array.isArray(a.hints)||Object.entries(a.hints).some(([id,v])=>!a.ids.includes(id)||typeof v!=='boolean')))return false;
  if(typeof a.flipped!=='boolean'||typeof a.assisted!=='boolean'||typeof a.recorded!=='boolean'||typeof a.boxOpen!=='boolean')return false;
  for(const [id,r]of Object.entries(a.responses)){const q=window.nafsLearning.questionById(id);if(!a.ids.includes(id)||!q||!Number.isInteger(r?.choice)||r.choice<0||r.choice>=4||typeof r.locked!=='boolean')return false;}
  if(a.ids.some(id=>!a.orders[id]))return false;if(new Set(a.reviewed).size!==a.reviewed.length||a.reviewed.some(i=>!Number.isInteger(i)||i<0||i>=length)||new Set(a.matched).size!==a.matched.length)return false;
  for(const [id,order]of Object.entries(a.orders)){if(!a.ids.includes(id)||!Array.isArray(order)||order.length!==4||new Set(order).size!==4||!order.every(n=>Number.isInteger(n)&&n>=0&&n<4))return false;}
  if(a.mode==='match'){const n=pairs(u).length;if(!Array.isArray(a.right)||a.right.length!==n||new Set(a.right).size!==n||!a.right.every(i=>Number.isInteger(i)&&i>=0&&i<n)||!a.matched.every(i=>Number.isInteger(i)&&i>=0&&i<n)||(a.chosen!==null&&(!Number.isInteger(a.chosen)||a.chosen<0||a.chosen>=n)))return false;}
  if(a.mode==='order'){const n=pack(u).steps.length;if(!Array.isArray(a.order)||a.order.length!==n||new Set(a.order).size!==n||!a.order.every(i=>Number.isInteger(i)&&i>=0&&i<n))return false;}
  if(a.mode==='number'){if(a.model==='place'){if(u.grade!=='g3'||!Number.isInteger(a.target)||a.target<102||a.target>987||!Array.isArray(a.digits)||a.digits.length!==3||!a.digits.every(n=>Number.isInteger(n)&&n>=0&&n<=9))return false;}else if(a.model==='fraction'){if(u.grade!=='g6'||![3,4].includes(a.base)||a.den!==(a.base===4?8:12)||!Number.isInteger(a.num)||a.num<1||a.num>=a.base||!Array.isArray(a.cells)||new Set(a.cells).size!==a.cells.length||!a.cells.every(n=>Number.isInteger(n)&&n>=0&&n<a.den))return false;}else if(a.model==='equation'){if(u.grade!=='g9'||!Number.isInteger(a.a)||a.a<2||a.a>6||!Number.isInteger(a.b)||a.b<1||a.b>9||!Number.isInteger(a.x)||a.x< -5||a.x>7||a.c!==a.a*a.x+a.b||typeof a.value!=='string'||a.value.length>12||(a.value!==''&&!Number.isFinite(Number(a.value))))return false;}else return false;}
  if(a.mode==='error'||a.mode==='evidence'){const n=a.mode==='error'?pack(u).statements.length:sentences(passage(u)).length;if(a.chosen!==null&&(!Number.isInteger(a.chosen)||a.chosen<0||a.chosen>=n))return false;}
  return true;
 }
 function newestValidRound(current,draft){
  if(!validActive(current))return validActive(draft)?draft:null;
  if(!validActive(draft))return current;
  // Equal timestamps retain the currently open board; only a strictly newer
  // valid saved round supersedes it, and only when the user navigates.
  return roundTime(draft)>roundTime(current)?draft:current;
 }
 function archiveActive(){
  if(!validActive(state.active))return;
  const key=state.active.unitId+':'+state.active.mode;state.drafts??={};
  state.drafts[key]=newestValidRound(state.active,state.drafts[key]);
 }
 async function activityJSON(path){
  const controller=typeof AbortController==='function'?new AbortController():null;let timer;
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller?.abort();reject(Error('activity-resource-timeout'));},15000);});
  try{return await Promise.race([(async()=>{const r=await fetch(path,controller?{signal:controller.signal}:undefined);if(!r.ok)throw Error('activity-resource-unavailable');return r.json();})(),deadline]);}
  finally{clearTimeout(timer);}
 }
 const catalogPromise=Promise.all(['/activities.json?v=6','/games-data.json?v=6'].map(activityJSON)).then(([d,p])=>{catalogData=d;packs=p;announceActivities();state.history=(state.history||[]).filter(historyValid).slice(-60);activityBaseline=JSON.parse(JSON.stringify(state));if(['home','games','activity','progress','improvement'].includes(view)&&data)renderLearning();else if(view==='print'&&data)renderQueue();}).catch(()=>{failed=true;if(['home','games','activity'].includes(view))renderLearning();});
 function loading(){area.innerHTML=`<div class="welcome-empty"><h1>${failed?'تعذّر تحميل الأنشطة':'نجهّز أنشطتك…'}</h1>${failed?'<p>تحقق من الاتصال ثم أعد المحاولة. متابعتك محفوظة.</p><button class="button primary" data-activity-reload>إعادة المحاولة</button>':''}</div>`;}
 function art(u){
  if(u.kind==='number'&&u.grade==='g6')return '<div class="preview-fraction">'+Array.from({length:8},(_,i)=>`<i class="${i<3?'filled':''}"></i>`).join('')+'</div>';
  if(u.kind==='order')return '<div class="preview-order"><span>٢</span><span>٣</span><span>١</span></div>';
  if(u.kind==='match')return '<div class="preview-match"><i>س</i><b>↔</b><i>ص</i></div>';
  if(u.kind==='error')return '<div class="preview-errors"><i>✓</i><i>؟</i><i>✓</i></div>';
  if(u.subject==='reading')return `<div class="preview-reading">${icon('book')}<span>${esc(passage(u)?.title||u.title)}</span><i></i><i></i></div>`;
  if(u.kind==='number'&&u.grade==='g3')return '<div class="preview-place"><span>مئات<b>٣</b></span><span>عشرات<b>٥</b></span><span>آحاد<b>٤</b></span></div>';
  if(u.kind==='number'&&u.grade==='g9')return '<div class="preview-equation"><bdi dir="ltr">2x + 3 = 11</bdi></div>';
  if(u.kind==='bank'&&u.subject==='math'&&/كسور/.test(u.title))return '<div class="preview-fraction">'+Array.from({length:8},(_,i)=>`<i class="${i<3?'filled':''}"></i>`).join('')+'</div>';
  if(u.kind==='bank'&&u.subject==='math'&&/هندسة|قياس/.test(u.title))return '<div class="preview-geometry" aria-hidden="true"><svg viewBox="0 0 230 120"><path d="M15 100 L75 10 L135 100 Z" fill="#bce2cb" stroke="#4db27b" stroke-width="3"/><rect x="140" y="35" width="78" height="65" rx="7" fill="#fff" stroke="#77bd96" stroke-width="3"/></svg></div>';
  if(u.kind==='bank'&&u.subject==='math'&&/بيانات/.test(u.title))return '<div class="preview-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></div>';
  if(u.kind==='bank'&&u.subject==='math'&&/جبر/.test(u.title))return '<div class="preview-equation"><bdi dir="ltr">2x + 3 = 11</bdi></div>';
  if(u.subject==='science')return `<div class="preview-science">${icon('science')}<span>${esc(u.title)}</span></div>`;
  if(u.grade==='g9')return '<div class="preview-equation"><bdi dir="ltr">3 : 4 = 6 : ?</bdi></div>';
  if(u.grade==='g6')return '<div class="preview-equation"><bdi dir="ltr">0.5 = 1 / 2</bdi></div>';
  return '<div class="preview-math"><b>٣</b><span>+</span><i>٥</i><span>=</span><b>؟</b></div>';
 }
 function cardSkill(u){
  const skills=[...new Set(questions(u).map(q=>q.skill).filter(Boolean))];
  if(skills.length)return 'تدرّب على '+skills.slice(0,2).join('، ')+'.';
  const p=pack(u);
  if(u.kind==='evidence'&&p?.claim)return 'استخرج من النص دليلًا على: «'+p.claim+'»';
  if(p?.explanation)return p.explanation;
  if(u.kind==='error'&&p?.statements?.length)return 'راجع عبارات مثل: «'+p.statements[0]+'»';
  if(u.kind==='number')return {g3:'مثّل العدد بالمئات والعشرات والآحاد.',g6:'كوّن كسرًا مكافئًا بتلوين أجزاء النموذج.',g9:'وازن طرفي المعادلة، ثم تحقّق بالتعويض.'}[u.grade];
  return u.title;
 }
 function diverseActivities(rows){
  // Stable round-robin keeps each real activity once while showing different
  // interactions before a long run of question-bank units.
  const kinds=['match','order','bank','error','evidence','number'];
  const groups=kinds.map(kind=>rows.filter(u=>u.kind===kind)),result=[];
  while(groups.some(group=>group.length))for(const group of groups)if(group.length)result.push(group.shift());
  return result.concat(rows.filter(u=>!kinds.includes(u.kind)));
 }
 function card(u,selectedMode=modeFor(u)){
  const n=questions(u).length,done=state.history.some(h=>h.unitId===u.id),m=templates[selectedMode]?selectedMode:u.modes[0];
  const round=savedRound(u,m),restart=Boolean(round?.done),label=round&&!round.done?'أكمل النشاط':restart?'ابدأ من جديد':'ابدأ النشاط';
  const modes=new Set(u.modes).size,modeCount=modes===2?'طريقتان للتعلّم':ar(modes)+' طرق للتعلّم';
  return `<article class="activity-card ${u.subject}" data-studio-card><div class="activity-cover" aria-hidden="true">${art(u)}<span class="cover-label">${icon(templates[m].icon)}${templates[m].short}</span>${done?'<span class="studio-complete-badge">'+icon('check')+'</span>':''}</div><div class="activity-card-body"><span class="sr-only">${templates[m].title}</span><div class="activity-card-meta"><span>${n?questionCount(n):u.kind==='number'?'نماذج متجددة':'نشاط مهاري'}</span>${modes>1?`<span class="card-mode-count">${modeCount}</span>`:''}</div><h3>${esc(u.title)}</h3><p class="studio-card-description">${esc(cardSkill(u))}</p>${done?'<span class="activity-completion">'+icon('check')+'سبق إكماله</span>':''}<div class="activity-card-bottom"><button class="activity-start activity-card-open" data-activity-open="${u.id}" data-open-mode="${m}" ${restart?'data-open-restart="true"':''} aria-label="${label}: ${esc(u.title)}">${label} ${icon('arrow')}</button><button class="activity-print" data-activity-sheet="${u.id}" aria-label="ورقة نشاط ${esc(u.title)}">${icon('print')}ورقة العمل</button></div></div></article>`;
 }
 let catalogContext='';
 function syncCatalogContext(c){
  const next=c.grade+':'+c.subject;
  if(catalogContext&&catalogContext!==next){templateFilter='all';search='';resourceFilter=null;}
  catalogContext=next;
  const modes=units().filter(u=>u.grade===c.grade&&u.subject===c.subject).flatMap(u=>u.modes);
  if(templateFilter!=='all'&&!modes.includes(templateFilter))templateFilter='all';
 }
 function contextControls(compact=false){
  const fields=`<div class="journey-field"><span class="journey-label"><b>١</b>اختر صفّك</span>${window.nafsLearning.gradePicker()}</div><div class="journey-field"><span class="journey-label"><b>٢</b>اختر المادة</span>${window.nafsLearning.subjectPicker()}</div>`;
  if(!compact)return `<section class="journey-context" id="studioPath" aria-label="اختيار الصف والمادة"><div class="journey-context-intro"><span>مساحتك للتعلّم</span><h2>اختر مسارك.</h2></div>${fields}</section>`;
  const c=ctx();
  return `<details class="catalog-context" id="studioPath" ${catalogContextExpanded?'open':''}><summary class="catalog-context-summary"><span class="catalog-context-label">تتعلّم الآن</span><strong>${grades[c.grade]} · ${subjects[c.subject]}</strong><span class="catalog-context-edit">تغيير ${icon('chevron')}</span></summary><div class="journey-context catalog-context-panel">${fields}</div></details>`;
 }
 function home(){
  if(!catalogData||!ctx()?.bank)return loading();prepareState();const c=ctx();syncCatalogContext(c);
  const pool=units().filter(u=>u.grade===c.grade&&u.subject===c.subject),learn=window.nafsLearning.getState();
  const currentActive=[state.active,...Object.values(state.drafts||{})].filter(a=>a&&!a.done&&a.grade===c.grade&&a.subject===c.subject&&validActive(a)&&savedRound(unitById(a.unitId),a.mode)===a).sort((a,b)=>roundTime(b)-roundTime(a))[0]||null;
  const seen=new Set(state.history.map(h=>h.unitId));
  const recommended=currentActive?unitById(currentActive.unitId):pool.find(u=>u.kind==='bank'&&!seen.has(u.id))||pool.find(u=>!seen.has(u.id))||pool[0];
  const recommendedMode=currentActive?.mode||recommended?.modes[0];
  const qs=c.bank.questions.filter(q=>q.grade===c.grade&&q.subject===c.subject),attempted=qs.filter(q=>learn.answers[q.id]?.length).length;
  const completed=new Set(state.history.filter(h=>h.grade===c.grade&&h.subject===c.subject&&h.unitId).map(h=>h.unitId)).size;
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh'}).format(new Date());
  const dayDone=[...state.history,...learn.sessions].some(h=>h.grade===c.grade&&h.subject===c.subject&&new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh'}).format(new Date(h.time))===today);
  const extra=pool.filter(u=>u.id!==recommended?.id).sort((a,b)=>(seen.has(a.id)?1:0)-(seen.has(b.id)?1:0)).slice(0,3);
  const savedPractice=learn.active&&!learn.active.finished&&learn.active.grade===c.grade&&learn.active.subject===c.subject?`<div class="resume-item"><span class="resume-icon">${icon('test')}</span><div><b>جولة محفوظة</b><span>${grades[learn.active.grade]} · ${subjects[learn.active.subject]}</span></div><button class="button light" data-do="resume">متابعة الجولة ${icon('arrow')}</button></div>`:'';
  area.innerHTML=`<section class="home-launch${currentActive?' has-resume':''}" aria-labelledby="homeTitle">
    <div class="home-heading"><div class="home-intro-copy"><span class="page-eyebrow"><i></i>نافس · من الفهم إلى التطبيق</span><h1 id="homeTitle">تعلّم بثقة.<br><span>وتقدّم كل يوم.</span></h1><p class="home-intro-description">ابدأ بمهارة، جرّبها، واعرف خطوتك التالية.</p><p class="home-audience">للثالث والسادس الابتدائي والثالث المتوسط.</p>
      <ol class="home-learning-guide" aria-label="رحلة التعلّم" data-experience-art="learning-guide">
        <li data-route-node><span class="home-guide-icon">${icon('book')}</span><div><b>افهم</b><small>شرح وتلميح عند الحاجة</small></div></li>
        <li data-route-node><span class="home-guide-icon">${icon('game')}</span><div><b>جرّب</b><small>أنشطة تطبّق بها الفكرة</small></div></li>
        <li data-route-node><span class="home-guide-icon">${icon('chart')}</span><div><b>تابع</b><small>نتيجتك وخطوتك التالية</small></div></li>
      </ol>
      <div class="home-intro-actions"><button class="text-button home-guide-link" type="button" data-open-guide>كيف أبدأ؟ ${icon('info')}</button><button class="text-button home-teacher-link" type="button" data-activity-library>أدوات وموارد المعلم ${icon('arrow')}</button></div>
    </div></div>
    <div class="home-launch-panel" data-path-selection="${c.grade}:${c.subject}">
      ${contextControls()}
      <section class="start-card ${c.subject}" aria-label="${currentActive?'متابعة النشاط':'نشاط مقترح'}" data-recommended-unit="${recommended?.id||''}"><div class="start-card-copy"><span class="start-card-label">${icon(currentActive?'refresh':'spark')}${currentActive?'نشاطك محفوظ — لنكمل':'نشاط مقترح لمسارك'}</span><h2>${esc(recommended?.title||'ابدأ التعلّم')}</h2><p>${currentActive?'ارجع إلى المكان الذي توقّفت عنده.':recommended?esc(cardSkill(recommended)):'اختر صفّك ومادتك لتبدأ.'}</p><div class="start-card-meta"><span>${grades[c.grade]}</span><i></i><span>${subjects[c.subject]}</span><i></i><span>${recommended?(questions(recommended).length?questionCount(questions(recommended).length):'نشاط مهاري'):''}</span></div>${recommended?`<button class="button primary start-card-open" data-activity-open="${recommended.id}" data-open-mode="${recommendedMode}" ${!currentActive&&savedRound(recommended,recommendedMode)?.done?'data-open-restart="true"':''}>${currentActive?'أكمل نشاطك':'ابدأ النشاط'} ${icon('arrow')}</button>`:''}</div><div class="start-card-art" aria-hidden="true">${recommended?art(recommended):icon('book')}</div></section>
      ${savedPractice?`<section class="home-resume" aria-label="متابعة ما بدأت"><h2>متابعة ما بدأت</h2>${savedPractice}</section>`:''}
    </div>
   </section>
   <div class="home-workspace">
   <aside class="home-progress" aria-label="ملخص تقدّمك في المادة"><div class="home-progress-heading"><span>${icon('chart')}تقدّمك في ${subjects[c.subject]}</span></div><div class="home-progress-group"><span class="home-progress-group-label">أسئلة التدريب</span><div class="home-progress-stat"><b>${ar(attempted)}<small> من ${ar(qs.length)}</small></b><span>سؤالًا مسجّلًا</span></div><div class="home-progress-track" aria-hidden="true"><i style="width:${qs.length?attempted/qs.length*100:0}%"></i></div></div><div class="home-progress-group home-progress-games"><span class="home-progress-group-label">أنشطة الألعاب</span><div class="home-progress-detail"><span>أنشطة مختلفة مكتملة: <b>${ar(completed)}</b></span></div></div><div class="home-progress-goal ${dayDone?'goal-done':''}">${icon(dayDone?'check':'target')}${dayDone?'أكملت هدف اليوم':'هدف اليوم: إكمال نشاط'}</div><button class="text-button" data-activity-nav="progress">عرض تقدّمي ${icon('arrow')}</button></aside></div>
   <section class="home-destinations" aria-label="ماذا تريد أن تفعل؟"><button class="destination destination-teal" data-activity-nav="games"><span class="destination-icon">${icon('game')}</span><div><h2>الأنشطة والألعاب</h2><p>تعلّم بالمطابقة والترتيب والبطاقات</p></div>${icon('arrow')}</button><button class="destination destination-green" data-activity-nav="practice"><span class="destination-icon">${icon('test')}</span><div><h2>اختبر نفسك</h2><p>جولة تدريب أو اختبار للمراجعة</p></div>${icon('arrow')}</button><button class="destination destination-orange" data-activity-library><span class="destination-icon">${icon('book')}</span><div><h2>مكتبة المعلم</h2><p>دروس وأوراق عمل جاهزة للطباعة</p></div>${icon('arrow')}</button></section>
   <section class="home-recommendations" aria-label="أنشطة مقترحة"><div class="section-title-row"><div><span class="section-kicker">مساحة للاكتشاف</span><h2>أكثر من طريقة للفهم.</h2><p>أنشطة أخرى مناسبة لصفّك ومادتك</p></div><button class="text-button" data-activity-nav="games">كل الأنشطة ${icon('arrow')}</button></div><div class="activity-grid">${extra.map(u=>card(u,u.modes[0])).join('')}</div></section>
   <div class="home-help"><span>${icon('spark')}تحتاج إلى توضيح فكرة؟</span><button class="text-button" data-activity-nav="coach">افتح مساعد التعلّم ${icon('arrow')}</button></div>`;
 }
 function catalog(){
  if(!catalogData||!ctx()?.bank)return loading();prepareState();const c=ctx();syncCatalogContext(c);
  // Read the live native details state before replacing its DOM. A grade click
  // re-renders synchronously, before a queued toggle event necessarily fires.
  const currentContext=area.querySelector('details#studioPath'),currentFilters=area.querySelector('#catalogAdvancedFilters');
  if(currentContext)catalogContextExpanded=currentContext.open;
  if(currentFilters)catalogFiltersExpanded=currentFilters.open;
  const pool=units().filter(u=>u.grade===c.grade&&u.subject===c.subject),availableModes=[...new Set(pool.flatMap(u=>u.modes))];
  const plan=weekFilter!=='all'?data?.plans.find(p=>p.week===Number(weekFilter)):null;
  const filtered=()=>{const rows=pool.filter(u=>(templateFilter==='all'||u.modes.includes(templateFilter))&&(weekFilter==='all'||u.weeks?.includes(Number(weekFilter)))&&(!resourceFilter||u.relatedResources.includes(resourceFilter))&&(!search||normalize(u.title+' '+questions(u).map(q=>q.skill).join(' ')).includes(normalize(search))));return templateFilter==='all'?diverseActivities(rows):rows;};
  const rows=filtered(),measurement=()=>plan&&[1,5,8,9].includes(plan.week)&&!search&&templateFilter==='all'&&!resourceFilter;
  const empty=()=>measurement()?`<div class="welcome-empty">${icon('test')}<h2>هذا الأسبوع مخصّص للقياس</h2><p>ابدأ جولة القياس أعلاه، أو اعرض أنشطة التدريب الإضافية.</p><button class="button light" data-clear-activity-filters>عرض الأنشطة</button></div>`:`<div class="welcome-empty">${icon('search')}<h2>لا توجد نتائج لهذا الاختيار</h2><p>غيّر كلمة البحث أو امسح التصفية.</p><button class="button light" data-clear-activity-filters>عرض كل الأنشطة</button></div>`;
  area.innerHTML=`<div class="page-heading"><span class="page-eyebrow">اكتشف، جرّب، وافهم</span><h1>الأنشطة والألعاب</h1><p>اختر مهارة، ثم تعلّمها بالطريقة التي تناسبك. لكل نشاط ورقة عمل مرتبطة به.</p></div>${contextControls(true)}
   <section class="games-catalog" id="studioCatalog" aria-label="كتالوج الأنشطة"><div class="catalog-tools"><label class="activity-search">${icon('search')}<input id="activitySearch" type="search" value="${esc(search)}" placeholder="ابحث عن نشاط أو مهارة…" aria-label="البحث في الأنشطة" autocomplete="off"><kbd>/</kbd></label><details class="catalog-filter-details${weekFilter!=='all'?' is-filtered':''}" id="catalogAdvancedFilters" ${catalogFiltersExpanded?'open':''}><summary>${icon('settings')}تصفية إضافية <span class="catalog-filter-status">${weekFilter==='all'?'كل الأسابيع':'الأسبوع '+ar(weekFilter)}</span>${icon('chevron')}</summary><div class="catalog-filter-panel"><label class="catalog-week">الأسبوع<select id="activityWeek"><option value="all">جميع الأسابيع</option>${Array.from({length:10},(_,i)=>`<option value="${i+1}" ${weekFilter===String(i+1)?'selected':''}>الأسبوع ${ar(i+1)}</option>`).join('')}</select></label><p>يمكنك ربط الأنشطة بأسبوع من الخطة المقترحة.</p></div></details></div>
   <div class="catalog-mode-heading"><h2>كيف تحب أن تتدرّب؟</h2><span>اختر طريقة، أو استكشف الكل</span></div><div class="template-filters" role="group" aria-label="طريقة اللعب"><button data-template-filter="all" class="${templateFilter==='all'?'selected':''}" aria-pressed="${templateFilter==='all'}">${icon('grid')}الكل</button>${availableModes.map(m=>`<button data-template-filter="${m}" class="${templateFilter===m?'selected':''}" aria-pressed="${templateFilter===m}">${icon(templates[m].icon)}${templates[m].short}</button>`).join('')}</div>
   <div class="catalog-result-line"><span id="activityCount" role="status" aria-live="polite">${activityCount(rows.length)} · ${subjects[c.subject]}</span><button class="text-button" id="clearActivityFilters" data-clear-activity-filters ${search||templateFilter!=='all'||weekFilter!=='all'||resourceFilter?'':'hidden'}>${icon('close')}مسح التصفية</button></div>
   ${resourceFilter?`<div class="resource-filter-note"><span>مرتبطة بـ ${esc(resources.find(r=>r.id===resourceFilter)?.title||'المرجع المحدد')}</span><button class="text-button" data-clear-resource-filter>إلغاء</button></div>`:''}
   ${plan?`<div class="weekly-path"><div><span>الأسبوع ${ar(plan.week)}</span><h2>${esc(plan.title)}</h2><p>${esc(plan.activity)}</p></div>${[1,5,8,9].includes(plan.week)?`<button class="button primary" data-week-assessment="${plan.week===9?'test':'diagnostic'}">${plan.week===9?'ابدأ اختبار المادة':'ابدأ جولة القياس'} ${icon('arrow')}</button>`:''}</div>`:''}
   <div class="activity-grid" id="activityGrid">${rows.length?rows.map(u=>card(u)).join(''):empty()}</div></section>`;
  $('#activityWeek').onchange=e=>{weekFilter=e.target.value;const y=window.scrollY;catalog();window.scrollTo({top:y,behavior:'instant'});$('#activityWeek')?.focus({preventScroll:true});};
  $('#activitySearch').oninput=e=>{search=e.target.value;const result=filtered();$('#activityGrid').innerHTML=result.length?result.map(u=>card(u)).join(''):empty();$('#activityCount').textContent=activityCount(result.length)+' · '+subjects[c.subject];$('#clearActivityFilters').hidden=!(search||templateFilter!=='all'||weekFilter!=='all'||resourceFilter);};
 }
 function makeRound(u,mode){const qs=questions(u),a={unitId:u.id,kind:u.kind,mode,grade:u.grade,subject:u.subject,started:Date.now(),index:0,ids:qs.map(q=>q.id),orders:Object.fromEntries(qs.map(q=>[q.id,core.shuffle([0,1,2,3])])),responses:{},reviewed:[],matched:[],chosen:null,flipped:false,done:false,attempts:0,assisted:false,hints:{},feedback:'',recorded:false,boxOpen:false};
  if(mode==='match'){a.right=core.shuffle(pairs(u).map((_,i)=>i));if(a.right.every((n,i)=>n===i))a.right.push(a.right.shift());}
  if(mode==='order'){a.order=core.shuffle(pack(u).steps.map((_,i)=>i));if(a.order.every((n,i)=>n===i))a.order.push(a.order.shift());}
  if(mode==='number')Object.assign(a,core.newNumber(u.grade));
  return a;
 }
 function markAssistance(ids){
  const a=state.active,u=unitById(a?.unitId);
  if(!u||u.kind!=='bank'||!validActive(a)||a.done||!['quiz','boxes'].includes(a.mode)||!Array.isArray(ids))return false;
  const pending=[...new Set(ids)].filter(id=>a.ids.includes(id)&&!a.responses[id]?.locked&&!a.hints?.[id]);
  if(!pending.length)return false;
  a.hints??={};for(const id of pending)a.hints[id]=true;a.assisted=true;
  // Help changes only the assistance marker. Answers, attempts and completion
  // are still recorded by the normal check/finish actions.
  save();return true;
 }
 function open(id,mode,restart=false,seed=null){
  dragIndex=null;
  const u=unitById(id);if(!u)return;mode=mode||modeFor(u);if(mode!=='worksheet'&&!u.modes.includes(mode))mode=modeFor(u);
  const prior=seed?{id,seed}:liveRoute();archiveActive();
  window.nafsLearning.setSelection(u.grade,u.subject);sheetKey=false;
  const origin=currentMode(u),params=new URLSearchParams();
  if(mode==='worksheet'){params.set('from',u.modes.includes(origin)?origin:u.modes[0]);if(u.kind==='number')params.set('n',core.toSeed(numberState(u)));}
  else{const key=u.id+':'+mode,cached=state.drafts?.[key];state.active=!restart&&cached&&validActive(cached)?cached:makeRound(u,mode);delete state.drafts[key];if(mode==='number'&&!restart&&prior?.id===id&&prior.seed){const fixed=core.fromSeed(u.grade,prior.seed);if(fixed){if(core.toSeed(state.active)!==prior.seed){state.active=makeRound(u,mode);Object.assign(state.active,fixed);}params.set('n',prior.seed);}}}
  const hash='#activity/'+id+'/'+mode+(params.size?'?'+params.toString():'');save();
  if(window.nafsUI?.navigate)window.nafsUI.navigate(hash,{refresh:true});
  else{history.pushState(null,'',hash);view='activity';render();window.scrollTo({top:0,behavior:'instant'});}
 }
 function pairs(u){return u.kind==='bank'?(u.matchIds||[]).map(id=>{const q=window.nafsLearning.questionById(id);return [q.question,q.options[q.correct],q.explanation];}):(pack(u)?.pairs||[]).map(p=>[p[0],p[1],p[2]||pack(u).explanation]);}
 function complete(a,u){if(a.done)return;a.done=true;const score=['quiz','boxes'].includes(a.mode)?a.ids.filter(id=>a.responses[id]?.choice===window.nafsLearning.questionById(id).correct).length:null;
  state.history.push({id:u.id+'-'+a.started,unitId:u.id,grade:u.grade,subject:u.subject,kind:a.kind,mode:a.mode,time:Date.now(),attempts:a.attempts,assisted:a.assisted,score,total:a.ids.length||null});state.history=state.history.slice(-60);
  if(score!==null&&!a.recorded){a.recorded=true;window.nafsLearning.recordRound(a.ids,a.responses,a.hints||a.assisted,{source:'activity',activityId:u.id,roundId:u.id+'-'+a.started,mode:a.mode});}
  save();void window.NafsMetrics?.record('learning_completed','activity:'+u.id+':'+a.mode+':'+a.started);
 }
 function passageHtml(u){const p=passage(u);return p?`<details class="activity-passage" ${u.subject==='reading'?'open':''}><summary>${icon('book')}${esc(p.title)}</summary><p>${esc(p.body)}</p></details>`:'';}
 function draw(){
  if(!catalogData||!ctx()?.bank)return loading();prepareState();const route=liveRoute(),u=unitById(route?.id);if(!u){area.innerHTML='<div class="welcome-empty"><h1>لم نعثر على هذا النشاط</h1><p>اختر نشاطًا من المكتبة. لم تتغير متابعتك.</p><button class="button primary" data-activity-nav="games">العودة للأنشطة</button></div>';return;}
  const mode=route.mode==='worksheet'?'worksheet':u.modes.includes(route.mode)?route.mode:modeFor(u);
  if(ctx().grade!==u.grade||ctx().subject!==u.subject)window.nafsLearning.setSelection(u.grade,u.subject);
  const requestedModel=mode==='number'?core.fromSeed(u.grade,route.seed):null,requestedSeed=requestedModel?core.toSeed(requestedModel):null;
  const requestedRound=mode==='worksheet'?null:savedRound(u,mode);
  if(mode!=='worksheet'&&(!state.active||state.active.unitId!==u.id||state.active.mode!==mode||!validActive(state.active)||requestedRound&&requestedRound!==state.active||requestedSeed&&core.toSeed(state.active)!==requestedSeed)){
   archiveActive();
   const draft=state.drafts[u.id+':'+mode];state.active=draft&&validActive(draft)?draft:makeRound(u,mode);
   if(requestedModel&&core.toSeed(state.active)!==requestedSeed){state.active=makeRound(u,mode);Object.assign(state.active,requestedModel);}
   delete state.drafts[u.id+':'+mode];save();
  }
  const a=state.active;
  area.innerHTML=`<div class="activity-breadcrumb"><button class="text-button" data-activity-nav="games">${icon('chevron')}كل الأنشطة</button><span>${grades[u.grade]} <i>/</i> ${subjects[u.subject]}</span><button class="text-button" data-copy-activity="${u.id}">${icon('link')}نسخ رابط النشاط</button></div>
   <header class="activity-heading"><div><span class="section-kicker">${u.kind==='bank'?'تدريب من بنك الأسئلة المراجع':'نشاط مهاري'}</span><h1>${esc(u.title)}</h1><p>${mode==='worksheet'?'نفس المحتوى في ورقة مستقلة. اختر نسخة الطالب أو مفتاح المعلم.':templates[mode].help}</p></div><span class="activity-code">${icon('print')}نشاط وورقة عمل</span></header>
   <nav class="activity-tabs" aria-label="طريقة عرض النشاط">${u.modes.map(m=>`<button data-activity-mode="${m}" data-unit-id="${u.id}" class="${m===mode?'selected':''}" ${m===mode?'aria-current="page"':''}>${icon(templates[m].icon)}${templates[m].title}</button>`).join('')}<button data-activity-mode="worksheet" data-unit-id="${u.id}" class="${mode==='worksheet'?'selected':''}" ${mode==='worksheet'?'aria-current="page"':''}>${icon('print')}ورقة النشاط</button></nav>
   <div class="activity-workspace ${mode==='worksheet'?'sheet-mode':''}">${mode==='worksheet'?worksheet(u):`<section class="playground" aria-label="لعبة ${esc(u.title)}">${a.done?summary(u,a):play(u,a)}</section><aside class="activity-companion">${window.nafsVideos?.contextMarkup('activity',u.id)||''}<span class="companion-icon">${icon('print')}</span><h2>نفس النشاط.<br>على ورقة.</h2><p>المحتوى الذي تلعب به متاح للطباعة، مع رمز ورابط للعودة إليه.</p><button class="button light" data-activity-sheet="${u.id}">عرض ورقة النشاط ${icon('arrow')}</button><hr><h3>تحتاج إلى شرح؟</h3><p>${u.kind==='bank'?'افتح شرح السؤال الحالي داخل مساعد التعلّم.':'يظهر تفسير الفكرة بعد المحاولة. ويمكنك الرجوع إلى التدريب المرتبط.'}</p>${u.kind==='bank'?`<button class="text-button" data-activity-coach="${a.ids[a.index]||a.ids[0]}">اشرح لي السؤال ${icon('spark')}</button>`:''}${u.relatedResources.length?`<details class="studio-references"><summary>${icon('book')}ملفات التدريب المرتبطة <span>${ar(u.relatedResources.length)}</span></summary><div>${u.relatedResources.map(id=>`<button class="text-button" data-open-resource="${id}">${icon('file')}<span>${esc(resources.find(r=>r.id===id)?.title||'افتح التدريب')}</span></button>`).join('')}</div></details>`:''}<small>نتائج اللعب محفوظة. الاختبار الشامل في «اختبر نفسك».</small></aside>`}</div>`;
 }
 function feedback(a,okText){return a.feedback?`<div class="play-feedback ${a.feedbackOk?'is-correct':'needs-work'}" role="status">${icon(a.feedbackOk?'check':'info')}<div>${num(a.feedback)}</div></div>`:'';}
 function play(u,a){
  if(['quiz','boxes'].includes(a.mode))return quiz(u,a);
  if(a.mode==='cards')return cards(u,a);
  if(a.mode==='match')return match(u,a);
  if(a.mode==='order')return order(u,a);
  if(a.mode==='error')return investigator(u,a);
  if(a.mode==='evidence')return evidence(u,a);
  return number(u,a);
 }
 function roundProgress(current,total,label=''){return `<div class="play-status"><span>${label||'تقدّم النشاط'}</span><b>${ar(current)} من ${ar(total)}</b></div><div class="play-track"><i style="width:${Math.min(100,current/total*100)}%"></i></div>`;}
 function quiz(u,a){
  const answered=a.ids.filter(id=>a.responses[id]?.locked).length;
  if(a.mode==='boxes'&&!a.boxOpen)return roundProgress(answered,a.ids.length,'صناديق أكملتها')+`<h2 class="play-title">أيّ صندوق ستفتح؟</h2><p class="play-instruction">كل صندوق يحمل سؤالًا من هذا النشاط.</p><div class="question-boxes">${a.ids.map((id,i)=>`<button data-open-box="${i}" class="${a.responses[id]?.locked?'box-done':''}" ${a.responses[id]?.locked?'disabled':''} aria-label="الصندوق ${ar(i+1)}${a.responses[id]?.locked?'، مكتمل':''}"><span>${a.responses[id]?.locked?icon('check'):ar(i+1)}</span><small>${a.responses[id]?.locked?'اكتمل':'افتحني'}</small></button>`).join('')}</div>`;
  const q=window.nafsLearning.questionById(a.ids[a.index]),r=a.responses[q.id],p=passageHtml(u);
  return roundProgress(answered,a.ids.length,'أسئلة أكملتها')+p+`<div class="play-question-meta"><span>السؤال ${ar(a.index+1)}</span><span>${esc(q.skill)}</span></div><h2 class="play-question">${num(q.question)}</h2>${window.NafsQuestionVisuals?.render(q)||''}<div class="play-options" role="group" aria-label="خيارات الإجابة">${a.orders[q.id].map((i,pos)=>`<button data-play-choice="${i}" class="${r?.choice===i?'chosen':''} ${r?.locked&&i===q.correct?'right':''} ${r?.locked&&r.choice===i&&i!==q.correct?'wrong':''}" ${r?.locked?'disabled':''} aria-pressed="${r?.choice===i}"><span class="play-option-letter">${['أ','ب','ج','د'][pos]}</span><span>${num(q.options[i])}</span>${r?.locked&&i===q.correct?'<b>✓</b>':r?.locked&&r.choice===i?'<span class="option-status" aria-label="إجابتك غير صحيحة"><span aria-hidden="true">×</span> إجابتك</span>':''}</button>`).join('')}</div>${r?.locked?`<div class="play-feedback ${r.choice===q.correct?'is-correct':'needs-work'}" role="status"><span>${icon(r.choice===q.correct?'check':'info')}</span><div><b>${r.choice===q.correct?'إجابة صحيحة!':'لنراجع الفكرة.'}</b><p>${num(q.explanation)}</p></div></div>`:''}<div class="play-actions">${r?.locked?`<button class="button primary" data-play-action="next">${answered===a.ids.length?'نتيجة النشاط':a.mode==='boxes'?'العودة للصناديق':'السؤال التالي'} ${icon('arrow')}</button>`:`<button class="button primary" data-play-action="check-quiz" ${!r?'disabled':''}>تحقّق من إجابتي ${icon('check')}</button><button class="text-button" data-play-action="hint">أحتاج تلميحًا</button>`}</div>${a.showHint&&!r?.locked?`<div class="hint-box" role="status">${esc(q.hint)}</div>`:''}`;
 }
 function cards(u,a){const list=u.kind==='bank'?questions(u).map(q=>[q.question,q.options[q.correct],q.explanation]):pairs(u),item=list[a.index];return roundProgress(a.reviewed.length,list.length,'بطاقات راجعتها')+passageHtml(u)+`<p class="play-instruction">البطاقة ${ar(a.index+1)} من ${ar(list.length)} · ${a.flipped?'الإجابة والشرح':'فكّر في الإجابة أولًا'}</p>${u.kind==='bank'?window.NafsQuestionVisuals?.render(questions(u)[a.index])||'':''}<button class="flip-card ${a.flipped?'flipped':''}" data-play-action="flip" aria-label="${a.flipped?'إظهار السؤال':'قلب البطاقة وإظهار الإجابة'}"><span class="flip-kicker">${a.flipped?'الإجابة':'السؤال'}</span><strong>${num(a.flipped?item[1]:item[0])}</strong>${a.flipped?`<p>${num(item[2])}</p>`:''}<small>${icon('refresh')}انقر لقلب البطاقة</small></button><div class="play-actions"><button class="button light" data-play-action="card-prev" ${a.index===0?'disabled':''}>${icon('chevron')}السابق</button><button class="button primary" data-play-action="card-next" ${!a.flipped?'disabled':''}>${a.index===list.length-1?'إنهاء المراجعة':'البطاقة التالية'} ${icon('arrow')}</button></div><p class="play-footnote">بطاقات المراجعة لا تُحتسب إجابات صحيحة في مؤشرات المهارة.</p>`;}
 function match(u,a){const list=pairs(u);return roundProgress(a.matched.length,list.length,'أزواج وصلتها')+passageHtml(u)+`<h2 class="play-title">صِل كل بطاقة بما يناسبها</h2><div class="match-board"><div><span class="board-label">اختر من هنا</span>${list.map((p,i)=>`<button class="match-card ${a.chosen===i?'selected':''} ${a.matched.includes(i)?'matched':''}" data-link-left="${i}" aria-pressed="${a.chosen===i}" ${a.matched.includes(i)?'disabled':''}>${num(p[0])}${a.matched.includes(i)?icon('check'):''}</button>`).join('')}</div><div><span class="board-label">ثم صِلها هنا</span>${a.right.map(i=>`<button class="match-card ${a.matched.includes(i)?'matched':''}" data-link-right="${i}" ${a.matched.includes(i)||a.chosen===null?'disabled':''}>${num(list[i][1])}${a.matched.includes(i)?icon('check'):''}</button>`).join('')}</div></div>${feedback(a)}`;}
 function order(u,a){const p=pack(u);return passageHtml(u)+`<h2 class="play-title">ابدأ بالخطوة الأولى</h2><div class="order-board">${a.order.map((id,pos)=>`<div class="order-step ${a.checked&&id===pos?'in-place':''}" draggable="true" data-drag-step="${pos}"><span class="drag-grip" aria-hidden="true">⠿</span><span class="step-number">${ar(pos+1)}</span><p>${num(p.steps[id])}</p><div class="step-controls"><button data-step-up="${pos}" class="icon-button" aria-label="نقل الخطوة ${ar(pos+1)} إلى أعلى" ${pos===0?'disabled':''}>↑</button><button data-step-down="${pos}" class="icon-button" aria-label="نقل الخطوة ${ar(pos+1)} إلى أسفل" ${pos===a.order.length-1?'disabled':''}>↓</button></div></div>`).join('')}</div><div class="play-actions"><button class="button primary" data-play-action="check-order">تحقّق من الترتيب ${icon('check')}</button><button class="text-button" data-play-action="order-hint">أحتاج أول خطوة</button></div>${feedback(a)}`;}
 function investigator(u,a){const p=pack(u);return passageHtml(u)+`<h2 class="play-title">أيّ عبارة تحتاج إلى تصحيح؟</h2><div class="statement-options">${p.statements.map((s,i)=>`<button data-statement="${i}" class="${a.chosen===i?'chosen':''}" aria-pressed="${a.chosen===i}"><span>${ar(i+1)}</span>${num(s)}</button>`).join('')}</div><div class="play-actions"><button class="button primary" data-play-action="check-error" ${a.chosen===null?'disabled':''}>تحقّق من اختياري ${icon('check')}</button></div>${feedback(a)}`;}
 function evidence(u,a){const p=pack(u);return `<div class="evidence-claim"><span>الادّعاء المطلوب إثباته</span><h2>${esc(p.claim)}</h2></div><p class="play-instruction">انقر الجملة التي تدعم الادعاء مباشرة.</p><h3>${esc(passage(u).title)}</h3><div class="evidence-sentences">${sentences(passage(u)).map((s,i)=>`<button data-statement="${i}" aria-pressed="${a.chosen===i}" class="${a.chosen===i?'selected':''}">${esc(s)}</button>`).join('')}</div><div class="play-actions"><button class="button primary" data-play-action="check-evidence" ${a.chosen===null?'disabled':''}>تحقّق من الدليل ${icon('check')}</button></div>${feedback(a)}`;}
 function number(u,a){let body='';if(a.model==='place'){body=`<h2 class="play-title">ابنِ العدد <bdi>${ar(a.target)}</bdi></h2><div class="number-output"><span>العدد الذي بنيته</span><b>${ar(a.digits[0]*100+a.digits[1]*10+a.digits[2])}</b></div><div class="place-board">${['مئات','عشرات','آحاد'].map((name,i)=>`<div class="place-column"><label for="place-${i}">${name}</label><select id="place-${i}" data-place="${i}">${Array.from({length:10},(_,n)=>`<option value="${n}" ${a.digits[i]===n?'selected':''}>${ar(n)}</option>`).join('')}</select><div class="place-blocks">${Array.from({length:a.digits[i]},()=>'<i></i>').join('')}</div></div>`).join('')}</div>`;}else if(a.model==='fraction'){body=`<h2 class="play-title">لوّن <bdi dir="ltr">${ar(a.num)} / ${ar(a.base)}</bdi> من اللوحة</h2><p class="play-instruction">كل مربع جزء متساوٍ. اضغط للتلوين أو الإلغاء.</p><div class="fraction-lab"><div class="fraction-grid" style="--cols:4">${Array.from({length:a.den},(_,i)=>`<button data-paint="${i}" class="${a.cells.includes(i)?'painted':''}" aria-label="المربع ${ar(i+1)}" aria-pressed="${a.cells.includes(i)}">${a.cells.includes(i)?icon('check'):''}</button>`).join('')}</div><div class="fraction-status"><span>مربعات لوّنتها</span><strong><bdi dir="ltr">${ar(a.cells.length)} / ${ar(a.den)}</bdi></strong></div></div>`;}else{const left=a.value===''?null:a.a*Number(a.value)+a.b;body=`<h2 class="play-title">ما قيمة x التي توازن الطرفين؟</h2><div class="equation-banner"><bdi dir="ltr">${a.a}x + ${a.b} = ${a.c}</bdi></div><div class="balance-lab ${left===a.c?'balanced':''}"><div><small>الطرف الأيسر</small><strong id="labLeft">${left===null?'؟':ar(left)}</strong></div><span class="balance-equal">${left===null?'=':left===a.c?'=':left>a.c?'>':'<'}</span><div><small>الطرف الأيمن</small><strong>${ar(a.c)}</strong></div></div><label class="equation-input" for="labValue">قيمة x<input id="labValue" type="number" min="-99" max="99" step="1" inputmode="decimal" value="${esc(a.value)}"></label><button class="button light" data-play-action="sign">تبديل الإشارة + / −</button>`;}return body+`<div class="play-actions"><button class="button primary" data-play-action="check-number">تحقّق من النموذج ${icon('check')}</button></div>${feedback(a)}`;}
 function explanation(u,a){if(a.mode==='match')return u.kind==='bank'?'وصلت كل سؤال بإجابته الصحيحة. يمكنك مراجعة شروح الأسئلة بقالب البطاقات.':pack(u).explanation;if(a.mode==='order')return pack(u).explanation;if(a.mode==='error')return pack(u).correction;if(a.mode==='evidence')return pack(u).explanation;if(a.mode==='number'){if(a.model==='place')return `العدد ${ar(a.target)} يتكون من ${ar(Math.floor(a.target/100))} مئات، و${ar(Math.floor(a.target/10)%10)} عشرات، و${ar(a.target%10)} آحاد.`;if(a.model==='fraction')return `الكسر المطلوب يكافئ ${ar(a.num*a.den/a.base)} من ${ar(a.den)} مربعات متساوية.`;return `نطرح ${ar(a.b)} من الطرفين ثم نقسم على ${ar(a.a)}، فنحصل على x = ${a.x}.`;}return 'راجع التفسير، ثم جرّب المحتوى بطريقة أخرى لتثبيت الفهم.';}
 function summary(u,a){const scored=['quiz','boxes'].includes(a.mode),score=scored?a.ids.filter(id=>a.responses[id]?.choice===window.nafsLearning.questionById(id).correct).length:0;return `<div class="activity-result"><span class="result-medallion">${icon('check')}</span><span class="section-kicker">${a.mode==='cards'?'اكتملت المراجعة':'اكتمل النشاط'}</span><h2>${scored?ar(score)+' من '+ar(a.ids.length)+' إجابات صحيحة':a.mode==='cards'?'راجعت البطاقات. أحسنت المتابعة!':'أحسنت! وصلت إلى الحل.'}</h2><p>${num(explanation(u,a))}</p>${!scored&&a.mode!=='cards'?`<small>محاولات التحقق: ${ar(a.attempts)}${a.assisted?' · استُخدمت المساعدة':''}</small>`:''}<div class="play-actions"><button class="button primary" data-play-action="restart">جرّب مرة أخرى ${icon('refresh')}</button><button class="button light" data-activity-sheet="${u.id}">اطبع نفس النشاط ${icon('print')}</button></div>${u.modes.length>1?`<div class="next-template"><h3>نفس المحتوى، بطريقة ثانية</h3>${u.modes.filter(m=>m!==a.mode).map(m=>`<button class="button light" data-activity-mode="${m}" data-unit-id="${u.id}">${icon(templates[m].icon)}${templates[m].title}</button>`).join('')}</div>`:''}<button class="text-button" data-activity-nav="games">اختر نشاطًا آخر ${icon('arrow')}</button></div>${scored?window.nafsImprovement?.resultMarkup({grade:u.grade,subject:u.subject,ids:a.ids,responses:a.responses})||'':''}${scored?`<div class="activity-answer-review"><h3>إجاباتك وسبب كل إجابة</h3>${questions(u).map(q=>`<details><summary>${a.responses[q.id]?.choice===q.correct?'✓':'↻'} ${num(q.question)}</summary>${window.NafsQuestionVisuals?.render(q)||''}<p>اختيارك: ${a.responses[q.id]?num(q.options[a.responses[q.id].choice]):'دون إجابة'}</p><b>الصحيحة: ${num(q.options[q.correct])}</b><p>${num(q.explanation)}</p><button class="text-button" data-activity-coach="${q.id}">اشرح لي أكثر ${icon('spark')}</button></details>`).join('')}</div>`:''}`;}
 function sheetBody(u,key,options={}){
  const a=u.kind==='number'?(options.model||numberState(u)):null,p=pack(u),qs=questions(u),from=options.mode||currentMode(u);
  if(u.kind==='bank'&&from!=='match')return `${passageHtml(u).replace('<details','<div').replace('</details>','</div>').replace(/<summary>([\s\S]*?)<\/summary>/,'<h2>$1</h2>')}${qs.map((q,i)=>`<section class="sheet-question"><div class="sheet-question-title"><span>${ar(i+1)}</span><h3>${num(q.question)}</h3></div>${window.NafsQuestionVisuals?.render(q)||''}<div class="sheet-options">${q.options.map((o,j)=>`<span>${key&&j===q.correct?'●':'○'} ${['أ','ب','ج','د'][j]} · ${num(o)}</span>`).join('')}</div>${key?`<div class="sheet-solution">${num(q.explanation)}</div>`:''}</section>`).join('')}`;
  if(u.kind==='match'||u.kind==='bank'&&from==='match'){const list=pairs(u),right=[...list.keys()].reverse();return `${passageHtml(u)}<p class="sheet-task">صِل كل عبارة في العمود الأول بما يناسبها في العمود الثاني.</p><table class="sheet-match"><thead><tr><th>العبارة</th><th>ما يناسبها</th></tr></thead><tbody>${list.map((x,i)=>`<tr><td>${ar(i+1)}. ${num(x[0])}</td><td>${['أ','ب','ج','د'][i]}. ${num(list[right[i]][1])}</td></tr>`).join('')}</tbody></table>${key?`<div class="sheet-solution">${list.map((_,i)=>ar(i+1)+' ← '+['أ','ب','ج','د'][right.indexOf(i)]).join(' · ')}<p>${num(u.kind==='bank'?'وصل كل سؤال بإجابته الصحيحة.':p.explanation)}</p></div>`:''}`;}
  if(u.kind==='order'){const order=[...p.steps.keys()].reverse();return `${passageHtml(u)}<p class="sheet-task">اكتب ترتيب كل خطوة في المربع حتى يكتمل التسلسل.</p>${order.map(i=>`<div class="sheet-order"><b>${key?ar(i+1):'　'}</b><p>${num(p.steps[i])}</p></div>`).join('')}${key?`<div class="sheet-solution">${num(p.explanation)}</div>`:''}`;}
  if(u.kind==='error')return `${passageHtml(u)}<p class="sheet-task">ضع دائرة حول العبارة غير الدقيقة، ثم اكتب التصحيح.</p>${p.statements.map((s,i)=>`<div class="sheet-statement">${key&&i===p.wrong?'●':'○'} ${num(s)}</div>`).join('')}<p>التصحيح:</p>${key?`<div class="sheet-solution">${num(p.correction)}</div>`:'<div class="writing-lines"></div>'}`;
  if(u.kind==='evidence')return `${passageHtml(u)}<div class="sheet-task"><b>الادعاء:</b> ${esc(p.claim)}</div><p>استخرج من النص الجملة التي تثبت الادعاء:</p>${key?`<div class="sheet-solution">${esc(p.evidence)}<p>${esc(p.explanation)}</p></div>`:'<div class="writing-lines"></div>'}`;
  const model=a||defaultNumber(u.grade);let task='';if(model.model==='place')task=`<h2>مثّل العدد ${ar(model.target)} في الجدول.</h2><table class="sheet-place"><tr><th>المئات</th><th>العشرات</th><th>الآحاد</th></tr><tr>${[Math.floor(model.target/100),Math.floor(model.target/10)%10,model.target%10].map(n=>`<td>${key?ar(n):'　'}</td>`).join('')}</tr></table>`;else if(model.model==='fraction')task=`<h2>لوّن <bdi dir="ltr">${ar(model.num)} / ${ar(model.base)}</bdi> من المربعات.</h2><div class="sheet-fraction">${Array.from({length:model.den},(_,i)=>`<i class="${key&&i<model.num*model.den/model.base?'filled':''}"></i>`).join('')}</div>`;else task=`<h2>أوجد قيمة x، ثم تحقّق بالتعويض.</h2><p class="sheet-equation" dir="ltr">${model.a}x + ${model.b} = ${model.c}</p>${key?`<div class="sheet-solution"><bdi dir="ltr">x = ${model.x}</bdi></div>`:'<div class="writing-lines"></div>'}`;return task;
 }
 function defaultNumber(g){return g==='g3'?{model:'place',target:354}:g==='g6'?{model:'fraction',base:4,num:3,den:8}:{model:'equation',a:2,b:3,c:11,x:4};}
 function worksheet(u,options={}){const key=options.key??sheetKey,mode=options.mode||currentMode(u),model=options.model||(u.kind==='number'?numberState(u):null);return (options.articleOnly?'':`<div class="sheet-controls"><div><button class="button ${!key?'primary':'light'}" data-sheet-key="student" aria-pressed="${!key}">ورقة الطالب</button><button class="button ${key?'primary':'light'}" data-sheet-key="teacher" aria-pressed="${key}">مفتاح المعلم</button></div><button class="button light" data-add-activity-bag="${u.id}">${icon('plus')}${key?'أضف ورقة الطالب للحقيبة':'أضف للحقيبة'}</button><button class="button primary" data-print-activity>${icon('print')}طباعة / حفظ PDF</button></div><p class="sheet-screen-note">${u.kind==='number'?'تستخدم الورقة نفس أعداد الجولة الحالية، أو نموذجًا ثابتًا إذا فتحتها قبل بدء اللعب.':'الورقة تستخدم أسئلة النشاط نفسها. عند الطباعة تختفي أزرار الموقع، ويظل مفتاح المعلم في نسخة منفصلة.'} يفتح الرمز النشاط نفسه، ويمكن العودة إليه لاحقًا.</p>`)+`<article class="activity-sheet ${key?'teacher-sheet':''}" ${options.articleOnly?'':'id="activitySheet"'}><header class="sheet-header"><div><span>منصة الترقية الإلكترونية · نافس</span><h1>${esc(u.title)}</h1><p>${grades[u.grade]} · ${subjects[u.subject]} · ${key?'مفتاح الإجابة للمعلم':'نسخة الطالب'}</p></div>${qrHtml(u,mode,model)}</header><div class="sheet-identity"><span>الاسم: ____________________</span><span>التاريخ: _______________</span></div>${sheetBody(u,key,{mode,model})}<footer class="sheet-footer"><b>تعلّمها على الورقة، وجرّبها في اللعبة.</b><a href="${activityUrl(u,mode,model)}">افتح النشاط التفاعلي</a><code>${esc(u.id)}</code><small>تدريب داعم مستقل<span class="print-credit"> · تصميم منصة الترقية الإلكترونية</span></small></footer></article>`;}
 function moveStep(a,from,to){if(from<0||to<0||from>=a.order.length||to>=a.order.length)return;const [x]=a.order.splice(from,1);a.order.splice(to,0,x);a.feedback='';a.checked=false;save();draw();}
 function focusPlay(selector){
  const target=area.querySelector(selector);if(!target)return;
  if(window.nafsUI?.focus)window.nafsUI.focus(target);else{if(!target.matches?.('button,a[href],input,select,textarea,summary,[tabindex]'))target.setAttribute?.('tabindex','-1');target.focus({preventScroll:true});}
  target.scrollIntoView?.({block:'nearest',behavior:'instant'});
 }
 function act(action){const a=state.active,u=unitById(a?.unitId);if(!a||!u)return;
  if(action==='restart')return open(u.id,a.mode,true);
  if(a.done)return;
  if(action==='check-quiz'){const q=window.nafsLearning.questionById(a.ids[a.index]),r=a.responses[q.id];if(!r||r.locked)return;r.locked=true;a.attempts++;}
  if(action==='next'){if(!a.responses[a.ids[a.index]]?.locked)return;if(a.ids.every(id=>a.responses[id]?.locked))complete(a,u);else if(a.mode==='boxes')a.boxOpen=false;else a.index=a.ids.findIndex((id,i)=>i>a.index&&!a.responses[id]?.locked);if(a.index<0)a.index=a.ids.findIndex(id=>!a.responses[id]?.locked);a.showHint=false;}
  if(action==='hint'){a.showHint=true;a.assisted=true;a.hints??={};a.hints[a.ids[a.index]]=true;}
  if(action==='flip'){a.flipped=!a.flipped;if(a.flipped&&!a.reviewed.includes(a.index))a.reviewed.push(a.index);}
  if(action==='card-prev'){a.index=Math.max(0,a.index-1);a.flipped=false;}
  if(action==='card-next'){if(!a.flipped)return;const n=u.kind==='bank'?a.ids.length:pairs(u).length;if(a.index===n-1)complete(a,u);else a.index++;a.flipped=false;}
  if(action==='check-order'){a.attempts++;a.checked=true;if(a.order.every((v,i)=>v===i))complete(a,u);else{a.feedback='الخطوات المظلّلة في موضعها الصحيح. راجع ترتيب البقية.';a.feedbackOk=false;}}
  if(action==='order-hint'){a.assisted=true;const pos=a.order.indexOf(0);a.order.splice(pos,1);a.order.unshift(0);a.feedback='ثبّتنا الخطوة الأولى. أكمل بقية التسلسل.';a.feedbackOk=true;}
  if(action==='check-error'||action==='check-evidence'){if(a.chosen===null)return;a.attempts++;const correct=action==='check-error'?a.chosen===pack(u).wrong:sentences(passage(u))[a.chosen]===pack(u).evidence;if(correct)complete(a,u);else{a.feedback=action==='check-error'?'العبارة التي اخترتها صحيحة في سياق النشاط. ابحث عن المعلومة غير الدقيقة.':'هذه الجملة لا تثبت الادعاء مباشرة. اقرأ الادعاء وابحث عما يدعمه.';a.feedbackOk=false;}}
  if(action==='check-number'){a.attempts++;if(core.numberCorrect(a))complete(a,u);else{a.feedback=a.model==='place'?'راجع قيمة كل منزلة، ثم اجمع القيم.':a.model==='fraction'?'قارن الكسر المطلوب بعدد المربعات المتساوية.':'الطرفان غير متساويين بعد. فكّر في عكس عمليتي الجمع والضرب.';a.feedbackOk=false;}}
  if(action==='sign')a.value=String(a.value===''?-1:-Number(a.value));
  save();draw();
  if(a.done)focusPlay('.activity-result h2');
  else if(action.startsWith('check-'))focusPlay('.play-feedback');
  else if(action==='next')focusPlay(a.mode==='boxes'?'.play-title':'.play-question');
  else if(['card-next','card-prev','flip'].includes(action))focusPlay('.flip-card');
  else if(action==='hint'||action==='order-hint')focusPlay('.hint-box,.play-feedback');
 }
 document.addEventListener('click',async e=>{
  const openBtn=e.target.closest('[data-activity-open]');if(openBtn)return open(openBtn.dataset.activityOpen,openBtn.dataset.openMode,openBtn.dataset.openRestart==='true',openBtn.dataset.openSeed||null);
  const sheet=e.target.closest('[data-activity-sheet]');if(sheet)return open(sheet.dataset.activitySheet,'worksheet');
  const assessment=e.target.closest('[data-week-assessment]');if(assessment)return window.nafsLearning.openAssessment(assessment.dataset.weekAssessment);
  const nav=e.target.closest('[data-activity-nav]');if(nav){templateFilter='all';search='';resourceFilter=null;return go(nav.dataset.activityNav);}
  if(e.target.closest('[data-activity-library]')){filters={q:'',grade:ctx().grade,subject:ctx().subject,week:'all',type:'all'};syncFilters();return go('library');}
  if(e.target.closest('[data-activity-resume]'))return open(state.active.unitId,state.active.mode);
  const filter=e.target.closest('[data-template-filter]');if(filter){templateFilter=filter.dataset.templateFilter;return catalog();}
  if(e.target.closest('[data-clear-activity-filters]')){templateFilter='all';search='';weekFilter='all';resourceFilter=null;return catalog();}if(e.target.closest('[data-clear-resource-filter]')){resourceFilter=null;return catalog();}
  if(e.target.closest('[data-activity-reload]'))return location.reload();
  const addBag=e.target.closest('[data-add-activity-bag]');if(addBag){addToBag(addBag.dataset.addActivityBag);return;}
  const removeBag=e.target.closest('[data-remove-activity-bag]');if(removeBag){state.printQueue.splice(Number(removeBag.dataset.removeActivityBag),1);save();renderQueue();updateCounts();return;}
  if(e.target.closest('[data-print-everything]'))return printCombined();
  const related=e.target.closest('[data-resource-activities]');if(related){const found=units().filter(u=>u.relatedResources.includes(related.dataset.resourceActivities));$('#resourceDialog').close();if(found.length===1)return open(found[0].id);if(found.length){resourceFilter=related.dataset.resourceActivities;weekFilter='all';templateFilter='all';search='';window.nafsLearning.setSelection(found[0].grade,found[0].subject);catalogContext=found[0].grade+':'+found[0].subject;go('games');}return;}
  if(view!=='activity')return;
  const mode=e.target.closest('[data-activity-mode]');if(mode)return open(mode.dataset.unitId,mode.dataset.activityMode);
  const key=e.target.closest('[data-sheet-key]');if(key){sheetKey=key.dataset.sheetKey==='teacher';return draw();}
  const printButton=e.target.closest('[data-print-activity]');if(printButton){
   if(printButton.disabled)return;const label=printButton.innerHTML,removed=[];printButton.disabled=true;printButton.textContent='جارٍ تجهيز الطباعة…';
   try{await window.NafsPrintBrand.ready(document);document.body.classList.add('printing-activity');$$('.activity-sheet details').forEach(d=>{removed.push([d,d.open]);d.open=true;});window.print();}
   catch{toast('تعذّر تجهيز الطباعة. تحقق من الاتصال ثم أعد المحاولة.');}
   finally{removed.forEach(([d,was])=>d.open=was);document.body.classList.remove('printing-activity');printButton.disabled=false;printButton.innerHTML=label;}return;
  }
  const copy=e.target.closest('[data-copy-activity]');if(copy){try{await navigator.clipboard.writeText(activityUrl(unitById(copy.dataset.copyActivity)));toast('نُسخ رابط النشاط. افتحه للعودة إلى النشاط نفسه.');}catch{toast('تعذّر النسخ التلقائي. يمكنك نسخ الرابط من شريط العنوان.');}return;}
  const coach=e.target.closest('[data-activity-coach]');if(coach)return window.nafsLearning.openCoach(coach.dataset.activityCoach);
  const a=state.active,u=unitById(a?.unitId);if(!a)return;
  const action=e.target.closest('[data-play-action]');if(action)return act(action.dataset.playAction);if(a.done)return;
  const choice=e.target.closest('[data-play-choice]');if(choice){const id=a.ids[a.index];if(a.responses[id]?.locked)return;a.responses[id]={choice:Number(choice.dataset.playChoice),locked:false};save();draw();return;}
  const box=e.target.closest('[data-open-box]');if(box){a.index=Number(box.dataset.openBox);a.boxOpen=true;save();draw();return;}
  const left=e.target.closest('[data-link-left]');if(left){a.chosen=Number(left.dataset.linkLeft);a.feedback='';save();draw();return;}
  const right=e.target.closest('[data-link-right]');if(right&&a.chosen!==null){a.attempts++;const i=Number(right.dataset.linkRight);if(a.matched.includes(i))return;const explanation=pairs(u)[a.chosen]?.[2]||'';if(a.chosen===i){a.matched.push(i);a.chosen=null;a.feedback='مطابقة صحيحة. '+explanation+' أكمل الأزواج المتبقية.';a.feedbackOk=true;if(a.matched.length===pairs(u).length)complete(a,u);}else{a.feedback='هذه البطاقتان لا تتطابقان. '+explanation+' اختر البطاقة المناسبة بناءً على هذا الشرح.';a.feedbackOk=false;}save();draw();focusPlay(a.done?'.activity-result h2':'.play-feedback');return;}
  const up=e.target.closest('[data-step-up]'),down=e.target.closest('[data-step-down]');if(up||down){const i=Number(up?up.dataset.stepUp:down.dataset.stepDown),j=i+(up?-1:1);moveStep(a,i,j);const same=area.querySelector(`[data-step-${up?'up':'down'}="${j}"]`),opposite=area.querySelector(`[data-step-${up?'down':'up'}="${j}"]`);(same&&!same.disabled?same:opposite)?.focus({preventScroll:true});return;}
  const statement=e.target.closest('[data-statement]');if(statement){a.chosen=Number(statement.dataset.statement);a.feedback='';save();draw();return;}
  const paint=e.target.closest('[data-paint]');if(paint){const i=Number(paint.dataset.paint);a.cells=a.cells.includes(i)?a.cells.filter(x=>x!==i):[...a.cells,i];a.feedback='';save();draw();}
 });
 area.addEventListener('change',e=>{if(view!=='activity'||!state.active||e.target.dataset.place===undefined)return;state.active.digits[Number(e.target.dataset.place)]=Number(e.target.value);save();draw();});
 area.addEventListener('input',e=>{if(view!=='activity'||e.target.id!=='labValue'||!state.active)return;const a=state.active;a.value=e.target.value;save();const left=a.value===''?null:a.a*Number(a.value)+a.b;$('#labLeft').textContent=left===null?'؟':ar(left);$('.balance-equal').textContent=left===null?'=':left===a.c?'=':left>a.c?'>':'<';$('.balance-lab').classList.toggle('balanced',left===a.c);});
 area.addEventListener('dragstart',e=>{const step=e.target.closest('[data-drag-step]');if(step&&view==='activity'){dragIndex=Number(step.dataset.dragStep);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(dragIndex));}});
 area.addEventListener('dragend',()=>{dragIndex=null;});
 area.addEventListener('dragover',e=>{if(e.target.closest('[data-drag-step]'))e.preventDefault();});
 area.addEventListener('drop',e=>{const step=e.target.closest('[data-drag-step]');if(step&&dragIndex!==null&&state.active?.mode==='order'&&!state.active.done){e.preventDefault();moveStep(state.active,dragIndex,Number(step.dataset.dragStep));dragIndex=null;}});
 function migrateLegacy(a){
  if(!a||a.unitId||!ctx()?.bank)return a;const u=units().find(u=>u.grade===a.grade&&u.subject===a.subject&&(a.kind==='number'?u.kind==='number':u.kind===a.kind&&u.packId===a.packId));if(!u)return null;
  const next=makeRound(u,a.kind);for(const key of ['started','done','attempts','assisted','feedback','chosen','matched','right','order','checked'])if(a[key]!==undefined)next[key]=a[key];
  if(a.kind==='number'){const fixed=core.fromSeed(u.grade,core.toSeed(a));if(fixed){Object.assign(next,fixed);if(a.model==='place')next.digits=a.digits;if(a.model==='fraction')next.cells=a.cells;if(a.model==='equation')next.value=a.value;}}
  return validActive(next)?next:null;
 }
 function validateBackupState(raw){
  if(!catalogData||!packs||!ctx()?.bank)throw Error('activities-bank-unavailable');
  const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  if(raw?.version!==1||!Array.isArray(raw.history)||raw.history.length>60||raw.history.some(h=>!historyValid(h)||!Number.isSafeInteger(h.time)||h.time<0||h.grade==='g3'&&h.subject==='science'||h.score!=null&&(!Number.isInteger(h.score)||h.score<0||!Number.isInteger(h.total)||h.total<1||h.score>h.total)||h.unitId&&(!unitById(h.unitId)||unitById(h.unitId).grade!==h.grade||unitById(h.unitId).subject!==h.subject||!unitById(h.unitId).modes.includes(h.mode))))throw Error('invalid-game-backup');
  const active=raw.active&&!raw.active.unitId?migrateLegacy(raw.active):raw.active||null;
  if(raw.active&&(!active||!validActive(active)))throw Error('invalid-game-backup');
  if(raw.drafts!=null&&!object(raw.drafts)||raw.printQueue!=null&&!Array.isArray(raw.printQueue))throw Error('invalid-game-backup');
  const drafts=raw.drafts||{},printQueue=raw.printQueue||[];
  if(Object.keys(drafts).length>8||Object.entries(drafts).some(([key,a])=>!validActive(a)||key!==a.unitId+':'+a.mode)||printQueue.length>12||printQueue.some(q=>{const u=unitById(q?.unitId);return !u||!u.modes.includes(q.mode)||q.seed&&(u.kind!=='number'||!core.fromSeed(u.grade,q.seed));}))throw Error('invalid-game-backup');
  return JSON.parse(JSON.stringify({version:1,history:raw.history,active,drafts,printQueue}));
 }
 function prepareState(){
  if(state.active&&!state.active.unitId)state.active=migrateLegacy(state.active);if(state.active&&!validActive(state.active))state.active=null;
  state.drafts=Object.fromEntries(Object.entries(state.drafts||{}).filter(([,a])=>validActive(a)).slice(0,8));state.printQueue=(Array.isArray(state.printQueue)?state.printQueue:[]).filter(q=>{const u=unitById(q?.unitId);return u&&u.modes.includes(q.mode)&&(!q.seed||u.kind==='number'&&core.fromSeed(u.grade,q.seed));}).slice(0,12);
 }
 function addToBag(id){const u=unitById(id);if(!u)return;prepareState();const entry={unitId:id,mode:currentMode(u),seed:u.kind==='number'?core.toSeed(numberState(u)):null};
  if(state.printQueue.some(q=>q.unitId===entry.unitId&&q.mode===entry.mode&&q.seed===entry.seed)){toast('هذه الورقة موجودة في حقيبة الطباعة.');return;}
  if(state.printQueue.length>=12){toast('تضم الحقيبة ١٢ ورقة نشاط. اطبعها أو أزل ورقة لإضافة أخرى.');return;}state.printQueue.push(entry);save();updateCounts();toast(state.printQueue.some(q=>bagKey(q)===bagKey(entry))?'أضيفت نسخة الطالب إلى حقيبة الطباعة.':'امتلأت الحقيبة في تبويب آخر. أزل ورقة ثم أعد المحاولة.');
 }
 function bagSummary(resourceCount){return `<section class="print-bag-summary" aria-label="ملخص حقيبة الطباعة"><div><h2>حقيبتك في مكان واحد</h2><div class="print-bag-counts"><span>الموارد المختارة: <b>${ar(resourceCount)}</b></span><span>أوراق الأنشطة: <b>${ar(state.printQueue.length)}</b></span></div><p>نسخ الطالب فقط، وتُطبع أوراق الأنشطة مع الموارد المختارة في حقيبة واحدة.</p></div><div class="print-bag-actions"><button class="button primary" data-print-everything>${icon('print')}طباعة الحقيبة كاملة / حفظ PDF</button></div></section>`;}
 function bagMarkup(){prepareState();return state.printQueue.length?`<section class="activity-bag"><div class="learn-section-heading"><div><h2>أوراق الأنشطة التفاعلية</h2><p>نفس المحتوى وطريقة اللعب. نسخ الطالب فقط.</p></div></div><div class="queue-list">${state.printQueue.map((q,i)=>{const u=unitById(q.unitId);return `<div class="queue-row"><span>${ar(i+1)}</span><div><h3>${esc(u.title)}</h3><small>${grades[u.grade]} · ${templates[q.mode].title}${q.seed?' · نسخة بأعداد محفوظة':''}</small></div><button data-activity-open="${u.id}" data-open-mode="${q.mode}" data-open-seed="${q.seed||''}">افتح النشاط</button><button data-remove-activity-bag="${i}">إزالة</button></div>`;}).join('')}</div></section>`:'';}
 function printCombined(){prepareState();const sheets=state.printQueue.map(q=>{const u=unitById(q.unitId);return worksheet(u,{articleOnly:true,key:false,mode:q.mode,model:q.seed?core.fromSeed(u.grade,q.seed):null});}).join('');const original=saved.queue.map(id=>resources.find(r=>r.id===id)).filter(Boolean).flatMap(r=>r.pages.map(p=>`<section class="original-print-page"><img src="${new URL('pages/'+r.source+'/'+p+'.webp',location.href).href}" alt="${esc(r.title)}"></section>`)).join('');if(!sheets&&!original)return;
  const win=window.open('','_blank');if(!win){toast('اسمح بفتح نافذة الطباعة، أو اطبع الورقة منفردة.');return;}
  win.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>حقيبة نافس · نسخ الطالب</title><link rel="stylesheet" href="${new URL('experience.css?v=12',location.href).href}"><link rel="stylesheet" href="${new URL('question-visuals.css?v=1',location.href).href}"><style>body{padding:20px}.standalone-print-tools{padding:15px;display:flex;align-items:center;justify-content:center;gap:20px;margin-bottom:20px;background:white}.activity-sheet{margin-bottom:25px;break-after:page}.original-print-page{max-width:850px;margin:20px auto;background:white;break-after:page}.original-print-page img{display:block;width:100%;height:auto}@media print{body{padding:0}.standalone-print-tools{display:none}.activity-sheet{margin:0;break-after:page}.original-print-page{margin:0;break-after:page}.original-print-page img{max-height:266mm;object-fit:contain}.activity-sheet:last-child,.original-print-page:last-child{break-after:auto}}</style></head><body><div class="standalone-print-tools"><button class="button primary" id="printNow" disabled>جارٍ تجهيز الصفحات…</button><span>حقيبة الطالب · الأنشطة والمراجع</span></div>${sheets}${original}</body></html>`);win.document.close();const styleReady=Promise.all([...win.document.querySelectorAll('link[rel="stylesheet"]')].map(stylesheet=>stylesheet.sheet?Promise.resolve():new Promise((resolve,reject)=>{stylesheet.addEventListener('load',resolve,{once:true});stylesheet.addEventListener('error',reject,{once:true});})));Promise.all([styleReady,window.NafsPrintBrand?.ready(win.document)||Promise.reject(Error('print-identity')),...[...win.document.images].map(i=>i.decode())]).then(async()=>{await win.document.fonts.ready;if(win.closed)return;const b=win.document.getElementById('printNow');b.disabled=false;b.textContent='طباعة / حفظ PDF';b.onclick=()=>win.print();}).catch(()=>{if(!win.closed)win.document.getElementById('printNow').textContent='تعذّر تجهيز الصفحات أو تنسيقها. أعد فتح الحقيبة.';});
 }
 const previousQueue=renderQueue;renderQueue=function(){
  previousQueue();if(!catalogData||!ctx()?.bank)return;prepareState();
  if(!state.printQueue.length)return;
  const printView=$('#printView'),resourceCount=saved.queue.filter(id=>resources.some(r=>r.id===id)).length;
  if(!resourceCount)printView.innerHTML='';
  printView.insertAdjacentHTML('afterbegin',bagSummary(resourceCount));
  printView.insertAdjacentHTML('beforeend',bagMarkup());
  // Keep the existing resource-export nodes and their handlers. Their scope is
  // now explicit and secondary to the single combined-bag action above.
  const download=printView.querySelector('#downloadBundle');
  if(download){download.classList.remove('primary');download.classList.add('light');download.innerHTML=icon('download')+'تنزيل الموارد فقط PDF';}
  printView.querySelector('.print-toolbar')?.classList.add('resource-only-toolbar');
 };
 const previousCounts=updateCounts;updateCounts=function(){previousCounts();const n=saved.queue.length+(Array.isArray(state.printQueue)?state.printQueue.length:0);$('#queueCount').textContent=ar(n);$('#printCountPill').textContent=ar(n);};
 window.addEventListener('afterprint',()=>document.body.classList.remove('printing-activity'));
 window.renderNafsHome=home;window.renderNafsGames=catalog;window.renderNafsActivity=draw;
 window.nafsActivities={units,open,catalog,questions,worksheet,templates,validActive,markAssistance,setWeek:w=>{weekFilter=String(w);resourceFilter=null;templateFilter='all';search='';go('games');},getWeek:()=>weekFilter,getActive:()=>state.active};
 window.nafsGames={whenSaved:()=>activityStore.whenSaved(),whenReady:async()=>{await catalogPromise;if(!catalogData||!packs)throw Error('activities-bank-unavailable');},validateState:validateBackupState,getState:()=>JSON.parse(JSON.stringify(state)),setState:s=>{if(s?.version!==1||!Array.isArray(s.history))return;state={version:1,history:s.history.filter(historyValid).slice(-60),active:s.active&&typeof s.active==='object'?s.active:null,drafts:s.drafts&&typeof s.drafts==='object'?s.drafts:{},printQueue:Array.isArray(s.printQueue)?s.printQueue:[]};if(catalogData&&ctx()?.bank)prepareState();const saving=save({replace:true});if(['home','games','activity'].includes(view))renderLearning();return saving;},launch:kind=>{const u=units().find(u=>u.grade===ctx().grade&&u.subject===ctx().subject&&u.kind===kind);if(u)open(u.id);else{templateFilter=templates[kind]?kind:'all';go('games');}}};
 // Hydrate related activities in place when a direct resource URL opens before
 // the catalogs finish loading. Keep the viewed PDF page and modal focus.
 function refreshRelatedResourceButton(){
  if(typeof currentResource==='undefined'||!currentResource||!$('#resourceDialog')?.open)return;
  let button=$('#relatedActivityButton');if(!button){button=document.createElement('button');button.id='relatedActivityButton';button.type='button';button.className='button primary';$('.dialog-actions').prepend(button);}
  const rows=units().filter(u=>u.relatedResources.includes(currentResource.id));button.hidden=Boolean(typeof answerMode!=='undefined'&&answerMode)||!rows.length;button.dataset.resourceActivities=currentResource.id;button.textContent='الأنشطة المرتبطة ('+ar(rows.length)+')';
 }
 const originalOpen=openResource;openResource=function(id,asAnswer=false){originalOpen(id,asAnswer);refreshRelatedResourceButton();};
 window.addEventListener('nafs-activities-ready',refreshRelatedResourceButton);
 window.addEventListener('nafs-learning-hydrated',refreshRelatedResourceButton);
 window.addEventListener('nafs-video-open',event=>{
  const {kind,id,videoId,skillTags}=event.detail||{},a=state.active,normalizeSkill=window.NafsVideoCore?.normalize;
  if(!validActive(a)||typeof videoId!=='string'||!videoId||!Array.isArray(skillTags)||typeof normalizeSkill!=='function')return;
  const ids=kind==='activity'&&id===a.unitId?a.ids:kind==='question'&&a.ids.includes(id)?[id]:[];
  const skills=new Set(skillTags.filter(skill=>typeof skill==='string'&&skill).map(normalizeSkill));
  markAssistance(ids.filter(id=>{const q=window.nafsLearning.questionById(id);return q&&skills.has(normalizeSkill(q.skill));}));
 });
 // Keep a previous activity when moving to its sheet; selecting another activity starts that activity.
 window.addEventListener('storage',e=>{if(e.key!==KEY||!e.newValue)return;try{
  const incoming=JSON.parse(localStorage.getItem(KEY)||e.newValue);if(incoming.version!==1||!Array.isArray(incoming.history))return;const raw=activityStore.overlay(incoming);
  // Keep a tab's in-progress board stable. Re-rendering a different incoming
  // activity would save this tab's route again and cause a cross-tab write loop.
  state=mergeActivities(raw,{keepBoard:view==='activity'});activityBaseline=JSON.parse(JSON.stringify(raw));
  if(catalogData&&ctx()?.bank)prepareState();updateCounts();
  const focused=document.activeElement,editing=Boolean(focused?.closest?.('#learningArea')&&(['INPUT','TEXTAREA','SELECT'].includes(focused.tagName)||focused.isContentEditable));
  if(['home','games'].includes(view)&&!editing)renderLearning();else if(view==='print')renderQueue();
 }catch{}});
})();
