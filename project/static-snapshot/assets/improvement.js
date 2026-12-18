'use strict';
(() => {
 const paths={g3:['math','reading'],g6:['math','reading','science'],g9:['math','reading','science']};
 const validPath=(grade,subject)=>Boolean(paths[grade]?.includes(subject));
 const byId=(bank,id)=>bank?.questions?.find(q=>q.id===id);
 const key=q=>q.skillId||'skill-'+(q.baseQuestionId||q.id);
 const history=(state,id)=>(state?.answers?.[id]||[]).filter(row=>typeof row?.correct==='boolean'&&typeof row?.assisted==='boolean'&&Number.isFinite(row.time));
 const last=(state,id)=>history(state,id).at(-1);
 const route=(grade,subject,id='')=>'#improvement/'+grade+'/'+subject+(id?'/'+id:'');
 function parseRoute(hash,context={grade:'g3',subject:'math'}){
  if(hash==='#improvement')return validPath(context.grade,context.subject)?{grade:context.grade,subject:context.subject,questionId:null}:null;
  const match=String(hash||'').match(/^#improvement\/(g3|g6|g9)\/(math|reading|science)(?:\/([a-z0-9-]+))?$/);
  return match&&validPath(match[1],match[2])?{grade:match[1],subject:match[2],questionId:match[3]||null}:null;
 }
 function currentOmission(state,id){
  const active=state?.active;
  return Boolean(active?.finished&&active.ids?.includes(id)&&!active.responses?.[id]&&(!last(state,id)||last(state,id).time<active.started));
 }
 function family(bank,anchor){return (bank?.questions||[]).filter(q=>q.grade===anchor.grade&&q.subject===anchor.subject&&key(q)===key(anchor));}
 function evidence(bank,state,questions){
  // Explicit semantic aliases count as one source of evidence. Selecting the
  // most recent answer avoids calling a restatement an independent success.
  const distinct=new Map();for(const q of questions){const id=q.evidenceId||q.id,previous=distinct.get(id),time=last(state,q.id)?.time??-1;if(!previous||time>(last(state,previous.id)?.time??-1))distinct.set(id,q);}
  const unique=[...distinct.values()],measured=unique.filter(q=>last(state,q.id)),wrong=measured.filter(q=>!last(state,q.id).correct),assisted=measured.filter(q=>last(state,q.id).correct&&last(state,q.id).assisted),omitted=unique.filter(q=>currentOmission(state,q.id)),correct=measured.filter(q=>last(state,q.id).correct&&!last(state,q.id).assisted);
  const status=wrong.length?'review':assisted.length?'independent':omitted.length?'incomplete':measured.length?'extend':'initial';
  const labels={review:'تحتاج مراجعة',independent:'جرّب دون مساعدة',incomplete:'أكمل القياس',extend:'ثبّت الفهم ووسّعه',initial:'لم تُقَس بعد'};
  const transfer=questions.filter(q=>q.reassessment),transferDone=transfer.filter(q=>last(state,q.id));
  const repeated=unique.filter(q=>history(state,q.id).length>1);
  const comparison=repeated.length?{items:repeated.length,before:repeated.filter(q=>{const row=history(state,q.id).at(-2);return row.correct&&!row.assisted;}).length,after:repeated.filter(q=>{const row=last(state,q.id);return row.correct&&!row.assisted;}).length}:null;
  return {status,label:labels[status],measured:measured.length,wrong:wrong.length,assisted:assisted.length,omitted:omitted.length,correct:correct.length,total:unique.length,transferTotal:transfer.length,transferDone:transferDone.length,comparison};
 }
 function plan(bank,units,state,grade,subject,questionId){
  if(!validPath(grade,subject))return null;
  const requested=byId(bank,questionId);if(!requested||requested.grade!==grade||requested.subject!==subject)return null;
  const anchor=byId(bank,requested.baseQuestionId)||requested,questions=family(bank,anchor),base=questions.filter(q=>!q.reassessment),transfer=questions.filter(q=>q.reassessment);
  const ids=new Set(base.map(q=>q.id)),activities=(units||[]).filter(u=>u.grade===grade&&u.subject===subject&&(u.questionIds||[]).some(id=>ids.has(id)));
  const matching=activities.filter(u=>u.kind==='bank').sort((a,b)=>(a.questionIds?.length||0)-(b.questionIds?.length||0)),activity=matching.find(u=>u.questionIds?.includes(anchor.id))||matching[0]||null;
  // A transfer item is new only while the saved history has no attempt and
  // the current round has not exposed it. Do not recycle it under a new-test
  // label once the alternatives have been used. Other devices or unsaved
  // exposure cannot be established from this local evidence.
  const seen=q=>history(state,q.id).length>0||Boolean(state?.active?.ids?.includes(q.id));
  const fresh=transfer.filter(q=>!seen(q)),independent=fresh.length>0;
  const proof=evidence(bank,state,questions),reassessment=independent?fresh:transfer.length?transfer:base;
  const thinking=subject==='reading'?'وأن تذكر من النص ما يدعم إجابتك':subject==='math'?'وأن تشرح خطوات الحل وتتحقق من الناتج':'وأن تبرر إجابتك بالمفهوم أو الدليل المناسب';
  return {id:key(anchor),grade,subject,anchor,questions,baseQuestions:base,practiceIds:base.slice(0,3).map(q=>q.id),reassessmentIds:reassessment.slice(0,6).map(q=>q.id),activity,activities:matching,evidence:proof,
   goal:'أن تطبق مهارة «'+anchor.skill+'» '+thinking+'.',
   criterion:independent?'أجب دون تلميح عن '+(reassessment.length===1?'السؤال المحدد':reassessment.length===2?'السؤالين المحددين':'الأسئلة المحددة')+'، ثم اشرح سبب اختيارك. إذا بقي خطأ فارجع إلى شرحه وأعد المحاولة لاحقًا. هذه متابعة محدودة للمهارة، وليست حكمًا نهائيًا بالإتقان.':'راجع الأسئلة المتاحة وفسّر سبب اختيارك. قد يساعدك تذكّر السؤال؛ هذه مراجعة للتصحيح والتثبيت، وليست قياسًا مستقلًا أو حكمًا بالإتقان.',
   independent,freshAlternativeCount:fresh.length,hash:route(grade,subject,anchor.id)};
 }
 function plans(bank,units,state,grade,subject){
  if(!validPath(grade,subject))return [];
  const anchors=new Map();for(const q of bank?.questions||[])if(q.grade===grade&&q.subject===subject&&!q.reassessment&&!anchors.has(key(q)))anchors.set(key(q),q);
  const rank={review:0,independent:1,incomplete:2,initial:3,extend:4};
  return [...anchors.values()].map(q=>plan(bank,units,state,grade,subject,q.id)).sort((a,b)=>rank[a.evidence.status]-rank[b.evidence.status]||a.anchor.id.localeCompare(b.anchor.id,undefined,{numeric:true}));
 }
 function balanced(rows,count){
  const out=[],groups=new Set();for(const q of rows)if(!groups.has(q.group)){groups.add(q.group);out.push(q);}
  for(const q of rows)if(!out.includes(q))out.push(q);
  return out.slice(0,count);
 }
 function weeklyPlan(bank,units,state,week,context){
  const grade=context?.grade,subject=context?.subject,w=Number(week);if(!validPath(grade,subject)||!Number.isInteger(w)||w<1||w>10)return null;
  const all=(bank?.questions||[]).filter(q=>q.grade===grade&&q.subject===subject&&!q.reassessment),pathUnits=(units||[]).filter(u=>u.grade===grade&&u.subject===subject),matching=pathUnits.filter(u=>(u.weeks||[]).includes(w));
  let activities=matching.filter(u=>u.kind==='bank').slice(0,2);if(!activities.length&&![1,5,9].includes(w))activities=pathUnits.filter(u=>u.kind==='bank').slice(w===7?1:0,w===7?3:2);
  if(!activities.length&&![1,5,9].includes(w))activities=pathUnits.filter(u=>u.kind==='bank').slice(0,2);
  const unitIds=new Set(activities.flatMap(u=>u.questionIds||[]));
  const needed=plans(bank,units,state,grade,subject).filter(p=>['review','independent','incomplete'].includes(p.evidence.status)).flatMap(p=>p.baseQuestions);
  let questions=w===9?all:w===1?balanced(all,8):w===5?balanced(needed.length?needed:all,6):all.filter(q=>unitIds.has(q.id)).slice(0,6);
  if(!questions.length)questions=balanced(all,6);
  const names=[...new Set(questions.map(q=>q.skill))],goal=w===1?'تحديد نقطة البداية من إجابات متنوعة في هذا المسار.':w===5?'مراجعة الاحتياج الحالي والتحقق من المهارات التي ما زالت تحتاج دعمًا.':w===9?'تطبيق تقويم ختامي في أسئلة هذا المسار، ثم قراءة النتيجة.':w===10?'تثبيت ما تعلمته وتحديد خطوة المتابعة التالية.':'تطبيق '+names.slice(0,2).join(' و')+' من خلال الشرح والنشاط.';
  return {week:w,grade,subject,goal,skills:names,questions,questionIds:questions.map(q=>q.id),activities,worksheet:activities[0]||null,videoQuestionId:questions[0]?.id||null,mode:[1,5].includes(w)?'diagnostic':w===9?'test':'practice',minutes:w===9?40:[1,5].includes(w)?20:30,followup:'بعد التقويم، افتح خطة المهارة التي تحتاج مراجعة، وراجع شرحها، ثم نفّذ إعادة القياس المحددة فيها.'};
 }
 window.NafsImprovementCore={validPath,parseRoute,route,plan,plans,weeklyPlan,evidence};
 if(typeof document==='undefined'||!document.addEventListener)return;

 const area=$('#learningArea');let filter='all',renderedRoute=null;const explained=new Set();
 const state=()=>window.nafsLearning?.getState()||{answers:{},active:null};
 const context=()=>window.nafsLearning?.context()||{};
 const units=()=>window.nafsActivities?.units()||[];
 const num=text=>window.nafsLearning?.numberSpan(text)||esc(text);
 const navigate=hash=>window.nafsUI?.navigate?window.nafsUI.navigate(hash,{refresh:true}):(location.hash=hash);
 function current(){const selected=parseRoute(location.hash,context());return selected?{...selected,bank:context().bank}:null;}
 function pathControls(grade,subject){return `<div class="improve-path" aria-label="اختيار مسار خطة التحسين"><label>الصف<select data-improve-grade>${Object.entries(paths).map(([g])=>`<option value="${g}" ${g===grade?'selected':''}>${esc(grades[g])}</option>`).join('')}</select></label><label>المادة<select data-improve-subject>${paths[grade].map(s=>`<option value="${s}" ${s===subject?'selected':''}>${esc(subjects[s])}</option>`).join('')}</select></label></div>`;}
 function questionCount(n){return n===0?'لا أسئلة':n===1?'سؤال واحد':n===2?'سؤالان':ar(n)+(n<=10?' أسئلة':' سؤالًا');}
 function proofText(p){const e=p.evidence;if(!e.measured&&!e.omitted)return 'لا توجد إجابات محفوظة لهذه المهارة. ابدأ بقياس قصير قبل اختيار التدخل.';return `الأسئلة المجرّبة: ${questionCount(e.measured)}. إجابات صحيحة دون مساعدة: ${ar(e.correct)}.${e.wrong?' إجابات تحتاج تصحيحًا: '+ar(e.wrong)+'.':''}${e.assisted?' إجابات بمساعدة: '+ar(e.assisted)+'.':''}${e.omitted?' أسئلة دون إجابة في الجولة الأخيرة: '+ar(e.omitted)+'.':''}`;}
 function limits(p){return p.independent?'تتوافر أسئلة بديلة لا توجد لها محاولة في متابعتك المحفوظة. عددها محدود؛ نجاح المحاولة لا يثبت الإتقان وحده.':'لا تتوافر بدائل جديدة وفق متابعتك المحفوظة. الأسئلة المتاحة للمراجعة والتثبيت، وقد تعكس الألفة بالسؤال؛ اطلب تطبيقًا جديدًا من معلمك قبل الحكم على الإتقان.';}
 function planButton(p,label='افتح خطة المهارة',className='button light'){return `<a class="${className}" href="${p.hash}" data-improvement-route>${label} ${icon('arrow')}</a>`;}
 function captureView(){
  if(renderedRoute!==location.hash)return null;
  const active=document.activeElement;
  const focus=active&&area.contains?.(active)?{tag:active.tagName,id:active.id||'',detail:active.closest?.('[data-improve-detail]')?.dataset.improveDetail||null,attributes:[...(active.attributes||[])].filter(attribute=>attribute.name.startsWith('data-')||['href','role','aria-label'].includes(attribute.name)).map(attribute=>[attribute.name,attribute.value]),text:active.tagName==='SUMMARY'?active.textContent:null}:null;
  return {details:[...area.querySelectorAll('details[data-improve-detail]')].map(detail=>({key:detail.dataset.improveDetail,open:detail.open})),focus,top:window.scrollY||0,left:window.scrollX||0};
 }
 function restoreView(snapshot){
  if(!snapshot)return;
  const details=new Map(snapshot.details.map(detail=>[detail.key,detail.open]));
  for(const detail of area.querySelectorAll('details[data-improve-detail]'))if(details.has(detail.dataset.improveDetail))detail.open=details.get(detail.dataset.improveDetail);
  if(snapshot.focus){
   const wanted=snapshot.focus,target=[...area.querySelectorAll('button,a[href],input,select,textarea,summary,[tabindex],h1,h2')].find(element=>!element.disabled&&element.tagName===wanted.tag&&(!wanted.id||element.id===wanted.id)&&(element.closest?.('[data-improve-detail]')?.dataset.improveDetail||null)===wanted.detail&&wanted.attributes.every(([name,value])=>element.getAttribute(name)===value)&&(wanted.text===null||element.textContent===wanted.text));
   if(target){if(window.nafsUI?.focus)window.nafsUI.focus(target);else target.focus({preventScroll:true});}
  }
  window.scrollTo?.({top:snapshot.top,left:snapshot.left,behavior:'instant'});
 }
 function showOverview(c){
  const rows=plans(c.bank,units(),state(),c.grade,c.subject),needed=rows.filter(p=>['review','independent','incomplete'].includes(p.evidence.status)),visible=filter==='need'?needed:filter==='initial'?rows.filter(p=>p.evidence.status==='initial'):rows;
  area.innerHTML=`<div class="learn-heading"><div><span class="eyebrow dark">من النتيجة إلى الخطوة التالية</span><h1>خطة التحسين</h1><p>اختر مهارة، افهم احتياجك من محاولاتك، ثم تدرب وأعد القياس. تتحدث الخطة بعد إجاباتك.</p></div><a class="button light" href="#progress" data-improvement-route>متابعة التقدم ${icon('arrow')}</a></div>${pathControls(c.grade,c.subject)}${window.NafsSkillExports?.toolbar(c)||''}<div class="improve-summary"><div><strong>${ar(needed.length)}</strong><span>مهارات لها إجابات تحتاج متابعة</span></div><p>هذا ترتيب لاحتياجك في المحتوى المتاح. لا يمثل تشخيصًا معياريًا أو تغطية كاملة لمهارات نافس.</p></div><div class="improve-filters" role="group" aria-label="تصفية مهارات الخطة">${[['all','جميع المهارات'],['need','تحتاج متابعة'],['initial','لم تُقَس بعد']].map(([id,title])=>`<button class="button ${filter===id?'primary':'light'}" data-improve-filter="${id}" aria-pressed="${filter===id}">${title}</button>`).join('')}</div><div class="improve-list">${visible.length?visible.map(p=>`<article class="improve-card ${p.evidence.status}"><div class="improve-card-top"><span class="subject-tag ${c.subject}">${esc(p.anchor.group)}</span><span class="improve-status">${p.evidence.label}</span></div><h2>${esc(p.anchor.skill)}</h2><p>${proofText(p)}</p>${planButton(p)}</article>`).join(''):'<div class="welcome-empty"><h2>لا توجد مهارات بهذه التصفية</h2><p>اعرض جميع المهارات لاختيار ما تريد التدرب عليه.</p><button class="button primary" data-improve-filter="all">عرض جميع المهارات</button></div>'}</div>`;
 }
 function showPlan(p){
  const question=p.anchor,passage=context().bank.passages[question.passage],e=p.evidence,activity=p.activity;
  area.innerHTML=`<nav class="improve-breadcrumb" aria-label="مسار الصفحة"><a href="${route(p.grade,p.subject)}" data-improvement-route>خطة التحسين</a>${icon('chevron')}<span>${esc(grades[p.grade])} · ${esc(subjects[p.subject])}</span></nav><div class="learn-heading"><div><span class="eyebrow dark">${e.label}</span><h1>${esc(question.skill)}</h1><p>${p.goal}</p></div>${window.NafsSkillExports?.button(p,{scope:'skill',questionId:question.id},'تنزيل ورقة المهارة')||''}<button class="button light" data-improve-print="${question.id}">${icon('print')}طباعة الخطة</button></div><section class="improve-evidence panel" aria-labelledby="improveEvidenceTitle"><h2 id="improveEvidenceTitle">لماذا هذه الخطوة؟</h2><p>${proofText(p)}</p><p class="learning-note">${limits(p)}</p>${e.comparison?`<p class="improve-comparison">في آخر محاولتين للأسئلة نفسها: ${ar(e.comparison.before)} ثم ${ar(e.comparison.after)} إجابات صحيحة دون مساعدة من ${ar(e.comparison.items)}. هذه مقارنة محاولات متكررة، وليست نسبة تحسن تعليمي مثبتة.</p>`:''}</section><div class="improve-steps"><section class="improve-step panel"><span class="improve-step-number">١</span><h2>${e.status==='initial'?'حدد نقطة البداية':'افهم الفكرة ثم تدرب'}</h2><p>${e.status==='initial'?'نفّذ السؤال أولًا لمعرفة نقطة البداية. يمكنك فتح الشرح عند الحاجة؛ وستظهر المساعدة في متابعة المحاولة.':'راجع طريقة التفكير، ثم حاول بنفسك. لا يكفي حفظ موضع الإجابة.'}</p>${question.lesson?`<div class="improve-lesson"><h3>الفكرة الأساسية</h3><p>${num(question.lesson)}</p></div>`:''}<details class="improve-explanation" data-improve-detail="explanation" data-improve-explanation="${question.id}"><summary>مثال محلول: ${esc(question.skill)}</summary>${passage?`<div class="improve-passage"><h3>${esc(passage.title)}</h3><p>${esc(passage.body)}</p></div>`:''}<h3>${num(question.question)}</h3>${window.NafsQuestionVisuals?.render(question)||''}<p>${num(question.explanation)}</p><p><b>فكرة تساعدك:</b> ${esc(question.id==='test-g3-math-21'?'ابدأ من يمين العدد: آحاد، عشرات، مئات، ثم آلاف. قيمة الرقم تساوي عدد المجموعات في منزلته.':question.hint)}</p></details><button class="button primary" data-improve-start="${question.id}" data-improve-purpose="practice">${e.status==='initial'?'ابدأ محاولة المهارة':'تدرب على المهارة'} ${icon('arrow')}</button>${window.nafsVideos?.contextMarkup('question',question.id)||''}</section><section class="improve-step panel"><span class="improve-step-number">٢</span><h2>طبّق في نشاط</h2>${activity?`<p>نشاط «${esc(activity.title)}» يضم هذه المهارة. جرّب السؤال وفسّر اختيارك قبل التحقق.</p><div class="improve-actions"><a class="button primary" href="#activity/${activity.id}/${activity.modes.includes('quiz')?'quiz':activity.modes[0]}" data-improvement-route>افتح النشاط ${icon('game')}</a><a class="button light" href="#activity/${activity.id}/worksheet?from=${activity.modes.includes('quiz')?'quiz':activity.modes[0]}" data-improvement-route>ورقة النشاط ${icon('print')}</a></div>`:'<p>نفّذ التدريب التفاعلي لهذه المهارة، واقرأ تفسير الحل بعد محاولتك.</p><button class="button primary" data-improve-start="'+question.id+'" data-improve-purpose="practice">افتح التدريب</button>'}</section><section class="improve-step panel"><span class="improve-step-number">٣</span><h2>${p.independent?'جرّب أسئلة بديلة':'راجع وثبّت الفهم'}</h2><p>${p.independent?'اختيرت أسئلة لا توجد لها محاولة في متابعتك المحفوظة. تظهر الحلول بعد إنهاء الجولة.':'ستراجع الأسئلة السابقة مع تفسير الحل. هذه مراجعة متكررة، وليست قياسًا جديدًا؛ اطلب تطبيقًا مختلفًا من معلمك.'}</p><button class="button primary" data-improve-start="${question.id}" data-improve-purpose="reassessment">${p.independent?'ابدأ إعادة القياس':'راجع الأسئلة السابقة'} ${icon('target')}</button><details class="improve-criterion" data-improve-detail="criterion"><summary>كيف أتابع تقدمي؟</summary><p>${p.criterion}</p></details></section></div><section class="improve-followup panel"><h2>ماذا بعد النتيجة؟</h2><p>تعود من النتيجة إلى هذه الخطة. إذا بقي خطأ، راجع تفسير السؤال الذي أخطأت فيه ثم أعد المحاولة لاحقًا. إذا صحت الإجابات دون مساعدة، اشرح الفكرة لشخص آخر وطبّقها في موقف مختلف.</p><a href="#progress" class="text-button" data-improvement-route>اعرض محاولاتك وتقدمك ${icon('arrow')}</a></section>`;
 }
 function render(){
  const snapshot=captureView();
  const c=current();if(!c?.bank){area.innerHTML='<div class="welcome-empty"><h1>تعذّر فتح خطة التحسين</h1><p>تحقق من رابط الصف والمادة، أو اختر مسارك من خطط التحسين.</p><a class="button primary" href="#improvement" data-improvement-route>اختر المسار</a></div>';return;}
  if(context().grade!==c.grade||context().subject!==c.subject)window.nafsLearning.setSelection(c.grade,c.subject);
  if(c.questionId){const selected=plan(c.bank,units(),state(),c.grade,c.subject,c.questionId);if(selected)showPlan(selected);else area.innerHTML=`<div class="welcome-empty"><h1>هذه المهارة غير موجودة في المسار المحدد</h1><p>اختر مهارة من ${esc(grades[c.grade])} · ${esc(subjects[c.subject])}.</p><a class="button primary" href="${route(c.grade,c.subject)}" data-improvement-route>عرض مهارات هذا المسار</a></div>`;}else showOverview(c);
  renderedRoute=location.hash;window.nafsVideos?.hydrate(area);restoreView(snapshot);
 }
 function open(grade=context().grade,subject=context().subject,questionId=''){if(!validPath(grade,subject))return false;filter='all';navigate(route(grade,subject,questionId));return true;}
 function resultMarkup(session){
  const bank=context().bank;if(!bank)return '';const rows=session.ids.map(id=>byId(bank,id)).filter(Boolean),q=byId(bank,session.focus?.questionId)||rows.find(q=>session.responses?.[q.id]?.choice!==q.correct)||rows[0];if(!q)return '';
  const p=plan(bank,units(),state(),session.grade,session.subject,q.id);if(!p)return '';
  return `<section class="improve-result"><div><span class="eyebrow dark">${session.focus?.purpose==='reassessment'?'متابعة بعد إعادة القياس':'خطوتك التالية حسب الإجابة'}</span><h2>${esc(p.anchor.skill)}</h2><p>${proofText(p)}</p></div>${planButton(p,session.focus?'ارجع إلى خطة المهارة':'ابدأ خطة هذه المهارة','button primary')}<a class="text-button" href="${route(session.grade,session.subject)}" data-improvement-route>خطط مهارات هذا المسار ${icon('arrow')}</a></section>`;
 }
 function overviewMarkup(grade){return `<div class="improve-progress-entry"><div><strong>حوّل المراجعة إلى خطوات واضحة</strong><p>اختر المادة، ثم افتح الخطة المرتبطة بإجاباتك.</p></div><div>${(paths[grade]||[]).map(subject=>`<a class="button light" href="${route(grade,subject)}" data-improvement-route>خطة ${esc(subjects[subject])}</a>`).join('')}</div></div>`;}
 function getWeekly(week,c=context()){return weeklyPlan(c.bank||context().bank,units(),state(),week,c);}
 function weeklyMarkup(week,c=context()){
  const p=getWeekly(week,c);if(!p||!p.questions.length)return '<p class="learning-note">جارٍ تجهيز محتوى هذا المسار…</p>';
  return `<div class="weekly-learning-detail"><p class="weekly-goal"><b>هدف الأسبوع:</b> ${esc(p.goal)}</p><div class="weekly-skill-tags" aria-label="مهارات الأسبوع">${p.skills.slice(0,6).map(skill=>`<span>${esc(skill)}</span>`).join('')}</div><p class="weekly-time">وقت مقترح: ${ar(p.minutes)} دقيقة، ويُعدّل بحسب احتياج الطالب.</p>${p.activities.length?`<div class="weekly-linked-activities">${p.activities.map(u=>`<div><a href="#activity/${u.id}/${u.modes.includes('quiz')?'quiz':u.modes[0]}" data-improvement-route>${icon('game')}${esc(u.title)} ${icon('arrow')}</a><a href="#activity/${u.id}/worksheet?from=${u.modes.includes('quiz')?'quiz':u.modes[0]}" data-improvement-route aria-label="ورقة نشاط ${esc(u.title)}">ورقة العمل ${icon('print')}</a></div>`).join('')}</div>`:''}<div class="weekly-assessment"><button class="button primary" data-improve-week="${p.week}" data-plan-grade="${p.grade}" data-plan-subject="${p.subject}">${p.week===1?'ابدأ قياس البداية':p.week===9?'ابدأ تقويم المسار':p.week===5?'أعد قياس الاحتياج':'تدريب وتقويم الأسبوع'} ${icon('arrow')}</button><a class="button light" href="${route(p.grade,p.subject)}" data-improvement-route>خطة المتابعة</a></div><p class="learning-note">${p.followup}</p>${p.videoQuestionId?window.nafsVideos?.contextMarkup('question',p.videoQuestionId)||'':''}</div>`;
 }
 function printMarkup(p,baseUrl){
  const url=new URL(p.hash,baseUrl).href,activity=p.activity,activityUrl=activity?new URL('#activity/'+activity.id+'/'+(activity.modes.includes('quiz')?'quiz':activity.modes[0]),baseUrl).href:null;
  const accounts=[['تيليجرام','https://t.me/upgrade_sa_academic'],['إنستغرام','https://instagram.com/upgrade.sa_academic'],['تيك توك','https://tiktok.com/@upgrade.sa_academic'],['يوتيوب','https://youtube.com/@upgradingeducationplatform'],['الموقع الإلكتروني','https://sites.google.com/view/upgrade-ex']];
  const contacts=[['053 323 4429','https://wa.me/966533234429'],['054 759 7535','https://wa.me/966547597535']];
  const accountsMarkup=`<div class="improve-print-accounts"><h3>حسابات منصة الترقية الإلكترونية</h3><div class="improve-print-whatsapp">${contacts.map(([number,href])=>`<a href="${href}" target="_blank" rel="noopener noreferrer">واتساب <bdi dir="ltr">${number}</bdi></a>`).join('')}</div><nav class="improve-print-account-links" aria-label="حسابات منصة الترقية الإلكترونية">${accounts.map(([label,href])=>`<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`).join('')}</nav></div>`;
  let qr='';try{const code=qrcode(0,'M');code.addData(url);code.make();qr=code.createSvgTag({cellSize:2,margin:8,scalable:true});}catch{}
  return `<article class="improve-print-sheet" lang="ar" dir="rtl"><header><div><small>منصة نافس · منصة الترقية الإلكترونية</small><h1>خطة تحسين مهارة</h1><p>${esc(grades[p.grade])} · ${esc(subjects[p.subject])}</p></div><div class="improve-print-qr" role="img" aria-label="العودة إلى خطة المهارة نفسها">${qr}</div></header><p class="improve-print-identity">الاسم: ____________________ &nbsp; التاريخ: _______________</p><h2>${esc(p.anchor.skill)}</h2><section><h3>الهدف</h3><p>${esc(p.goal)}</p></section><section><h3>الحاجة التي ظهرت في المحاولات</h3><p>${proofText(p)}</p><p>${esc(limits(p))}</p></section><ol><li><h3>شرح وتدريب — نحو ١٠ دقائق</h3><p>افتح مثال المهارة، ثم نفّذ تدريبها مع تفسير اختيارك. ${esc(p.anchor.hint)}</p></li><li><h3>نشاط وتطبيق — نحو ١٠ دقائق</h3><p>${activity?'نشاط «'+esc(activity.title)+'» وورقة العمل المرتبطة به.':'التدريب التفاعلي المرتبط بالمهارة.'}</p>${activityUrl?`<a href="${esc(activityUrl)}">افتح النشاط نفسه</a>`:''}</li><li><h3>${p.independent?'إعادة القياس':'مراجعة وتثبيت'} — نحو ٥ دقائق</h3><p>${p.independent?'استخدم الأسئلة البديلة التي لا توجد لها محاولة في المتابعة المحفوظة.':'أعد محاولة الأسئلة السابقة؛ هذه متابعة للتصحيح وليست اختبار انتقال مستقل.'}</p><p>${esc(p.criterion)}</p></li></ol><section class="improve-print-followup"><h3>متابعة المعلم أو المتعلم</h3><p>موعد المتابعة التالية: ____________________</p><p>هل فُسّرت الإجابة؟ ____________________</p><p>ما الذي ما زال يحتاج إلى تدريب؟ ________________________________________</p><p>الخطوة التالية: ____________________________________________________</p></section><footer class="improve-print-footer"><a class="improve-print-return" href="${esc(url)}">افتح خطة المهارة والتدريب وإعادة القياس</a>${accountsMarkup}<small>محتوى تدريبي مستقل. الخطة تصف المحاولات المحفوظة وقت طباعتها.</small></footer></article>`;
 }
 const pendingPrintPlans=new Map();
 async function printPlan(id){
  const previous=pendingPrintPlans.get(id);
  if(previous&&!previous.window?.closed)return;
  previous?.cancel?.();
  const q=byId(context().bank,id),p=q&&plan(context().bank,units(),state(),q.grade,q.subject,id);if(!p)return;
  const attempt={window:null,cancel:null};pendingPrintPlans.set(id,attempt);let win,timer;
  try{
  win=window.open('','_blank');attempt.window=win;if(!win){toast('اسمح بفتح نافذة الطباعة في المتصفح، ثم حاول مرة أخرى.');return;}
  const styles=new URL('experience.css?v=12',location.href).href,design=new URL('redesign.css?v=12',location.href).href,body=printMarkup(p,new URL('/',location.href).href);
  win.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>خطة تحسين · ${esc(p.anchor.skill)}</title><link rel="stylesheet" href="${styles}"><link rel="stylesheet" href="${design}"><link rel="stylesheet" href="${new URL('question-visuals.css?v=1',location.href).href}"><style>body{margin:0;background:#fff;padding:24px;font-family:'Nafs UI',Tahoma,sans-serif;color:#173b36}.improve-print-sheet{max-width:780px;margin:auto;line-height:1.8;font-size:15px}.improve-print-sheet header{display:flex;justify-content:space-between;border-bottom:2px solid #187c68;padding-bottom:12px}.improve-print-sheet h1{font-size:26px;margin:4px 0}.improve-print-sheet h2{font-size:21px}.improve-print-sheet h3{font-size:16px;margin:10px 0 3px}.improve-print-sheet section,.improve-print-sheet li{break-inside:avoid}.improve-print-sheet p{margin:5px 0}.improve-print-qr{width:92px;flex-shrink:0}.improve-print-qr svg{width:100%;height:auto}.improve-print-sheet ol{padding-inline-start:24px}.improve-print-sheet footer{border-top:1px solid #a8c8bf;margin-top:16px;padding-top:8px;font-size:12px;overflow-wrap:anywhere;break-inside:avoid;text-align:start}.improve-print-return{display:inline-block;font-weight:600;min-height:44px;padding:10px 0;box-sizing:border-box;margin-bottom:6px}.improve-print-accounts h3{font-size:14px;margin:0 0 2px}.improve-print-account-links a,.improve-print-whatsapp a{display:inline-block;min-height:44px;box-sizing:border-box;padding:10px 0;margin-inline-end:16px;line-height:1.6;vertical-align:middle;color:#155f67;text-underline-offset:3px}.improve-print-whatsapp bdi{white-space:nowrap;font-variant-numeric:tabular-nums}.improve-print-sheet footer small{display:block;margin-top:6px}.improve-print-sheet a:focus-visible{outline:2px solid #155f67;outline-offset:3px}.improve-print-followup p{margin:12px 0}.improve-print-tools{display:flex;justify-content:center;align-items:center;flex-wrap:wrap;margin-bottom:20px;gap:12px}.improve-print-tools button{min-height:44px;padding:8px 16px;font:inherit}@media screen and (max-width:520px){body{padding:16px}.improve-print-identity,.improve-print-followup p{overflow-wrap:anywhere}.improve-print-sheet header{gap:12px}.improve-print-sheet h1{font-size:22px}.improve-print-qr{width:76px}.improve-print-account-links a,.improve-print-whatsapp a{margin-inline-end:12px}}@page{size:A4;margin:15mm}@media print{body{padding:0}.improve-print-tools{display:none}.improve-print-sheet{max-width:none;font-size:12px;line-height:1.65}.improve-print-sheet h1{font-size:22px}.improve-print-sheet h2{font-size:18px}.improve-print-sheet h3{font-size:14px}.improve-print-followup p{margin:9px 0}.improve-print-sheet footer{font-size:10px;margin-top:4px;padding-top:6px}.improve-print-return{display:block;width:65mm;max-width:65mm;margin:0 57.5mm;text-align:center;box-sizing:border-box}.improve-print-accounts{width:65mm;max-width:65mm;margin:0 57.5mm;text-align:center;box-sizing:border-box}.improve-print-account-links a,.improve-print-whatsapp a{margin-inline:4px}.improve-print-accounts h3{font-size:11px;margin:2px 0}.improve-print-return,.improve-print-account-links a,.improve-print-whatsapp a{min-height:0;padding:1px 0;line-height:1.5}.improve-print-sheet footer small{margin-top:4px;font-size:9px}}</style></head><body><div class="improve-print-tools"><button id="printImprovement" disabled>جارٍ تجهيز الطباعة…</button><span>خطة مستقلة دون مفاتيح إجابات</span></div>${body}</body></html>`);win.document.close();
  const deadline=new Promise((_,reject)=>{attempt.cancel=()=>reject(Error('print-preview-closed'));timer=setTimeout(()=>reject(Error('print-preparation-timeout')),15000);});
  const prepare=async()=>{const identity=window.NafsPrintBrand.ready(win.document);await Promise.all([identity,...[...win.document.images].map(image=>image.decode()),...[...win.document.querySelectorAll('link[rel="stylesheet"]')].map(sheet=>sheet.sheet?Promise.resolve():new Promise((resolve,reject)=>{sheet.addEventListener('load',resolve,{once:true});sheet.addEventListener('error',reject,{once:true});}))]);await win.document.fonts.ready;};
  await Promise.race([prepare(),deadline]);
  if(win.closed)return;const button=win.document.getElementById('printImprovement');button.disabled=false;button.textContent='طباعة / حفظ PDF';button.onclick=()=>win.print();
  }catch(error){
   if(win&&!win.closed){const button=win.document.getElementById('printImprovement');if(button)button.textContent=error?.message==='print-preparation-timeout'?'استغرق التجهيز وقتًا طويلًا. أعد فتح الطباعة.':'تعذّر تجهيز التنسيق. أعد فتح الطباعة.';}
   else if(!win)toast('تعذّر فتح نافذة الطباعة. أعد المحاولة.');
  }finally{
   clearTimeout(timer);attempt.cancel=null;
   // An older closed preview must never unlock a newer attempt for the same skill.
   if(pendingPrintPlans.get(id)===attempt)pendingPrintPlans.delete(id);
  }
 }
 document.addEventListener('click',event=>{
  const target=event.target.closest('button,a');if(!target)return;
  if(target.hasAttribute('data-improvement-route')){if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;const hash=target.getAttribute('href');if(!hash?.startsWith('#'))return;event.preventDefault();navigate(hash);return;}
  if(target.hasAttribute('data-improve-filter')){filter=target.dataset.improveFilter;render();return;}
  if(target.hasAttribute('data-improve-start')){const q=byId(context().bank,target.dataset.improveStart),p=q&&plan(context().bank,units(),state(),q.grade,q.subject,q.id);if(!p)return;const followup=target.dataset.improvePurpose==='reassessment',repeat=followup&&!p.independent,purpose=followup&&p.independent?'reassessment':'practice';window.nafsLearning.startTargeted(followup?p.reassessmentIds:p.practiceIds,{focusQuestionId:p.anchor.id,purpose,...(repeat?{mode:'review',repeat:true}:{}),assistedIds:!followup?p.practiceIds.filter(id=>explained.has(id)):[]});return;}
  if(target.hasAttribute('data-improve-week')){const p=getWeekly(Number(target.dataset.improveWeek),{grade:target.dataset.planGrade,subject:target.dataset.planSubject});if(p)window.nafsLearning.startTargeted(p.questionIds,{mode:p.mode});return;}
  if(target.hasAttribute('data-improve-print'))printPlan(target.dataset.improvePrint);
 });
 document.addEventListener('change',event=>{if(!event.target.matches('[data-improve-grade],[data-improve-subject]'))return;const c=current();if(!c)return;const grade=event.target.matches('[data-improve-grade]')?event.target.value:c.grade,subject=event.target.matches('[data-improve-subject]')?event.target.value:paths[grade].includes(c.subject)?c.subject:'math';open(grade,subject);});
 document.addEventListener('toggle',event=>{if(event.target.matches?.('[data-improve-explanation]')&&event.target.open)explained.add(event.target.dataset.improveExplanation);},true);
 window.addEventListener('nafs-video-open',event=>{if(view==='improvement'&&event.detail?.kind==='question')explained.add(event.detail.id);});
 window.renderNafsImprovement=render;
 window.nafsImprovement={open,planLink:route,weeklyMarkup,weeklyPlan:getWeekly,resultMarkup,overviewMarkup,printMarkup};
 window.dispatchEvent(new Event('nafs-improvement-ready'));
 window.addEventListener('nafs-activities-ready',()=>{if(view==='improvement')render();});
 window.addEventListener('nafs-learning-hydrated',()=>{if(view==='improvement')render();});
})();
