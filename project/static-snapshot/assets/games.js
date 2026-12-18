'use strict';
(() => {
 const area=document.querySelector('#learningArea'),KEY='nafs-games-v1';
 let packs=null,error=false,selectedKind=null,state={version:1,history:[],active:null};
 try{const s=JSON.parse(localStorage.getItem(KEY)||'null');if(s?.version===1&&Array.isArray(s.history)){state={version:1,history:s.history.slice(-60),active:s.active||null};}}catch{}
 const kinds={match:{title:'وصل الفكرة',desc:'اربط المفهوم بما يناسبه. أربع علاقات تصنع صورة أوضح.',icon:'link',color:'blue',tag:'مطابقة المفاهيم'},order:{title:'رتّب طريق الحل',desc:'حرّك الخطوات، وابنِ تسلسلًا يصل بك إلى النتيجة.',icon:'layers',color:'violet',tag:'التسلسل والتخطيط'},error:{title:'محقق الأخطاء',desc:'ثلاث عبارات. اكتشف العبارة غير الدقيقة وصحّحها.',icon:'target',color:'coral',tag:'تفكير ناقد'},evidence:{title:'الدليل من النص',desc:'اقرأ الادعاء، واختر من النص ما يثبته مباشرة.',icon:'book',color:'mint',tag:'فهم واستدلال'},number:{title:'مختبر الأعداد',desc:'ابنِ عددًا، أو لوّن كسرًا، أو وازن معادلة. كل مرة تحدٍ جديد.',icon:'math',color:'amber',tag:'نماذج رياضية'},challenge:{title:'سُلّم المهارة',desc:'جولة قصيرة تبدأ مما تحتاج إلى مراجعته.',icon:'spark',color:'blue',tag:'تدريب متكيّف'}};
 const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
 const ctx=()=>window.nafsLearning?.context();
 const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(state));}catch{toast('تعذّر حفظ النشاط على الجهاز.');}window.dispatchEvent(new Event('nafs-state-change'));};
 fetch('/games-data.json?v=3').then(r=>{if(!r.ok)throw Error();return r.json();}).then(d=>{packs=d;if(view==='games')renderGames();}).catch(()=>{error=true;if(view==='games')renderGames();});
 function group(kind){return packs?.[kind==='match'?'matches':kind==='order'?'orders':kind==='error'?'errors':'evidence']||[];}
 function available(kind){const c=ctx();if(!c||!packs)return [];return group(kind).filter(p=>kind==='evidence'?p.passage.startsWith('test-'+c.grade+'-reading'):p.grade===c.grade&&p.subject===c.subject);}
 function catalog(){
  const c=ctx(),history=state.history.filter(h=>h.grade===c.grade),items=['match','order','error',c.subject==='math'?'number':c.subject==='reading'?'evidence':null,'challenge'].filter(Boolean);
  area.innerHTML=`<div class="learn-heading"><div><span class="eyebrow dark">تجربة، واكتشاف، وفهم</span><h1>العب بالمهارة. وتعلّم الفكرة.</h1><p>اختر صفك ومادتك، ثم الطريقة التي تحب أن تفكر بها.</p></div><span class="count-badge">${ar(history.length)} نشاطًا مكتملًا</span></div>${window.nafsLearning.gradePicker()}${window.nafsLearning.subjectPicker()}<div class="game-intro"><span>${icon('game')}</span><p>الأنشطة مرتبطة بمهارات المسار المختار. يمكنك المحاولة دون مؤقت، ودون مقارنة بالآخرين.</p></div><div class="games-grid">${items.map((k,i)=>{const m=kinds[k];return `<button class="game-tile ${m.color}" data-launch-game="${k}"><div class="game-tile-top"><span class="game-index">0${i+1}</span>${icon(m.icon==='link'?'bookmark':m.icon==='layers'?'calendar':m.icon)}</div><div class="mini-game-art ${k}" aria-hidden="true"><i></i><i></i><i></i><i></i></div><span class="game-tag">${m.tag}</span><h2>${m.title}</h2><p>${m.desc}</p><span class="game-go">ابدأ النشاط ${icon('arrow')}</span></button>`;}).join('')}</div><div class="game-footer-note">${icon('info')}<p>تعرض أنشطة اللعب تقدمك داخل النشاط، ولا تُعد درجاتها تشخيصًا معياريًا. المحاولة مع التلميح تبقى فرصة للتعلّم.</p></div>`;
 }
 function open(kind){
  const c=ctx();if(kind==='challenge'){window.nafsLearning.startQuick();return;}
  const choices=available(kind);if(kind!=='number'&&!choices.length){toast('لا يوجد نشاط من هذه الطريقة للمسار المختار.');return;}
  const p=choices[Math.floor(Math.random()*choices.length)],base={kind,grade:c.grade,subject:c.subject,packId:p?.id||p?.passage||null,started:Date.now(),attempts:0,done:false,feedback:'',assisted:false};
  if(kind==='match')Object.assign(base,{left:shuffle(p.pairs.map((_,i)=>i)),right:shuffle(p.pairs.map((_,i)=>i)),matched:[],chosen:null});
  if(kind==='order'){let order=shuffle(p.steps.map((_,i)=>i));if(order.every((n,i)=>n===i))order.push(order.shift());Object.assign(base,{order,checked:false});}
  if(kind==='error')Object.assign(base,{order:shuffle([0,1,2]),chosen:null});
  if(kind==='evidence')base.chosen=null;
  if(kind==='number')Object.assign(base,newNumber(c.grade));
  state.active=base;selectedKind=kind;save();renderGames();window.scrollTo({top:0,behavior:'smooth'});
 }
 function newNumber(g){
  const rand=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
  if(g==='g3'){const target=rand(102,987);return {model:'place',target,digits:[0,0,0]};}
  if(g==='g6'){const base=rand(0,1)?4:3,den=base===4?8:12,num=rand(1,base-1);return {model:'fraction',base,num,den,cells:[]};}
  const a=rand(2,6),x=rand(-5,7),b=rand(1,9);return {model:'equation',a,b,x,c:a*x+b,value:''};
 }
 function activePack(a){return group(a.kind).find(p=>(p.id||p.passage)===a.packId);}
 function validActive(a){
  if(!a||!['g3','g6','g9'].includes(a.grade)||!['math','reading','science'].includes(a.subject)||!kinds[a.kind]||a.kind==='challenge'||!Number.isFinite(a.started)||!Number.isInteger(a.attempts)||a.attempts<0||a.attempts>10000||typeof a.done!=='boolean'||typeof a.assisted!=='boolean'||typeof a.feedback!=='string'||a.feedback.length>1000)return false;
  const p=activePack(a),perm=(v,n)=>Array.isArray(v)&&v.length===n&&new Set(v).size===n&&v.every(x=>Number.isInteger(x)&&x>=0&&x<n);
  if(a.kind==='number'){
   if(a.subject!=='math')return false;
   if(a.grade==='g3')return a.model==='place'&&Number.isInteger(a.target)&&a.target>=102&&a.target<=987&&Array.isArray(a.digits)&&a.digits.length===3&&a.digits.every(x=>Number.isInteger(x)&&x>=0&&x<=9);
   if(a.grade==='g6')return a.model==='fraction'&&[3,4].includes(a.base)&&a.den===(a.base===4?8:12)&&Number.isInteger(a.num)&&a.num>0&&a.num<a.base&&Array.isArray(a.cells)&&new Set(a.cells).size===a.cells.length&&a.cells.every(x=>Number.isInteger(x)&&x>=0&&x<a.den);
   return a.model==='equation'&&Number.isInteger(a.a)&&a.a>=2&&a.a<=6&&Number.isInteger(a.b)&&a.b>=1&&a.b<=9&&Number.isInteger(a.x)&&a.x>=-5&&a.x<=7&&a.c===a.a*a.x+a.b&&typeof a.value==='string'&&(a.value===''||Number.isFinite(Number(a.value)));
  }
  if(!p)return false;
  if(a.kind==='evidence')return p.passage.startsWith('test-'+a.grade+'-reading')&&(a.chosen===null||Number.isInteger(a.chosen)&&a.chosen>=0&&a.chosen<sentences(ctx().bank.passages[p.passage]).length);
  if(p.grade!==a.grade||p.subject!==a.subject)return false;
  if(a.kind==='match')return perm(a.left,p.pairs.length)&&perm(a.right,p.pairs.length)&&Array.isArray(a.matched)&&new Set(a.matched).size===a.matched.length&&a.matched.every(x=>Number.isInteger(x)&&x>=0&&x<p.pairs.length)&&(a.chosen===null||Number.isInteger(a.chosen)&&a.chosen>=0&&a.chosen<p.pairs.length&&!a.matched.includes(a.chosen));
  if(a.kind==='order')return perm(a.order,p.steps.length);
  return perm(a.order,3)&&(a.chosen===null||Number.isInteger(a.chosen)&&a.chosen>=0&&a.chosen<3);
 }
 function validHistory(h){return typeof h?.id==='string'&&h.id.length<100&&Number.isFinite(h.time)&&['g3','g6','g9'].includes(h.grade)&&['math','reading','science'].includes(h.subject)&&kinds[h.kind]&&Number.isInteger(h.attempts)&&h.attempts>=0&&typeof h.assisted==='boolean';}
 function complete(){const a=state.active;if(a.done)return;a.done=true;state.history.push({id:a.kind+'-'+a.started,grade:a.grade,subject:a.subject,kind:a.kind,time:Date.now(),attempts:a.attempts,assisted:a.assisted});state.history=state.history.slice(-60);save();}
 function heading(a,title,desc){return `<div class="session-header"><button class="text-button" data-game-action="catalog">${icon('chevron')}كل الأنشطة</button><span>${grades[a.grade]} · ${subjects[a.subject]}</span><span class="activity-pill">${kinds[a.kind].tag}</span></div><div class="game-heading"><span class="eyebrow dark">${kinds[a.kind].title}</span><h1>${esc(title)}</h1><p>${esc(desc)}</p></div>`;}
 function feedback(a,explanation){return a.done?`<div class="game-success" role="status"><span class="success-mark">${icon('check')}</span><div><h2>اكتملت الفكرة. أحسنت!</h2><p>${esc(explanation)}</p><small>عدد المحاولات: ${ar(a.attempts)}${a.assisted?' · استُخدمت المساعدة':''}</small></div><button class="button primary" data-game-action="again">جولة أخرى ${icon('arrow')}</button></div>`:a.feedback?`<div class="game-feedback" role="status">${icon('info')}<p>${esc(a.feedback)}</p></div>`:'';}
 function renderMatch(a,p){
  return heading(a,p.title,'اختر مفهومًا من اليمين، ثم العلاقة المناسبة له من اليسار.')+`<div class="match-progress"><span>${ar(a.matched.length)} من ${ar(p.pairs.length)} روابط صحيحة</span><div class="session-track"><i style="width:${a.matched.length/p.pairs.length*100}%"></i></div></div><div class="match-board"><div><span class="board-label">المفهوم</span>${a.left.map(i=>`<button class="match-card ${a.chosen===i?'selected':''} ${a.matched.includes(i)?'matched':''}" data-match-left="${i}" ${a.matched.includes(i)?'disabled':''} aria-pressed="${a.chosen===i}"><span>${window.nafsLearning.numberSpan(p.pairs[i][0])}</span>${a.matched.includes(i)?icon('check'):'<i></i>'}</button>`).join('')}</div><div><span class="board-label">ما يناسبه</span>${a.right.map(i=>`<button class="match-card ${a.matched.includes(i)?'matched':''}" data-match-right="${i}" ${a.matched.includes(i)||a.chosen===null?'disabled':''}><span>${window.nafsLearning.numberSpan(p.pairs[i][1])}</span>${a.matched.includes(i)?icon('check'):'<i></i>'}</button>`).join('')}</div></div>${feedback(a,p.explanation)}`;
 }
 function renderOrder(a,p){return heading(a,p.title,'استخدم السهمين لنقل كل خطوة، ثم تحقّق من التسلسل.')+`<div class="order-board">${a.order.map((id,pos)=>`<div class="order-step ${a.checked&&id===pos?'in-place':''}"><span class="step-number">${ar(pos+1)}</span><p>${window.nafsLearning.numberSpan(p.steps[id])}</p><div class="step-controls"><button data-order-up="${pos}" class="icon-button" aria-label="نقل الخطوة ${ar(pos+1)} إلى أعلى" ${pos===0||a.done?'disabled':''}>↑</button><button data-order-down="${pos}" class="icon-button" aria-label="نقل الخطوة ${ar(pos+1)} إلى أسفل" ${pos===a.order.length-1||a.done?'disabled':''}>↓</button></div></div>`).join('')}</div>${!a.done?`<div class="game-commands"><button class="button primary" data-game-action="check">تحقّق من الترتيب ${icon('check')}</button><button class="text-button" data-game-action="help">أحتاج أول خطوة</button></div>`:''}${feedback(a,p.explanation)}`;}
 function renderError(a,p){const passage=ctx().bank.passages[p.passage];return heading(a,p.title,'اختر العبارة التي تحتاج إلى تصحيح، ثم تحقّق من سبب اختيارك.')+`${passage?`<details class="game-passage"><summary>${icon('book')}اقرأ النص: ${esc(passage.title)}</summary><p>${esc(passage.body)}</p></details>`:''}<div class="error-board">${a.order.map((i,pos)=>`<button class="statement-card ${a.chosen===i?'selected':''} ${a.done&&i===p.wrong?'correct':''}" data-error-choice="${i}" aria-pressed="${a.chosen===i}" ${a.done?'disabled':''}><span>${ar(pos+1)}</span><p>${window.nafsLearning.numberSpan(p.statements[i])}</p>${a.chosen===i?icon('target'):''}</button>`).join('')}</div>${!a.done?`<div class="game-commands"><button class="button primary" data-game-action="check" ${a.chosen===null?'disabled':''}>اكتشفت الخطأ ${icon('check')}</button></div>`:''}${feedback(a,p.correction)}`;}
 function sentences(p){return p.body.match(/[^.؟!?]+[.؟!?]?/g).map(s=>s.trim()).filter(Boolean);}
 function renderEvidence(a,p){const passage=ctx().bank.passages[p.passage],parts=sentences(passage);return heading(a,'ما الدليل المناسب؟','انقر الجملة التي تدعم الادعاء. اختر جملة من النص نفسه.')+`<div class="evidence-claim"><span>${icon('target')}الادعاء</span><h2>${esc(p.claim)}</h2></div><section class="evidence-text"><div><span class="subject-tag reading">${esc(passage.title)}</span><small>كل جملة قابلة للاختيار</small></div>${parts.map((sentence,i)=>`<button class="evidence-sentence ${a.chosen===i?'selected':''}" data-evidence-choice="${i}" aria-pressed="${a.chosen===i}" ${a.done?'disabled':''}>${esc(sentence)}</button>`).join('')}</section>${!a.done?`<div class="game-commands"><button class="button primary" data-game-action="check" ${a.chosen===null?'disabled':''}>هذا دليلي ${icon('check')}</button></div>`:''}${feedback(a,p.explanation)}`;}
 function renderNumber(a){
  let board='',title='',desc='',explanation='';
  if(a.model==='place'){
   const value=a.digits[0]*100+a.digits[1]*10+a.digits[2];title='ابنِ العدد '+ar(a.target);desc='غيّر عدد المئات والعشرات والآحاد حتى تمثّل العدد المطلوب.';explanation='قيمة العدد = المئات × ١٠٠ + العشرات × ١٠ + الآحاد.';
   board=`<div class="number-output"><span>العدد الذي بنيته</span><b>${ar(value)}</b></div><div class="place-board">${['مئات','عشرات','آحاد'].map((name,i)=>`<div class="place-column"><span>${name}</span><label class="sr-only" for="digit-${i}">عدد ${name}</label><select id="digit-${i}" data-place-digit="${i}" ${a.done?'disabled':''}>${Array.from({length:10},(_,n)=>`<option ${a.digits[i]===n?'selected':''} value="${n}">${ar(n)}</option>`).join('')}</select><div class="place-blocks">${Array.from({length:a.digits[i]},()=>'<i></i>').join('')}</div></div>`).join('')}</div>`;
  }else if(a.model==='fraction'){
   title='لوّن '+ar(a.num)+'/'+ar(a.base)+' من اللوحة';desc='المربعات متساوية المساحة. انقر المربعات لتلوينها أو إلغاء تلوينها.';explanation='الكسر المطلوب يعادل '+ar(a.num*a.den/a.base)+'/'+ar(a.den)+'؛ أي '+ar(a.num*a.den/a.base)+' مربعات من '+ar(a.den)+'.';
   board=`<div class="fraction-lab"><div class="fraction-grid" style="--cols:4">${Array.from({length:a.den},(_,i)=>`<button data-fraction-cell="${i}" class="${a.cells.includes(i)?'painted':''}" aria-label="المربع ${ar(i+1)}" aria-pressed="${a.cells.includes(i)}" ${a.done?'disabled':''}>${a.cells.includes(i)?icon('check'):''}</button>`).join('')}</div><div class="fraction-status"><span>ما لوّنته الآن</span><strong><bdi dir="ltr">${ar(a.cells.length)} / ${ar(a.den)}</bdi></strong><small>من إجمالي المربعات المتساوية</small></div></div>`;
  }else{
   title='وازن المعادلة';desc='جرّب قيمة لـ x، ولاحظ قيمة الطرف الأيسر. نبحث عن قيمة تجعل الطرفين متساويين.';explanation=`نطرح ${a.b} من الطرفين، ثم نقسم على ${a.a}، فنحصل على x = ${a.x}.`;
   const has=a.value!=='',left=has?a.a*Number(a.value)+a.b:null,balanced=left===a.c;
   board=`<div class="equation-banner"><bdi dir="ltr">${a.a}x + ${a.b} = ${a.c}</bdi></div><div class="balance-lab ${balanced?'balanced':''}"><div><small>الطرف الأيسر</small><strong id="equationLeft">${has?ar(left):'؟'}</strong></div><span class="balance-equal">${has?(balanced?'=':left>a.c?'>':'<'):'='}</span><div><small>الطرف الأيمن</small><strong>${ar(a.c)}</strong></div></div><label class="equation-input" for="equationValue">قيمة x التي أقترحها<input id="equationValue" type="number" min="-99" max="99" step="1" inputmode="decimal" value="${esc(a.value)}" ${a.done?'disabled':''}></label><button class="button light" type="button" data-equation-sign ${a.done?'disabled':''}>تبديل الإشارة + / −</button>`;
  }
  return heading(a,title,desc)+`<section class="number-lab">${board}${!a.done?`<div class="game-commands"><button class="button primary" data-game-action="check">تحقّق من النموذج ${icon('check')}</button></div>`:''}</section>${feedback(a,explanation)}`;
 }
 function renderGames(){
  if(!area||view!=='games')return;if(!packs||!ctx()?.bank){area.innerHTML=error?'<div class="welcome-empty"><h2>تعذّر تجهيز الأنشطة</h2><p>تحقق من الاتصال ثم أعد فتح الصفحة.</p></div>':'<div class="learning-loading">جارٍ تجهيز الأنشطة…</div>';return;}
  state.history=state.history.filter(validHistory);const a=state.active,c=ctx();if(!a||a.grade!==c.grade||a.subject!==c.subject)return catalog();
  if(!validActive(a)){state.active=null;save();return catalog();}
  const p=activePack(a);area.innerHTML=a.kind==='match'?renderMatch(a,p):a.kind==='order'?renderOrder(a,p):a.kind==='error'?renderError(a,p):a.kind==='evidence'?renderEvidence(a,p):renderNumber(a);
 }
 function check(){const a=state.active,p=activePack(a);if(!a||a.done)return;a.attempts++;
  if(a.kind==='order'){a.checked=true;if(a.order.every((id,i)=>id===i))complete();else a.feedback='اقتربت من الحل. الخطوات المظللة في موضعها الصحيح؛ راجع ترتيب البقية.';}
  if(a.kind==='error'){if(a.chosen===p.wrong)complete();else a.feedback='هذه العبارة صحيحة في سياق النشاط. ابحث عن العبارة التي تخالف المفهوم أو النص.';}
  if(a.kind==='evidence'){const sentence=sentences(ctx().bank.passages[p.passage])[a.chosen];if(sentence===p.evidence)complete();else a.feedback='هذه الجملة لا تثبت الادعاء مباشرة. ابحث عما يذكر الفكرة نفسها أو سببها بوضوح.';}
  if(a.kind==='number'){const ok=a.model==='place'?a.digits[0]*100+a.digits[1]*10+a.digits[2]===a.target:a.model==='fraction'?a.cells.length===a.num*a.den/a.base:a.value!==''&&Number(a.value)===a.x;if(ok)complete();else a.feedback=a.model==='fraction'?'قارن عدد المربعات الملونة بالكسر المطلوب. يمكن كتابة الكسر بمقام يساوي عدد المربعات.':a.model==='place'?'راجع قيمة كل منزلة، ثم اجمع قيم المنازل الثلاث.':'الطرفان غير متساويين بعد. جرّب عكس عمليتي الجمع والضرب.';}
  save();renderGames();$('.game-success, .game-feedback')?.scrollIntoView({block:'nearest',behavior:'smooth'});
 }
 area.addEventListener('click',e=>{
  if(view!=='games')return;const launch=e.target.closest('[data-launch-game]');if(launch)return open(launch.dataset.launchGame);
  const action=e.target.closest('[data-game-action]')?.dataset.gameAction;
  if(action==='catalog'){state.active=null;save();return catalog();}if(action==='again')return open(state.active.kind);if(action==='check')return check();
  const a=state.active;if(!a||a.done)return;
  const left=e.target.closest('[data-match-left]');if(left){a.chosen=Number(left.dataset.matchLeft);a.feedback='';save();return renderGames();}
  const right=e.target.closest('[data-match-right]');if(right&&a.chosen!==null){const id=Number(right.dataset.matchRight);if(a.chosen===id){a.matched.push(id);a.chosen=null;a.feedback='رابط صحيح. أكمل العلاقة التالية.';if(a.matched.length===activePack(a).pairs.length){a.attempts++;complete();}}else{a.attempts++;a.feedback='جرّب رابطًا آخر. اقرأ المفهوم وما تعنيه العبارة المقابلة.';}save();return renderGames();}
  const up=e.target.closest('[data-order-up]'),down=e.target.closest('[data-order-down]');if(up||down){const i=Number(up?up.dataset.orderUp:down.dataset.orderDown),j=i+(up?-1:1);if(j>=0&&j<a.order.length){[a.order[i],a.order[j]]=[a.order[j],a.order[i]];a.checked=false;a.feedback='';save();renderGames();area.querySelector('[data-order-'+(up?'up':'down')+'=\"'+j+'\"]')?.focus({preventScroll:true});}return;}
  const statement=e.target.closest('[data-error-choice]');if(statement){a.chosen=Number(statement.dataset.errorChoice);a.feedback='';save();return renderGames();}
  const sentence=e.target.closest('[data-evidence-choice]');if(sentence){a.chosen=Number(sentence.dataset.evidenceChoice);a.feedback='';save();return renderGames();}
  const cell=e.target.closest('[data-fraction-cell]');if(cell){const i=Number(cell.dataset.fractionCell);a.cells=a.cells.includes(i)?a.cells.filter(n=>n!==i):[...a.cells,i];a.feedback='';save();return renderGames();}
  if(e.target.closest('[data-equation-sign]')&&a.kind==='number'&&a.model==='equation'){a.value=String(-(Number(a.value)||1));save();return renderGames();}
  if(action==='help'&&a.kind==='order'){a.assisted=true;const first=a.order.indexOf(0);a.order.splice(first,1);a.order.unshift(0);a.feedback='أُثبتت الخطوة الأولى. حاول ترتيب ما يأتي بعدها.';save();renderGames();}
 });
 area.addEventListener('change',e=>{if(view!=='games'||!state.active)return;if(e.target.dataset.placeDigit!==undefined){state.active.digits[Number(e.target.dataset.placeDigit)]=Number(e.target.value);save();renderGames();}});
 area.addEventListener('input',e=>{if(view!=='games'||!state.active||e.target.id!=='equationValue')return;const a=state.active;a.value=e.target.value;save();const left=a.value===''?null:a.a*Number(a.value)+a.b,balanced=left===a.c;$('#equationLeft').textContent=left===null?'؟':ar(left);$('.balance-equal').textContent=left===null?'=':balanced?'=':left>a.c?'>':'<';$('.balance-lab').classList.toggle('balanced',balanced);});
 window.renderNafsGames=renderGames;
 window.nafsGames={launch:open,getState:()=>JSON.parse(JSON.stringify(state)),setState:s=>{if(s?.version===1&&Array.isArray(s.history)){state={version:1,history:s.history.filter(validHistory).slice(-60),active:s.active&&typeof s.active==='object'?JSON.parse(JSON.stringify(s.active)):null};save();if(view==='games')renderGames();}}};
})();
