'use strict';
(() => {
 const KEY=window.nafsSession?.storageKey('nafs-learning-v2')||'nafs-learning-v2:guest', area=$('#learningArea'), gradeIds=['g3','g6','g9'];
 const initial=()=>({version:2,grade:'g3',subject:'math',answers:{},sessions:[],active:null,week:1});
 let learn=initial(),bank=null,bankError=false,coachId=null,coachOrigin=null,lastResult=null,setupMode='practice',practiceScreen='auto';
 let learningBaseline=initial(),pendingSelection=null;
 const labels={practice:'تدريب موجه',diagnostic:'استكشاف المهارات',test:'اختبار تدريبي',review:'مراجعة الأخطاء'};
 const subjectNames={math:'الرياضيات',reading:'القراءة',science:'العلوم'};
 const letters=['أ','ب','ج','د'];
 const questionCount=n=>n===1?'سؤال واحد':n===2?'سؤالان':ar(n)+(n<=10?' أسئلة':' سؤالًا');
 function mergeBanks(base,addition,retest,practice){
  if(!Array.isArray(base?.questions)||base.questions.length!==180||!Array.isArray(addition?.questions)||!Array.isArray(retest?.questions)||!Array.isArray(retest?.skillGroups)||!Array.isArray(practice?.questions))throw Error('invalid-learning-bank');
  const skillIds=new Map();for(const group of retest.skillGroups){if(typeof group.id!=='string'||!Array.isArray(group.questionIds))throw Error('invalid-skill-map');for(const id of group.questionIds){if(skillIds.has(id))throw Error('duplicate-skill-link');skillIds.set(id,group.id);}}
  const evidenceIds=new Map();for(const group of retest.equivalentEvidence||[])for(const id of group)evidenceIds.set(id,group[0]);
  const core=[...base.questions,...addition.questions].map(q=>({...q,skillId:q.skillId||skillIds.get(q.id)||'skill-'+q.id,evidenceId:evidenceIds.get(q.id)||q.id}));
  const retrieval=core.find(q=>q.id==='test-g6-reading-11'),sameFact=core.find(q=>q.id==='test-g6-reading-14');if(retrieval&&sameFact){sameFact.skill=retrieval.skill;sameFact.group=retrieval.group;}
  const byId=new Map(core.map(q=>[q.id,q]));if(byId.size!==core.length)throw Error('duplicate-question');
  const newPractice=practice.questions.map(q=>{const anchor=byId.get(q.referenceQuestionId);if(!anchor||byId.has(q.id)||q.reassessment)throw Error('invalid-practice-link');return {...q,grade:anchor.grade,subject:anchor.subject,skill:anchor.skill,group:anchor.group,skillId:anchor.skillId,resource:anchor.resource,passage:q.passage||null,stimulus:q.stimulus||null,sourcePage:null,reviewedPdf:false,origin:'platform-original',evidenceId:q.id};});
  const extra=retest.questions.map(q=>{const anchor=byId.get(q.baseQuestionId);if(!anchor||byId.has(q.id))throw Error('invalid-reassessment-link');return {...anchor,...q,grade:anchor.grade,subject:anchor.subject,skill:anchor.skill,group:anchor.group,skillId:anchor.skillId,resource:anchor.resource,passage:q.passage||null,stimulus:q.stimulus||null,sourcePage:null,reviewedPdf:false,origin:'platform-original',reassessment:true,evidenceId:q.id};});
  const questions=[...core,...newPractice,...extra],passages={...base.passages,...addition.passages,...retest.passages,...practice.passages};
  if(new Set(questions.map(q=>q.id)).size!==questions.length||questions.some(q=>!gradeIds.includes(q.grade)||!subjectNames[q.subject]||q.grade==='g3'&&q.subject==='science'||typeof q.question!=='string'||!Array.isArray(q.options)||q.options.length!==4||new Set(q.options).size!==4||!Number.isInteger(q.correct)||q.correct<0||q.correct>3||q.passage&&!passages[q.passage]))throw Error('invalid-question');
  return {...base,questions,passages,activityUnits:Array.isArray(addition.activityUnits)?addition.activityUnits:[],reassessmentReady:true};
 }
 const bankFiles=['questions.json?v=5','supplemental-questions.json?v=1','reassessment.json?v=2','practice-extension.json?v=1'];
 async function bankJSON(path){
  const controller=typeof AbortController==='function'?new AbortController():null;let timer;
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller?.abort();reject(Error('learning-resource-timeout'));},15000);});
  try{return await Promise.race([(async()=>{const r=await fetch(path,controller?{signal:controller.signal}:undefined);if(!r.ok)throw Error('learning-resource-unavailable');return r.json();})(),deadline]);}
  finally{clearTimeout(timer);}
 }
 let bankPromise=Promise.all(bankFiles.map(bankJSON)).then(([base,addition,retest,practice])=>{
  bank=mergeBanks(base,addition,retest,practice);
  try{const raw=JSON.parse(localStorage.getItem(KEY)||'null');if(raw?.version===2)learn=validateLearning(raw);}catch{toast('تعذّر استعادة متابعة التعلم. يمكنك بدء جولة جديدة.');}
  learningBaseline=JSON.parse(JSON.stringify(learn));
  // A direct resource can select its path before the bank is ready. Apply
  // that intent only after loading existing progress, never over an empty
  // initial state that would erase the durable answers and rounds.
  if(pendingSelection){Object.assign(learn,pendingSelection);pendingSelection=null;save();}
  if(practiceScreen==='auto')practiceScreen=learn.active?(learn.active.finished?'result':'round'):'setup';
  window.dispatchEvent(new Event('nafs-learning-hydrated'));
  if(['home','practice','progress','coach','games','activity','improvement'].includes(view)&&data)render();
 }).catch(()=>{bankError=true;window.dispatchEvent(new Event('nafs-learning-failed'));if(data&&area&&!area.hidden)renderLearning();});
 async function whenReady(){await bankPromise;if(!bank)throw Error('learning-bank-unavailable');}
 const answerKey=a=>[a.time,a.correct,a.assisted].join(':');
 const sessionKey=s=>s.source==='activity'&&s.roundId?'activity:'+s.roundId:JSON.stringify([s.time,s.grade,s.subject,s.mode,s.score,s.total,s.assisted||0]);
 function mergeRows(base,local,remote,key,limit){
  const before=new Set(base.map(key)),current=new Set(local.map(key)),removed=new Set(base.filter(row=>!current.has(key(row))).map(key));
  const rows=new Map(remote.filter(row=>!removed.has(key(row))).map(row=>[key(row),row]));
  for(const row of local)if(!before.has(key(row)))rows.set(key(row),row);
  return [...rows.values()].sort((a,b)=>a.time-b.time).slice(-limit);
 }
 function mergeLearning(remote,{keepRound=false,base=learningBaseline,local=learn}={}){
  const answers={};
  for(const id of new Set([...Object.keys(remote.answers),...Object.keys(local.answers)])){
   const rows=mergeRows(base.answers[id]||[],local.answers[id]||[],remote.answers[id]||[],answerKey,5);if(rows.length)answers[id]=rows;
  }
  const localRoundChanged=JSON.stringify(local.active)!==JSON.stringify(base.active);
  return {...local,answers,sessions:mergeRows(base.sessions,local.sessions,remote.sessions,sessionKey,60),active:keepRound||localRoundChanged?local.active:remote.active};
 }
 const copyLearning=value=>JSON.parse(JSON.stringify(value));
 const learningStore=window.NafsStateStore.create({
  key:KEY,normalize:raw=>raw?.version===2&&bank?validateLearning(raw):null,
  merge:(base,local,remote)=>mergeLearning(remote,{base,local}),
  onCommit(durable){if(JSON.stringify(durable.active)===JSON.stringify(learn.active))durable.active=learn.active;learn=durable;learningBaseline=copyLearning(learn);window.dispatchEvent(new Event('nafs-state-change'));updateCounts();},
  onError(reason){toast(reason==='queue-full'?'توقّف الحفظ التلقائي مؤقتًا. صدّر متابعة هذه الجلسة قبل إغلاق الصفحة، ثم استعدها عند توفر الحفظ.':'تعذّر حفظ متابعة التعلم. صدّر نسخة احتياطية للاحتفاظ بنتيجتك.');},
 });
 const save=({replace=false}={})=>{
  if(!bank)return Promise.resolve(false);
  const operation={base:copyLearning(learningBaseline),local:copyLearning(learn),replace};learningBaseline=copyLearning(learn);
  return learningStore.write(operation);
 };
 function selectPath(grade,subject){
  if(!gradeIds.includes(grade)||!subjectNames[subject]||grade==='g3'&&subject==='science')return;
  learn.grade=grade;learn.subject=subject;
  if(!bank){pendingSelection={...pendingSelection,grade,subject};return bankPromise.then(()=>bank?learningStore.whenSaved():false);}
  return save();
 }
 function stateSnapshot(){
  if(!bank)try{const raw=JSON.parse(localStorage.getItem(KEY)||'null');if(raw?.version===2)return JSON.parse(JSON.stringify({...raw,...pendingSelection}));}catch{}
  return JSON.parse(JSON.stringify(learn));
 }
 function questionById(id){return bank?.questions.find(q=>q.id===id);}
 function available(subject=learn.subject){return bank.questions.filter(q=>q.grade===learn.grade&&q.subject===subject&&!q.reassessment);}
 function historyFor(q){return learn.answers[q.id]||[];}
 function latest(q){return historyFor(q).at(-1);}
 function gradeQuestions(){return bank.questions.filter(q=>q.grade===learn.grade);}
 function progress(subject){const rows=(subject?available(subject):gradeQuestions()).filter(q=>latest(q));const correct=rows.filter(q=>latest(q).correct&&!latest(q).assisted).length;return {total:rows.length,correct,pct:rows.length?Math.round(correct/rows.length*100):0};}
 // Review every attempted item in the path, including follow-up alternatives.
 // General practice still uses available(), preserving the reserved bank.
 function wrongQuestions(subject){return gradeQuestions().filter(q=>(!subject||q.subject===subject)&&latest(q)&&!latest(q).correct);}
 function groupStats(questions=available()){const out={};for(const q of questions){const a=latest(q);if(!a)continue;const g=out[q.group]??={name:q.group,n:0,correct:0};g.n++;g.correct+=a.correct&&!a.assisted?1:0;}return Object.values(out).map(g=>({...g,pct:Math.round(g.correct/g.n*100)})).sort((a,b)=>a.pct-b.pct);}
 function safeText(s,max=100){return typeof s==='string'?s.slice(0,max):'';}
 function validateLearning(raw){
  const clean=initial();clean.grade=gradeIds.includes(raw.grade)?raw.grade:'g3';clean.subject=['math','reading','science'].includes(raw.subject)&&!(clean.grade==='g3'&&raw.subject==='science')?raw.subject:'math';clean.week=Number.isInteger(raw.week)&&raw.week>=1&&raw.week<=10?raw.week:1;
  if(raw.answers&&typeof raw.answers==='object')for(const [id,rows] of Object.entries(raw.answers)){if(!questionById(id)||!Array.isArray(rows))continue;clean.answers[id]=rows.filter(a=>typeof a?.correct==='boolean'&&typeof a?.assisted==='boolean'&&Number.isFinite(a.time)).slice(-5).map(a=>({correct:a.correct,assisted:a.assisted,time:a.time}));}
  clean.sessions=Array.isArray(raw.sessions)?raw.sessions.filter(s=>gradeIds.includes(s?.grade)&&subjectNames[s?.subject]&&labels[s?.mode]&&Number.isFinite(s?.time)&&Number.isInteger(s?.score)&&Number.isInteger(s?.total)&&s.total>0&&s.total<=100&&s.total<=bank.questions.filter(q=>q.grade===s.grade&&q.subject===s.subject).length&&s.score>=0&&s.score<=s.total).slice(-60).map(s=>({grade:s.grade,subject:s.subject,mode:s.mode,time:s.time,score:s.score,total:s.total,assisted:Math.max(0,Math.min(Number(s.assisted)||0,s.total)),...(s.source==='activity'?{source:'activity',activityId:safeText(s.activityId,120),roundId:safeText(s.roundId,160),activityMode:safeText(s.activityMode,30)}:{})})):[];
  const a=raw.active;if(a&&gradeIds.includes(a.grade)&&subjectNames[a.subject]&&labels[a.mode]&&Array.isArray(a.ids)&&a.ids.length>0&&a.ids.length<=100&&new Set(a.ids).size===a.ids.length&&a.ids.every(id=>{const q=questionById(id);return q&&q.grade===a.grade&&q.subject===a.subject;})){
   clean.active={orders:{},grade:a.grade,subject:a.subject,mode:a.mode,ids:a.ids,index:Math.min(Math.max(Math.trunc(Number(a.index)||0),0),a.ids.length-1),responses:{},hints:{},started:Number(a.started)||Date.now(),finished:Boolean(a.finished)};
   if(a.focus){const anchor=questionById(a.focus.questionId);if(anchor&&!anchor.reassessment&&['practice','reassessment'].includes(a.focus.purpose)&&anchor.grade===a.grade&&anchor.subject===a.subject&&a.ids.every(id=>questionById(id).skillId===anchor.skillId))clean.active.focus={questionId:anchor.id,purpose:a.focus.purpose,...(a.focus.repeat===true&&a.focus.purpose==='practice'?{repeat:true}:{})};}
   for(const id of a.ids){const order=a.orders?.[id];if(Array.isArray(order)&&order.length===4&&new Set(order).size===4&&order.every(i=>Number.isInteger(i)&&i>=0&&i<4))clean.active.orders[id]=order;const r=a.responses?.[id];if(r&&Number.isInteger(r.choice)&&r.choice>=0&&r.choice<4)clean.active.responses[id]={choice:r.choice,locked:Boolean(r.locked),recorded:Boolean(r.recorded)};if(a.hints?.[id]===true)clean.active.hints[id]=true;}
  }return clean;
 }
 function numberSpan(s){
  if(window.NafsText)return window.NafsText.format(s);
  const raw=String(s),rx=/[([{√∛∜|+\-−±]*[0-9٠-٩A-Za-z\u0370-\u03ff\u2070-\u209f²³¹][0-9٠-٩A-Za-z\u0370-\u03ff\u2070-\u209f²³¹٫٬.,+\-−±×÷=<>≤≥≠≈/%°^()[\]{}√∛∜|!: \t]*/gu;
  let out='',at=0;for(const match of raw.matchAll(rx)){const expression=match[0].replace(/[ \t,.:]+$/,'');out+=esc(raw.slice(at,match.index))+'<bdi dir="ltr">'+esc(expression)+'</bdi>'+esc(match[0].slice(expression.length));at=match.index+match[0].length;}return out+esc(raw.slice(at));
 }
 function titleBlock(kicker,title,desc,actions=''){return `<div class="learn-heading"><div><span class="eyebrow dark">${kicker}</span><h1>${title}</h1><p>${desc}</p></div>${actions}</div>`;}
 function gradePicker(){return `<div class="grade-picker" role="group" aria-label="اختر الصف">${gradeIds.map(g=>`<button data-grade="${g}" aria-pressed="${learn.grade===g}" class="${learn.grade===g?'selected':''}">${grades[g]}</button>`).join('')}</div>`;}
 function subjectPicker(){return `<div class="subject-picker" role="group" aria-label="اختر المادة">${Object.entries(subjectNames).filter(([s])=>!(learn.grade==='g3'&&s==='science')).map(([s,n])=>`<button data-subject="${s}" class="${learn.subject===s?'selected':''}" aria-pressed="${learn.subject===s}">${icon(subjectIcons[s])}${n}</button>`).join('')}</div>`;}
 function sessionBanner(){return learn.active&&!learn.active.finished?`<div class="resume-banner"><span>${icon('test')}لديك جولة محفوظة: ${grades[learn.active.grade]} · ${subjects[learn.active.subject]}</span><button class="text-button" data-do="resume">متابعة الجولة ${icon('arrow')}</button></div>`:'';}
 function home(){if(window.renderNafsHome)window.renderNafsHome();}
 let practicePathExpanded=false;
 function practicePathPicker(){
  // Read native details state before a selection redraw removes its DOM.
  const current=area.querySelector('details#practicePath');
  if(current)practicePathExpanded=current.open;
  return `<details class="catalog-context" id="practicePath" ${practicePathExpanded?'open':''}><summary class="catalog-context-summary"><span class="catalog-context-label">تتعلّم الآن</span><strong>${grades[learn.grade]} · ${subjectNames[learn.subject]}</strong><span class="catalog-context-edit">تغيير ${icon('chevron')}</span></summary><div class="journey-context catalog-context-panel"><div class="journey-field"><span class="journey-label"><b>١</b>اختر صفّك</span>${gradePicker()}</div><div class="journey-field"><span class="journey-label"><b>٢</b>اختر المادة</span>${subjectPicker()}</div></div></details>`;
 }
 function practiceSetup(){
  practiceScreen='setup';
  const count=available().length,wrong=wrongQuestions(learn.subject),skills=[...new Map(available().map(q=>[q.skill,q])).values()];
  if(!labels[setupMode]||setupMode==='review'&&!wrong.length)setupMode='practice';
  area.innerHTML=`${titleBlock('تعلّم بالفعل','جولة واحدة. هدف واضح.','راجع صفّك ومادتك، أو اضغط «تغيير»، ثم اختر نوع الجولة لتبدأ.')}${practicePathPicker()}${sessionBanner()}<details class="panel skill-picker"><summary>٣ · اختر مهارة محددة</summary><p>افتح الشرح، ثم التدريب والنشاط والتقويم وخطة المتابعة في مسار واحد.</p><label class="journey-label" for="skillSearch">ابحث عن مهارة</label><input id="skillSearch" type="search" data-private-skill-search placeholder="اكتب اسم المهارة"><div class="skill-picker-list">${skills.map(q=>`<a data-private-skill="${esc(q.skill)}" href="#improvement/${learn.grade}/${learn.subject}/${q.id}" data-improvement-route>${esc(q.skill)} ${icon('arrow')}</a>`).join('')}</div><p data-private-skill-empty hidden>لا توجد مهارة بهذه الكلمة. جرّب كلمة أقصر.</p></details>
  <div class="mode-grid">${[['practice','book','تدرّب وافهم','٥ أسئلة مع تلميحات وتصحيح مباشر وشرح.'],['diagnostic','search','استكشف مهاراتك','٨ أسئلة متنوعة، والنتيجة بعد الانتهاء.'],['test','test','اختبر استعدادك',`${ar(count)} سؤالًا من نموذج المادة، دون إظهار الحل أثناء الاختبار.`],['review','bookmark','راجع أخطاءك',wrong.length?`أسئلة للمراجعة في هذه المادة: ${ar(wrong.length)}.`:'تظهر المراجعة بعد أول إجابة تحتاج إلى تصحيح.']].map(([m,i,t,d])=>`<button type="button" data-mode="${m}" class="mode-card" ${m==='review'&&!wrong.length?'disabled':''}><span class="mode-icon">${icon(i)}</span><h2>${t}</h2><p>${d}</p><span class="mode-start">${m==='review'&&!wrong.length?'لا توجد أخطاء للمراجعة':'ابدأ الجولة '+icon('arrow')}</span></button>`).join('')}</div>
  <p class="learning-note">هذه نماذج دعم مدرسية مستقلة. الاستكشاف مؤشر أولي للتدريب، ولا يُعد تشخيصًا معياريًا أو اختبار نافس الرسمي.</p>`;
 }
 function requestMode(mode){
  if(!labels[mode]||mode==='review'&&!wrongQuestions(learn.subject).length)return;
  setupMode=mode;
  if(learn.active&&!learn.active.finished){practiceScreen='confirm';go('practice',{refresh:true});}
  else start(mode);
 }
 function practiceConfirmation(){
  const prior=learn.active;
  if(!prior||prior.finished)return practiceSetup();
  area.innerHTML=`${titleBlock('جولتك السابقة محفوظة','هل تبدأ جولة جديدة؟','اختر متابعة الجولة السابقة أو بدء الجولة التي طلبتها.')}
  <section class="panel"><h2>الجولة الجديدة: ${labels[setupMode]}</h2><p>${grades[learn.grade]} · ${subjectNames[learn.subject]}</p><h3>الجولة المحفوظة: ${labels[prior.mode]}</h3><p>${grades[prior.grade]} · ${subjectNames[prior.subject]}</p><p>بدء الجديدة يُغلق الجولة غير المكتملة. تبقى المحاولات التي سبق تصحيحها في تقدّمك، ولا تُحتسب الإجابات غير المصححة نتيجةً للجولة.</p>
  <div class="result-actions"><button class="button primary" data-do="replace-start">ابدأ الجولة الجديدة</button><button class="button light" data-do="resume">متابعة الجولة السابقة</button><button class="text-button" data-do="cancel-mode">العودة للاختيارات</button></div></section>`;
 }
 function selectQuestions(mode){
  let rows=mode==='review'?wrongQuestions(learn.subject):available().filter(q=>!q.enrichment||mode==='test');
  if(mode==='test')return rows;
  if(mode==='review')return rows.slice(0,8);
  const stats=groupStats(),weak=stats[0]?.name;
  rows=rows.map(q=>({q,priority:(latest(q)?(!latest(q).correct?40:0):30)+(q.group===weak?8:0)+Math.random()*5})).sort((a,b)=>b.priority-a.priority).map(x=>x.q);
  const grouped=[];const seen=new Set();for(const q of rows)if(!seen.has(q.group)){grouped.push(q);seen.add(q.group);}
  for(const q of rows)if(!grouped.some(x=>x.id===q.id))grouped.push(q);
  return grouped.slice(0,mode==='diagnostic'?8:5);
 }
 // Entering the practice section means choosing a path. Starting/resuming
 // a specific round uses refresh:true and retains its question/result screen.
 const navigateLearningView=go;
 go=function(next,options={}){
  if(next==='practice'&&!options.refresh){practiceScreen='setup';options={...options,refresh:true};}
  return navigateLearningView(next,options);
 };
 function openSetup(mode=setupMode){setupMode=labels[mode]?mode:'practice';practiceScreen='setup';go('practice',{refresh:true});}
 function resumeRound(){if(learn.active){learn.grade=learn.active.grade;learn.subject=learn.active.subject;practiceScreen=learn.active.finished?'result':'round';save();}else practiceScreen='setup';go('practice',{refresh:true});}
 function start(mode=setupMode){
  if(learn.active&&!learn.active.finished){openSetup(mode);return;}
  const rows=selectQuestions(mode);if(!rows.length){toast('لا توجد أسئلة تحتاج إلى مراجعة في هذه المادة.');return;}
  learn.active={grade:learn.grade,subject:learn.subject,mode,ids:rows.map(q=>q.id),index:0,responses:{},hints:{},started:Date.now(),finished:false};practiceScreen='round';lastResult=null;save();go('practice',{refresh:true});
 }
 function startTargeted(ids,options={}){
  if(!bank||!Array.isArray(ids)||!ids.length||ids.length>100||new Set(ids).size!==ids.length)return {started:false,reason:'invalid-questions'};
  const rows=ids.map(questionById);if(rows.some(q=>!q)||rows.some(q=>q.grade!==rows[0].grade||q.subject!==rows[0].subject))return {started:false,reason:'mixed-path'};
  const anchor=options.focusQuestionId?questionById(options.focusQuestionId):null;
  if(options.focusQuestionId&&(!anchor||anchor.reassessment||rows.some(q=>q.skillId!==anchor.skillId)))return {started:false,reason:'invalid-skill'};
  if(learn.active&&!learn.active.finished){toast('لديك جولة محفوظة. أكملها أو أنهها قبل بدء جولة المهارة.');resumeRound();return {started:false,reason:'unfinished-round'};}
  const purpose=options.purpose==='reassessment'?'reassessment':'practice',mode=labels[options.mode]?options.mode:purpose==='reassessment'?'diagnostic':'review';
  learn.grade=rows[0].grade;learn.subject=rows[0].subject;
  learn.active={grade:learn.grade,subject:learn.subject,mode,ids:[...ids],index:0,responses:{},hints:Object.fromEntries((Array.isArray(options.assistedIds)?options.assistedIds:[]).filter(id=>ids.includes(id)).map(id=>[id,true])),started:Date.now(),finished:false,...(anchor?{focus:{questionId:anchor.id,purpose,...(options.repeat===true&&purpose==='practice'?{repeat:true}:{})}}:{})};
  practiceScreen='round';lastResult=null;save();go('practice',{refresh:true});return {started:true};
 }
 window.startNafsResource=async id=>{const r=resources.find(r=>r.id===id);if(!r||r.kind!=='test')return;if(!bank){practiceScreen='setup';go('practice',{refresh:true});await bankPromise;if(!bank||view!=='practice')return;}learn.grade=r.grade;learn.subject=r.subject;setupMode='test';save();if(learn.active&&!learn.active.finished)openSetup('test');else startTargeted(bank.questions.filter(q=>q.resource===id&&!q.reassessment&&!q.referenceQuestionId).map(q=>q.id),{mode:'test'});};
 function record(q,r,s){if(r.recorded)return;r.recorded=true;const rows=learn.answers[q.id]||=[];rows.push({correct:r.choice===q.correct,assisted:Boolean(s.hints[q.id]),time:Date.now()});learn.answers[q.id]=rows.slice(-5);}
 function isAssessment(s){return ['test','diagnostic'].includes(s.mode);}
 function roundLabel(s){return s.focus?(s.focus.repeat?'مراجعة المهارة':s.focus.purpose==='reassessment'?'إعادة قياس المهارة':'تدريب المهارة'):labels[s.mode];}
 function optionOrder(s,q){if(!s.orders)s.orders={};if(!s.orders[q.id]){let a=[0,1,2,3];for(let i=3;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}s.orders[q.id]=a;save();}return s.orders[q.id];}
 function renderQuestion(){
  const s=learn.active;if(!s||s.finished)return practiceSetup();practiceScreen='round';const q=questionById(s.ids[s.index]),r=s.responses[q.id],assessment=isAssessment(s),locked=r?.locked,answered=s.ids.filter(id=>s.responses[id]?.locked||assessment&&s.responses[id]).length,p=bank.passages[q.passage];
  const feedback=locked&&!assessment;
  area.innerHTML=`<div class="session-header"><button class="text-button" data-do="pause">${icon('chevron')}حفظ والعودة</button><button class="text-button" data-do="change-path">تغيير الصف أو المادة</button><span>${roundLabel(s)} · ${grades[s.grade]} · ${subjectNames[s.subject]}</span><span class="session-count">${ar(s.index+1)} <small>من ${ar(s.ids.length)}</small></span></div><div class="session-track"><i style="width:${answered/s.ids.length*100}%"></i></div>
  ${s.focus?`<div class="focused-round-note"><a href="#improvement/${s.grade}/${s.subject}/${s.focus.questionId}" data-improvement-route>خطة المهارة ${icon('arrow')}</a><span>${s.focus.repeat?'مراجعة لأسئلة سبق استخدامها؛ لا تُعد قياسًا مستقلًا.':s.focus.purpose==='reassessment'?(s.ids.some(id=>questionById(id).reassessment)?'أسئلة بديلة بحسب المتابعة المحفوظة. تظهر الحلول بعد الإنهاء.':'إعادة محاولة للأسئلة السابقة؛ لا تقيس وحدها انتقال الفهم إلى أسئلة جديدة.'):'اقرأ التغذية الراجعة ثم انتقل إلى النشاط وإعادة القياس.'}</span></div>`:''}<div class="question-layout ${p?'has-passage':''}">${p?`<aside class="passage-panel"><span class="eyebrow dark">اقرأ ثم أجب</span><h2>${esc(p.title)}</h2><p>${esc(p.body)}</p><span class="source-line">${p.original||p.origin==='platform-original'?'نص تدريبي أصلي للمنصة':`من النص التدريبي في ملفك · ص ${ar(p.page)}`}</span></aside>`:''}<div class="question-column"><section class="question-card"><div class="question-top"><span class="subject-tag ${s.subject}">${subjectNames[s.subject]}</span><span>${assessment?'السؤال '+ar(s.index+1):esc(q.skill)}</span></div>
  <form id="answerForm"><fieldset><legend>${numberSpan(q.question)}</legend>${window.NafsQuestionVisuals?.render(q)||''}<div class="answer-options">${optionOrder(s,q).map((i,pos)=>{const o=q.options[i];return `<label class="answer-option ${r?.choice===i?'chosen':''} ${feedback&&(i===q.correct?'right':r.choice===i?'wrong':'')}"><input type="radio" name="answer" value="${i}" ${r?.choice===i?'checked':''} ${locked&&!assessment?'disabled':''}><span class="option-letter">${letters[pos]}</span><span class="option-copy" ${/^[\s\dxy+n,=.<>−\-()/²]+$/.test(o)?'dir="ltr"':''}>${numberSpan(o)}</span>${feedback&&i===q.correct?'<b class="option-status">✓ الصحيحة</b>':feedback&&r.choice===i?'<b class="option-status">× اختيارك</b>':''}</label>`;}).join('')}</div></fieldset>
  ${!assessment&&!locked?`<div class="question-commands"><button class="button primary" type="submit">تحقق من الإجابة ${icon('check')}</button><button class="text-button" type="button" data-do="hint">${s.hints[q.id]?'التلميح ظاهر':'أحتاج تلميحًا'}</button></div>`:''}</form>
  ${s.hints[q.id]&&!assessment&&!locked?`<div class="hint-box">${icon('info')}<p>${esc(q.hint)}</p></div>`:''}
  ${feedback?`<div class="feedback ${r.choice===q.correct?'correct':'needs-work'}" role="status"><div class="feedback-heading">${icon(r.choice===q.correct?'check':'info')}<h3>${r.choice===q.correct?'إجابة صحيحة. أحسنت المحاولة!':'محاولة مفيدة. لنفهم الحل.'}</h3></div><p>${numberSpan(q.explanation)}</p><div class="feedback-actions"><button class="text-button" data-do="explain">اشرح لي بطريقة أخرى</button>${q.reviewedPdf!==false&&resources.some(r=>r.id===q.resource)?`<button class="text-button" data-open-resource="${q.resource}">عرض المرجع ${icon('file')}</button>`:''}</div></div>`:''}
  <div class="session-navigation"><button class="button light" data-do="previous" ${s.index===0?'disabled':''}>${icon('chevron')}السابق</button><span>${assessment?'تُعرض النتيجة عند الإنهاء':'يمكنك العودة ومراجعة إجاباتك'}</span><button class="button ${s.index===s.ids.length-1?'primary':'light'}" data-do="${s.index===s.ids.length-1?'finish':'next'}" ${!assessment&&!locked?'disabled':''}>${s.index===s.ids.length-1?'إنهاء الجولة':'التالي'} ${icon('arrow')}</button></div>
  <div id="finishNotice" class="finish-notice" hidden></div></section>
  <div class="question-map" aria-label="الانتقال بين أسئلة الجولة">${s.ids.map((id,i)=>`<button data-jump="${i}" class="${i===s.index?'current':''} ${s.responses[id]?'answered':''}" aria-label="السؤال ${ar(i+1)}${s.responses[id]?'، أُجيب عنه':''}" ${i===s.index?'aria-current="step"':''}>${ar(i+1)}</button>`).join('')}</div><p class="source-line">${q.origin==='platform-original'?'سؤال تدريبي أصلي للمنصة · ليس سؤالًا رسميًا':`من ملف الدعم المدرسي، صفحة ${ar(q.sourcePage)} · صياغة رقمية مراجعة`}</p>${feedback?window.nafsVideos?.contextMarkup('question',q.id)||'':''}</div></div>`;
  $('#answerForm').onchange=e=>{const i=Number(e.target.value);if(!Number.isInteger(i)||i<0||i>3||locked&&!assessment)return;s.responses[q.id]={choice:i,locked:assessment,recorded:false};save();$$('.answer-option').forEach(el=>el.classList.toggle('chosen',Number(el.querySelector('input').value)===i));if(assessment)$(`[data-jump="${s.index}"]`).classList.add('answered');};
  $('#answerForm').onsubmit=e=>{e.preventDefault();if(assessment)return;const response=s.responses[q.id];if(!response){toast('اختر إجابة أولًا، ثم اضغط تحقق.');$('input[name="answer"]').focus();return;}response.locked=true;record(q,response,s);save();renderQuestion();$('.feedback')?.scrollIntoView({block:'nearest',behavior:window.nafsUI?.reduceMotion()?'instant':'smooth'});};
 }
 function finish(force=false){
  const s=learn.active;if(!s||s.finished)return;const unanswered=s.ids.filter(id=>!s.responses[id]||!s.responses[id].locked).length;
  if(unanswered&&!force){$('#finishNotice').hidden=false;$('#finishNotice').innerHTML=`<p>بقي ${questionCount(unanswered)} دون إجابة مؤكدة. ستُحتسب ضمن مجموع الجولة إذا أنهيت الآن.</p><button class="button light" data-do="first-unanswered">العودة للأسئلة المتبقية</button><button class="button primary" data-do="finish-force">إنهاء وإظهار النتيجة</button>`;$('#finishNotice').scrollIntoView({block:'nearest'});return;}
  for(const id of s.ids){const q=questionById(id),r=s.responses[id];if(r)record(q,r,s);}
  s.finished=true;practiceScreen='result';const result={grade:s.grade,subject:s.subject,mode:s.mode,time:Date.now(),score:s.ids.filter(id=>s.responses[id]?.choice===questionById(id).correct).length,total:s.ids.length,assisted:s.ids.filter(id=>s.hints[id]).length};learn.sessions.push(result);learn.sessions=learn.sessions.slice(-60);lastResult=result;save();if(!unanswered)void window.NafsMetrics?.record('learning_completed','practice:'+s.started+':'+s.grade+':'+s.subject+':'+s.mode);renderResult();window.scrollTo({top:0,behavior:window.nafsUI?.reduceMotion()?'instant':'smooth'});
 }
 function sessionGroups(s){const out={};for(const id of s.ids){const q=questionById(id),g=out[q.group]??={name:q.group,total:0,score:0};g.total++;if(s.responses[id]?.choice===q.correct)g.score++;}return Object.values(out).sort((a,b)=>a.score/a.total-b.score/b.total);}
 function resultFollowup(s,group){
  const rows=s.ids.map(questionById).filter(q=>q&&q.grade===s.grade&&q.subject===s.subject),focused=questionById(s.focus?.questionId);
  const target=focused&&focused.grade===s.grade&&focused.subject===s.subject&&rows.every(q=>q.skillId===focused.skillId)?focused:rows.find(q=>q.group===group&&s.responses[q.id]?.choice!==q.correct)||rows.find(q=>q.group===group)||rows[0];
  const question=questionById(target?.baseQuestionId)||target;
  // A domain label is too broad to establish a remedial-resource relationship.
  // Offer only the actual source page of this question; original platform items
  // without a source retain their exact skill-plan route instead.
  const resource=question?.reviewedPdf&&Number.isInteger(question.sourcePage)?resources.find(r=>r.id===question.resource&&r.grade===s.grade&&r.subject===s.subject&&r.pages?.includes(question.sourcePage))||null:null;
  return {question,resource,planHash:'#improvement/'+s.grade+'/'+s.subject+(question?'/'+question.id:'')};
 }
 function renderResult(){
  const s=learn.active;if(!s||!s.finished)return practiceSetup();practiceScreen='result';const score=s.ids.filter(id=>s.responses[id]?.choice===questionById(id).correct).length,pct=Math.round(score/s.ids.length*100),unanswered=s.ids.filter(id=>!s.responses[id]).length,groups=sessionGroups(s),weak=groups.find(g=>g.score<g.total),followup=resultFollowup(s,weak?.name||groups[0]?.name),rr=followup.resource;
  area.innerHTML=`${titleBlock('محاولة اكتملت. وفهم يتقدم.','نتيجة جولتك','راجع السبب وراء كل إجابة، ثم اختر خطوتك القادمة.')}<div class="result-hero"><div class="score-circle" style="--score:${pct}%"><div><strong>${ar(pct)}<small>٪</small></strong><span>إجابات صحيحة</span></div></div><div><span class="eyebrow dark">${roundLabel(s)} · ${subjectNames[s.subject]}</span><h2>${unanswered?'أكمل ما بقي لتتضح الصورة.':pct>=80?'بداية قوية. واصل التقدّم.':pct>=50?'تقدّم واضح، والمراجعة تكمله.':'كل خطأ يوضح لك خطوة للتعلّم.'}</h2><p>الإجابات الصحيحة: ${ar(score)} من ${ar(s.ids.length)}. ${unanswered?`أسئلة دون إجابة: ${ar(unanswered)}؛ أكمل مراجعتها قبل تفسير النتيجة.`:''} ${Object.keys(s.hints).length?`عدد الأسئلة التي استُخدم فيها التلميح: ${ar(Object.keys(s.hints).length)}.`:''}</p><div class="result-actions"><button class="button primary" data-do="${score<s.ids.length?'result-review':'new-round'}">${score<s.ids.length?'راجع ما يحتاج تصحيحًا':'اختر جولة جديدة'} ${icon('arrow')}</button><button class="button light" data-do="print-result">طباعة النتيجة ${icon('print')}</button></div></div></div>
  ${window.nafsImprovement?.resultMarkup(s)||''}<div class="result-columns"><section class="panel"><h2>أداؤك حسب المجال في هذه الجولة</h2><div class="skill-list">${groups.map(g=>`<div class="skill-row"><div><b>${esc(g.name)}</b><span>${ar(g.score)} / ${ar(g.total)}</span></div><div class="skill-track"><i style="width:${g.score/g.total*100}%"></i></div><small>${g.total<3?'عدد محدود من الأسئلة؛ مؤشر أولي.':g.score===g.total?'أجبت عن أسئلة المجال صحيحة في هذه الجولة.':'ابدأ بمراجعة أسئلة هذا المجال.'}</small></div>`).join('')}</div></section><section class="panel next-step"><span class="eyebrow dark">خطوة مرتبطة بجولتك</span><h2>${esc(followup.question?.skill||weak?.name||'ثبّت ما تعلمته')}</h2><p>${weak?'راجع تفسير السؤال وطريقة الحل، ثم تابع التدريب من خطة هذه المهارة.':'فسّر طريقة الحل، ثم تابع نشاط هذه المهارة أو أعد قياسها من خطتها.'}</p>${rr?`<button class="button light" data-open-resource="${rr.id}">ملف السؤال الأصلي: ${esc(rr.title)} ${icon('file')}</button><small>يفتح الملف الذي ورد فيه سؤال هذه المهارة، وقد يضم أسئلة أخرى.</small>`:`<a class="button light" href="${followup.planHash}" data-improvement-route>افتح خطة المهارة والتدريب ${icon('arrow')}</a>`}</section></div>
  <section class="answers-review"><div class="learn-section-heading"><h2>راجع إجاباتك</h2><button class="text-button" data-do="new-round">اختيار جولة جديدة ${icon('arrow')}</button></div>${s.ids.map((id,i)=>{const q=questionById(id),r=s.responses[id],ok=r?.choice===q.correct;return `<details class="review-item ${ok?'correct':'needs-work'}"><summary><span class="review-status">${ok?'✓':'↻'}</span><span><small>السؤال ${ar(i+1)} · ${esc(q.skill)}</small><b>${numberSpan(q.question)}</b></span><span class="review-verdict">${ok?'صحيحة':r?'تحتاج مراجعة':'دون إجابة'}</span>${icon('chevron')}</summary><div class="review-detail">${window.NafsQuestionVisuals?.render(q)||''}<p>اختيارك: <b>${r?numberSpan(q.options[r.choice]):'دون إجابة'}</b></p><p>الإجابة الصحيحة: <b>${numberSpan(q.options[q.correct])}</b></p><p>${numberSpan(q.explanation)}</p><button class="text-button" data-coach-question="${q.id}">اشرح لي بطريقة أخرى</button>${window.nafsVideos?.contextMarkup('question',q.id)||''}</div></details>`;}).join('')}</section><p class="learning-note">النتيجة تصف هذه الجولة فقط، ولا تكفي وحدها للحكم على إتقان المهارة. أسئلة المنصة تدريبية مستقلة، ولا تمثل اختبار نافس الرسمي.</p>`;
 }
 function gameProgress(){
  const history=window.nafsGames?.getState()?.history||[];
  const rounds=[...new Map(history.filter(h=>h.grade===learn.grade&&typeof h.id==='string'&&typeof h.unitId==='string'&&Number.isFinite(h.time)).map(h=>[h.id,h])).values()].sort((a,b)=>b.time-a.time);
  return {rounds,completed:rounds.length,activities:new Set(rounds.map(h=>h.unitId)).size};
 }
 function gameHistoryMarkup(games){
  const allUnits=window.nafsActivities?.units()||[],templates=window.nafsActivities?.templates||{};
  return `<section class="panel game-progress-panel" aria-labelledby="gameProgressTitle"><div class="learn-section-heading"><div><h2 id="gameProgressTitle">تقدّمك في الأنشطة والألعاب</h2><p class="panel-description">جولات مكتملة: ${ar(games.completed)} · أنشطة مختلفة: ${ar(games.activities)}. الإكمال يصف المشاركة. تُسجّل إجابات النشاط عند إكمال جولته، وتُحسب دقتها ضمن مؤشرات الأسئلة.</p></div><button class="text-button" data-do="games">افتح الأنشطة ${icon('arrow')}</button></div>${games.rounds.length?`<div class="history-list">${games.rounds.slice(0,6).map(h=>{const unit=allUnits.find(u=>u.id===h.unitId),template=templates[h.mode];return `<div><span class="history-symbol">${icon(template?.icon||'game')}</span><div><b>${esc(unit?.title||'نشاط تعلّم')} · ${esc(subjectNames[h.subject])}</b><small>${esc(template?.short||'نشاط تفاعلي')} · ${new Date(h.time).toLocaleDateString('ar-SA',{calendar:'gregory',day:'numeric',month:'long',timeZone:'Asia/Riyadh'})}</small></div><strong>مكتمل</strong></div>`;}).join('')}</div>`:'<p class="panel-description">أكمل نشاط مطابقة أو ترتيب أو مختبر أو جولة أسئلة؛ وستظهر تجربتك هنا.</p>'}</section>`;
 }
 function progressView(){
  const p=progress(),sessions=learn.sessions.filter(s=>s.grade===learn.grade&&s.source!=='activity'),games=gameProgress(),wrong=wrongQuestions(),groups=groupStats(gradeQuestions());
  area.innerHTML=`${titleBlock('تقدّمك يبدأ من محاولاتك','افهم تقدّمك. وحدد مراجعتك.','تعرض المتابعة آخر إجابة لكل سؤال، وتوضح نسبة الإجابات الصحيحة دون مساعدة.')}${gradePicker()}${window.nafsImprovement?.overviewMarkup(learn.grade)||''}
  <div class="progress-metrics"><div><span>أسئلة تدرّبت عليها</span><b>${ar(p.total)}</b><small>من ${ar(gradeQuestions().length)} لهذا الصف</small></div><div><span>صحيحة دون مساعدة من الأسئلة المجربة</span><b>${p.total?ar(p.pct)+'٪':'—'}</b><small>الإجابات بمساعدة لا ترفع هذا المؤشر</small></div><div><span>أسئلة للمراجعة</span><b>${ar(wrong.length)}</b><small>آخر إجابة لها تحتاج إلى تصحيح</small></div><div><span>أنشطة مختلفة أكملتها</span><b>${ar(games.activities)}</b><small>تعرض تفاصيلها في سجل الأنشطة أدناه</small></div></div>
  ${p.total?`<div class="result-columns"><section class="panel"><h2>مؤشرات المجالات</h2><div class="skill-list">${groups.map(g=>`<div class="skill-row"><div><b>${esc(g.name)}</b><span>${ar(g.correct)} / ${ar(g.n)}</span></div><div class="skill-track"><i style="width:${g.pct}%"></i></div><small>${g.n<3?'بيانات محدودة؛ تحتاج محاولات إضافية.':'صحيحة دون مساعدة من الأسئلة التي جُرّبت.'}</small></div>`).join('')}</div></section><section class="panel"><h2>مراجعتك المقترحة</h2><p class="panel-description">${wrong.length?'ابدأ بالأسئلة التي تحتاج إلى تصحيح. يتغير الاقتراح بعد إجاباتك الجديدة.':'لا توجد أخطاء في آخر إجاباتك. جرّب أسئلة جديدة لتوسيع التدريب.'}</p><button class="button primary" data-do="${wrong.length?'review-all':'quick'}">${wrong.length?'ابدأ المراجعة':'جولة جديدة'} ${icon('arrow')}</button><div class="review-preview">${wrong.slice(0,3).map(q=>`<button data-review-one="${q.id}"><span>${subjectNames[q.subject]}</span><b>${esc(q.skill)}</b>${icon('arrow')}</button>`).join('')}</div></section></div>`:`<div class="welcome-empty"><span>${icon('test')}</span><h2>لم تُسجّل إجابات أسئلة بعد</h2><p>بعد الإجابة عن أسئلة التدريب ستظهر دقتها ومجالات المراجعة هنا. إكمال الألعاب يُعرض في سجل مستقل أدناه.</p><button class="button primary" data-do="quick">ابدأ أول ٥ أسئلة ${icon('arrow')}</button></div>`}
  ${gameHistoryMarkup(games)}
  ${sessions.length?`<section class="panel history-panel"><h2>جولات الأسئلة الأخيرة</h2><div class="history-list">${sessions.slice(-8).reverse().map(s=>`<div><span class="history-symbol">${icon(s.mode==='test'?'test':'book')}</span><div><b>${labels[s.mode]} · ${subjectNames[s.subject]}</b><small>${new Date(s.time).toLocaleDateString('ar-SA',{calendar:'gregory',day:'numeric',month:'long',timeZone:'Asia/Riyadh'})}</small></div><strong>${ar(s.score)} <small>/ ${ar(s.total)}</small></strong></div>`).join('')}</div></section>`:''}
  <div class="privacy-card">${icon('lock')}<p>${window.nafsSession?.authenticated?'تُحفظ المتابعة لهذا الحساب على الجهاز، وتُزامن عند توفر الاتصال. راجع حالة الحفظ أو صدّر نسخة احتياطية من الإعدادات.':'تُحفظ متابعتك في هذا المتصفح فقط. يمكنك تصدير نسخة احتياطية من الإعدادات، ثم استيرادها في المتصفح أو الجهاز الآخر.'}</p></div>`;
 }
 function coach(){if(window.renderNafsCoach)window.renderNafsCoach({q:questionById(coachId)});else area.innerHTML='<div class="learning-loading">جارٍ تجهيز المساعد…</div>'; }
 window.renderLearning=function(){
  if(view==='videos'){window.renderNafsVideos?.();return;}
  if(!bank){area.innerHTML=bankError?'<div class="welcome-empty"><h2>تعذّر تحميل بنك الأسئلة</h2><p>يمكنك استخدام المكتبة الآن، أو إعادة المحاولة.</p><button class="button primary" data-do="retry-bank">إعادة المحاولة</button><button class="button light" data-do="library">فتح المكتبة</button></div>':'<div class="learning-loading">جارٍ تجهيز مسار تعلّمك…</div>';return;}
  updateSidebar();if(view==='improvement'){window.renderNafsImprovement?.();}else if(view==='activity'){window.renderNafsActivity?.();}else if(view==='games'){if(window.renderNafsGames)window.renderNafsGames();else area.innerHTML='<div class="learning-loading">جارٍ تجهيز الأنشطة…</div>';}else if(view==='home')home();else if(view==='progress')progressView();else if(view==='coach')coach();else if(view==='practice'){if(practiceScreen==='confirm')practiceConfirmation();else if(practiceScreen==='setup'||learn.active&&(learn.active.grade!==learn.grade||learn.active.subject!==learn.subject))practiceSetup();else if(learn.active?.finished)renderResult();else if(learn.active)renderQuestion();else practiceSetup();}
 };
 function updateSidebar(){if(!bank)return;document.body.dataset.grade=learn.grade;const p=progress();$('#sideProgress').textContent=ar(p.total);$('#sideProgressBar').style.width=(p.total/gradeQuestions().length*100)+'%';$('#weekDoneText').textContent=grades[learn.grade]+' · '+(p.total?'تابع من حيث وصلت':'بداية جديدة، على مهل');}

 window.nafsLearning={startTargeted,resumeRound,openAssessment:mode=>openSetup(['diagnostic','test'].includes(mode)?mode:'practice'),setSelection:selectPath,recordRound:(ids,responses,assisted,origin={})=>{if(origin.source==='activity'&&origin.roundId&&learn.sessions.some(s=>s.roundId===origin.roundId))return;const qs=ids.map(questionById).filter(Boolean);if(!qs.length||qs.some(q=>q.grade!==qs[0].grade||q.subject!==qs[0].subject))return;for(const q of qs){const r=responses[q.id];if(r&&Number.isInteger(r.choice)&&r.choice>=0&&r.choice<4){const rows=learn.answers[q.id]||=[];rows.push({correct:r.choice===q.correct,assisted:typeof assisted==='object'?Boolean(assisted[q.id]):Boolean(assisted),time:Date.now()});learn.answers[q.id]=rows.slice(-5);}}learn.sessions.push({grade:qs[0].grade,subject:qs[0].subject,mode:'practice',time:Date.now(),score:qs.filter(q=>responses[q.id]?.choice===q.correct).length,total:qs.length,assisted:typeof assisted==='object'?qs.filter(q=>assisted[q.id]).length:assisted?qs.length:0,...(origin.source==='activity'?{source:'activity',activityId:safeText(origin.activityId,120),roundId:safeText(origin.roundId,160),activityMode:safeText(origin.mode,30)}:{})});learn.sessions=learn.sessions.slice(-60);save();},context:()=>({grade:learn.grade,subject:learn.subject,bank,bankError}),gameProgress,gradePicker,subjectPicker,numberSpan,questionById,whenReady,whenSaved:()=>learningStore.whenSaved(),validateState:validateLearning,getState:stateSnapshot,setState:raw=>{const keepSetup=view==='practice'&&practiceScreen==='setup';learn=validateLearning(raw);practiceScreen=keepSetup?'setup':learn.active?(learn.active.finished?'result':'round'):'setup';const saving=save({replace:true});if(data)render();return saving;},setWeek:w=>{learn.week=w;save();home();},setSubject:s=>{if(subjectNames[s]&&!(learn.grade==='g3'&&s==='science')){learn.subject=s;save();}},startQuick:()=>{if(learn.active?.finished)learn.active=null;start('practice');},openCoach:launchCoach,coachReturn:()=>coachOrigin?{label:coachOrigin.label,grade:coachOrigin.grade,subject:coachOrigin.subject}:null,returnFromCoach};
 window.dispatchEvent(new Event('nafs-learning-ready'));

 const previousCounts=updateCounts;updateCounts=function(){previousCounts();updateSidebar();};
 function setGrade(g){if(!gradeIds.includes(g))return;coachId=null;learn.grade=g;if(g==='g3'&&learn.subject==='science')learn.subject='math';save();renderLearning();}
 function launchCoach(id){
  coachId=questionById(id)?.id||null;coachOrigin=null;
  if(coachId&&view==='practice'&&learn.active)coachOrigin={hash:'#practice',screen:practiceScreen,started:learn.active.started,grade:learn.active.grade,subject:learn.active.subject,label:learn.active.finished?'العودة إلى النتيجة':'العودة إلى السؤال'};
  else if(coachId&&view==='improvement'&&/^#improvement(?:\/[a-z0-9-]+){0,3}$/.test(location.hash||''))coachOrigin={hash:location.hash,grade:learn.grade,subject:learn.subject,label:'العودة إلى خطة التحسين'};
  else if(coachId&&view==='activity'&&/^#activity\/[a-z0-9-]+(?:\/[a-z]+)?(?:\?[^#]*)?$/.test(location.hash||''))coachOrigin={hash:location.hash,grade:learn.grade,subject:learn.subject,label:'العودة إلى النشاط'};
  go('coach',{refresh:true});
 }
 function returnFromCoach(){
  if(!coachOrigin)return false;const origin=coachOrigin;coachOrigin=null;coachId=null;
  if(origin.hash==='#practice'){
   if(learn.active?.started===origin.started){learn.grade=learn.active.grade;learn.subject=learn.active.subject;practiceScreen=learn.active.finished?'result':origin.screen==='setup'?'setup':'round';save();}
   else practiceScreen='setup';
  }
  if(window.nafsUI?.navigate)window.nafsUI.navigate(origin.hash,{refresh:true});
  else go(origin.hash==='#practice'?'practice':'games',{refresh:true});
  return true;
 }
 area.addEventListener('click',async e=>{
  // Only controls owned by this area can issue learning actions. Decorative
  // data attributes on ancestors (for example body[data-subject]) are not input.
  const control=e.target.closest('button');if(!control||control.closest('#learningArea')!==area)return;
  const button=selector=>control.matches(selector)?control:null;
  const grade=button('button[data-grade]');if(grade){setGrade(grade.dataset.grade);return;}
  const subject=button('button[data-subject]');if(subject){coachId=null;learn.subject=subject.dataset.subject;save();if(['games','coach','home'].includes(view))renderLearning();else practiceSetup();return;}
  const mode=button('button[data-mode]');if(mode){requestMode(mode.dataset.mode);return;}
  const ss=button('button[data-start-subject]');if(ss){learn.subject=ss.dataset.startSubject;save();openSetup('practice');return;}
  const open=button('button[data-open-resource]');if(open){openResource(open.dataset.openResource);return;}
  const cq=button('button[data-coach-question]');if(cq){launchCoach(cq.dataset.coachQuestion);return;}
  const reviewOne=button('button[data-review-one]');if(reviewOne){const q=questionById(reviewOne.dataset.reviewOne);if(learn.active&&!learn.active.finished){toast('لديك جولة محفوظة. تابعها أو أنهها قبل بدء مراجعة جديدة.');resumeRound();return;}learn.grade=q.grade;learn.subject=q.subject;practiceScreen='round';learn.active={grade:q.grade,subject:q.subject,mode:'review',ids:[q.id],index:0,responses:{},hints:{},started:Date.now(),finished:false};save();go('practice',{refresh:true});return;}
  const jump=button('button[data-jump]');if(jump){learn.active.index=Number(jump.dataset.jump);save();renderQuestion();return;}
  const action=button('button[data-do]')?.dataset.do;if(!action)return;
  if(action==='quick'){if(learn.active?.finished)learn.active=null;start('practice');}
  if(action==='replace-start'){if(practiceScreen==='confirm'){learn.active=null;start(setupMode);}return;}
  if(action==='cancel-mode'){openSetup();return;}
  if(action==='change-path'){practicePathExpanded=true;openSetup();window.nafsUI?.focus($('#practicePath summary'));}
  if(action==='diagnostic')openSetup('diagnostic');
  if(action==='start')start();
  if(action==='discard'){learn.active=null;save();practiceSetup();toast('أُغلقت الجولة المحفوظة. بقيت المحاولات التي سبق تصحيحها في المتابعة.');}
  if(action==='resume')resumeRound();
  if(action==='pause'){go('home');toast('حُفظت الجولة. يمكنك متابعتها من الرئيسية.');}
  if(action==='new-round'){learn.active=null;save();setupMode='practice';practiceSetup();}
  if(action==='hint'){const s=learn.active,id=s.ids[s.index];s.hints[id]=true;save();renderQuestion();}
  if(action==='previous'||action==='next'){const s=learn.active;s.index=Math.max(0,Math.min(s.ids.length-1,s.index+(action==='next'?1:-1)));save();renderQuestion();window.scrollTo({top:0,behavior:window.nafsUI?.reduceMotion()?'instant':'smooth'});}
  if(action==='finish')finish();if(action==='finish-force')finish(true);
  if(action==='first-unanswered'){const s=learn.active;s.index=s.ids.findIndex(id=>!s.responses[id]?.locked);save();renderQuestion();}
  if(action==='explain'){const s=learn.active;launchCoach(s.ids[s.index]);}
  if(action==='coach'||action==='guide'){coachId=null;go('coach');if(action==='guide')$('#userGuide')?.scrollIntoView({behavior:window.nafsUI?.reduceMotion()?'instant':'smooth'});}
  if(action==='result-review'){
   const prior=learn.active;if(!prior?.finished)return;const ids=prior.ids.filter(id=>prior.responses[id]?.choice!==questionById(id).correct).slice(0,8);
   if(!ids.length){toast('أجبت عن جميع أسئلة الجولة صحيحة. اختر جولة جديدة لتوسيع التدريب.');return;}
   learn.grade=prior.grade;learn.subject=prior.subject;practiceScreen='round';learn.active={grade:prior.grade,subject:prior.subject,mode:'review',ids,index:0,responses:{},hints:{},started:Date.now(),finished:false};save();go('practice',{refresh:true});
  }
  if(action==='review-all'){
   if(learn.active&&!learn.active.finished){toast('لديك جولة محفوظة. تابعها أو أنهها قبل بدء مراجعة جديدة.');resumeRound();return;}
   const wrong=wrongQuestions();if(!wrong.length){toast('لا توجد أخطاء في آخر إجاباتك. جرّب جولة جديدة.');return;}
   learn.subject=wrong[0].subject;learn.active=null;save();start('review');
  }
  if(action==='week-content'){filters={q:'',grade:learn.grade,subject:'all',week:String(learn.week),type:'all'};go('library');}
  if(action==='games')go('games');if(action==='print-result')printResult();if(action==='library')go('library');if(action==='retry-bank')location.reload();
 });
 document.querySelector('.mobile-dock').onclick=e=>{const a=e.target.closest('[data-mobile-view]');if(a){e.preventDefault();go(a.dataset.mobileView);}};
 function printResult(){
  const s=learn.active;if(!s?.finished)return;const w=window.open('','_blank');if(!w){toast('اسمح بفتح نافذة الطباعة أو استخدم طباعة المتصفح.');return;}
  const score=s.ids.filter(id=>s.responses[id]?.choice===questionById(id).correct).length;
  w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>نتيجة التدريب</title><link rel="stylesheet" href="${new URL('question-visuals.css?v=1',location.href).href}"><style>@font-face{font-family:Plex;src:url('${new URL('fonts/arabic-400.ttf',location.href).href}')}body{font:15px/1.8 Plex,Tahoma,sans-serif;margin:28px;color:#183e39}button{padding:12px 20px;font:inherit}h1{font-size:26px}.row{border:1px solid #dce6df;border-radius:10px;padding:14px;margin:12px 0;break-inside:avoid}bdi{unicode-bidi:isolate}small{color:#657a72}@media print{button{display:none}body{margin:0}@page{size:A4;margin:16mm}}</style></head><body><button id="print" disabled>جارٍ تجهيز التقرير…</button><h1>نافـس · تقرير جولة تعلّم</h1><p>${grades[s.grade]} · ${subjectNames[s.subject]} · ${roundLabel(s)}</p><p>النتيجة: ${ar(score)} من ${ar(s.ids.length)}. ${ar(Object.keys(s.hints).length)} أسئلة استُخدم فيها تلميح.</p><p>مؤشر هذه الجولة فقط؛ ليس قياسًا معياريًا للإتقان.</p>${s.ids.map((id,i)=>{const q=questionById(id),r=s.responses[id];return `<div class="row"><small>السؤال ${ar(i+1)} · ${esc(q.skill)}</small><h3>${numberSpan(q.question)}</h3>${window.NafsQuestionVisuals?.render(q)||''}<p>اختيارك: ${r?numberSpan(q.options[r.choice]):'دون إجابة'} · الصحيحة: ${numberSpan(q.options[q.correct])}</p><p>${numberSpan(q.explanation)}</p></div>`;}).join('')}</body></html>`);w.document.close();const style=w.document.querySelector('link[rel="stylesheet"]'),ready=style.sheet?Promise.resolve():new Promise((resolve,reject)=>{style.addEventListener('load',resolve,{once:true});style.addEventListener('error',reject,{once:true});});Promise.all([ready,window.NafsPrintBrand?.ready(w.document)||Promise.reject(Error('print-identity')),...[...w.document.images].map(image=>image.decode())]).then(async()=>{await w.document.fonts.ready;if(w.closed)return;const button=w.document.getElementById('print');button.disabled=false;button.textContent='طباعة / حفظ PDF';button.onclick=()=>w.print();}).catch(()=>{if(!w.closed)w.document.getElementById('print').textContent='تعذّر تجهيز التقرير. أعد فتح الطباعة.';});
 }
 const originalClose=closeNav,sidebar=$('#sidebar');
 const menuMedia=typeof matchMedia==='function'?matchMedia('(max-width:1100px)'):null;
 let menuTrigger=null,backgroundState=[],priorOverflow='',menuFocusFrame=0,menuFocusRevision=0;
 function cancelMenuFocus(){menuFocusRevision++;if(menuFocusFrame)window.cancelAnimationFrame?.(menuFocusFrame);menuFocusFrame=0;}
 function focusOpenedMenu(revision,retry=true){
  if(revision!==menuFocusRevision)return;
  menuFocusFrame=0;
  if(!document.body.classList.contains('nav-open')||sidebar.inert||sidebar.contains(document.activeElement))return;
  const close=$('#closeMenu');close.focus({preventScroll:true});
  // visibility is transitioned from hidden. The first rendering opportunity
  // can still expose its starting value, so allow one guarded frame to settle.
  if(document.activeElement!==close&&retry)menuFocusFrame=requestAnimationFrame(()=>focusOpenedMenu(revision,false));
 }
 window.addEventListener('nafs-navigation',cancelMenuFocus);
 function releaseMenuBackground(){for(const [element,inert] of backgroundState)element.inert=inert;backgroundState=[];if(document.body.style)document.body.style.overflow=priorOverflow;}
 closeNav=function({restoreFocus=true}={}){cancelMenuFocus();const wasOpen=document.body.classList.contains('nav-open');originalClose();if(wasOpen)releaseMenuBackground();sidebar.removeAttribute('role');sidebar.removeAttribute('aria-modal');sidebar.inert=Boolean(menuMedia?.matches);$('#mobileMore')?.setAttribute('aria-expanded','false');if(wasOpen&&restoreFocus&&menuTrigger?.getClientRects().length)menuTrigger.focus({preventScroll:true});menuTrigger=null;};
 function openMenu(trigger){if(menuMedia&&!menuMedia.matches)return;if(document.body.classList.contains('nav-open')){closeNav();return;}cancelMenuFocus();const revision=menuFocusRevision;menuTrigger=trigger;sidebar.inert=false;document.body.classList.add('nav-open');sidebar.setAttribute('role','dialog');sidebar.setAttribute('aria-modal','true');$('#menuBtn').setAttribute('aria-expanded','true');$('#mobileMore')?.setAttribute('aria-expanded','true');priorOverflow=document.body.style?.overflow||'';if(document.body.style)document.body.style.overflow='hidden';backgroundState=$$('.app-shell,.mobile-dock,.site-header>.brand,.site-actions').map(element=>[element,element.inert]);for(const [element]of backgroundState)element.inert=true;$('#closeMenu').focus({preventScroll:true});menuFocusFrame=requestAnimationFrame(()=>focusOpenedMenu(revision));}
 $('#menuBtn').setAttribute('aria-controls','sidebar');$('#mobileMore')?.setAttribute('aria-controls','sidebar');$('#mobileMore')?.setAttribute('aria-expanded','false');
 $('#menuBtn').onclick=()=>openMenu($('#menuBtn'));
 $('#quickSettings').onclick=()=>$('#settingsBtn').click();
 $('#mobileMore').onclick=()=>openMenu($('#mobileMore'));
 $('#closeMenu').onclick=()=>closeNav();$('#navShade').onclick=()=>closeNav();
 $('#sidebar').addEventListener('keydown',e=>{if(e.key!=='Tab'||!document.body.classList.contains('nav-open'))return;const nodes=[...sidebar.querySelectorAll('button:not([disabled]),a[href],summary,input:not([hidden]),select,textarea,[tabindex="0"]')].filter(el=>el.getClientRects().length);const first=nodes[0],last=nodes.at(-1);if(!first){e.preventDefault();return;}if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}});
 function adaptMenu(){if(!menuMedia?.matches)closeNav({restoreFocus:false});sidebar.inert=Boolean(menuMedia?.matches&&!document.body.classList.contains('nav-open'));}
 menuMedia?.addEventListener?.('change',adaptMenu);adaptMenu();
 window.addEventListener('storage',e=>{if(e.key!==KEY||!bank||!e.newValue)return;try{
  const raw=JSON.parse(localStorage.getItem(KEY)||e.newValue);if(raw.version!==2)return;const remote=learningStore.overlay(validateLearning(raw));
  // A background tab may share results, but it does not choose this tab's
  // current grade, subject or week. Explicit import/cloud selection uses setState.
  // Keep the local unfinished round, including one paused on another page;
  // an open result also stays stable until the user chooses another action.
  // Another open tab may have loaded before these attempts were recorded.
  // Merge bounded histories in memory; do not echo storage events back out.
  learn=mergeLearning(remote,{keepRound:Boolean(learn.active&&(!learn.active.finished||view==='practice'))});learningBaseline=JSON.parse(JSON.stringify(remote));window.refreshPlanContext?.();
  // Do not replace search fields, plans, boards, forms or a selected answer
  // because a different tab recorded an attempt. Only idle summary pages redraw.
  const focused=document.activeElement,editing=Boolean(focused?.closest?.('main')&&(['INPUT','TEXTAREA','SELECT'].includes(focused.tagName)||focused.isContentEditable));
  if(data&&['home','progress'].includes(view)&&!editing)render();else updateSidebar();
 }catch{}});
 // A single backup includes both the original school workspace and the new learning state.
 $('#exportState').onclick=()=>{downloadBlob(new Blob([JSON.stringify({version:2,schoolState:saved,learningState:learn},null,2)],{type:'application/json'}),'متابعة-نافس-الكاملة.json');$('#backupStatus').textContent='تم تصدير متابعة التعلم والمكتبة والملاحظات.';};
 $('#importState').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{
  if(f.size>2*1024*1024)throw Error();const raw=JSON.parse(await f.text()),source=raw.version===2?raw.schoolState:raw;if(source?.version!==1)throw Error();const clean=blankState(),ids=new Set(resources.map(r=>r.id));
  for(const k of ['favorites','queue','done']){if(!Array.isArray(source[k])||source[k].some(id=>!ids.has(id)))throw Error();clean[k]=[...new Set(source[k])];}
  if(!Array.isArray(source.weeks)||source.weeks.some(w=>!Number.isInteger(w)||w<1||w>10))throw Error();clean.weeks=[...new Set(source.weeks)];for(let i=1;i<=10;i++)if(typeof source.notes?.[i]==='string')clean.notes[i]=source.notes[i].slice(0,2000);clean.school=safeText(source.school);clean.teacher=safeText(source.teacher);
  if(raw.version===2){await bankPromise;if(!bank||raw.learningState?.version!==2)throw Error();const candidate=validateLearning(raw.learningState);learn=candidate;save({replace:true});}saved=clean;persist({replace:true});render();$('#backupStatus').textContent='استُعيدت النسخة واستُبدلت المتابعة الحالية.';
 }catch{$('#backupStatus').textContent='تعذّر الاستيراد. اختر نسخة متابعة صحيحة صُدّرت من نافس.';}finally{e.target.value='';}};
})();
