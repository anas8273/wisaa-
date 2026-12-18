'use strict';
(() => {
  // Enhancement only: learning state and navigation commit before motion starts.
  const area=document.querySelector('#learningArea'),content=document.querySelector('#contentArea');
  const system=matchMedia('(prefers-reduced-motion: reduce)'),running=new Map(),seenArt=new Set(),observed=new Set();
  const motionAllowed=()=>!printing&&!document.hidden&&!system.matches&&!document.body.classList.contains('motion-reduced');
  const easing='cubic-bezier(.2,.75,.25,1)';
  let printing=false;
  let lastView='',lastPath='',lastRoute='',lastQuestion='',lastFeedback='',lastCatalog='',lastProgress=null,lastSelectionReady=false,focusMode=false,focusRoute='',focusAnchor=null;
  const toolbar=document.querySelector('#studyToolbar'),focusButton=document.querySelector('#studyFocusToggle'),focusLabel=document.querySelector('#studyFocusLabel');
  function cancel(root){for(const [el,animation] of running){if(!root||root===el||root.contains(el)){animation.cancel();running.delete(el);}}}
  function animate(el,frames,options={}){
    if(!el?.isConnected||(typeof el.getClientRects==='function'&&!el.getClientRects().length)||!motionAllowed()||typeof el.animate!=='function')return null;
    running.get(el)?.cancel();
    try{const animation=el.animate(frames,{duration:220,easing,...options});running.set(el,animation);const cleanup=()=>{if(running.get(el)===animation)running.delete(el);};animation.finished?.then(cleanup,cleanup);return animation;}catch{return null;}
  }
  function announce(message){const status=document.querySelector('#experienceStatus');if(status)status.textContent=message;}
  function confirmPath(root,previousPath,path){
    // The rendered controls are the source of truth. Feedback follows the
    // committed selection, including a subject changed by a grade boundary.
    // It never moves focus or delays the next click.
    const before=previousPath.split(':'),after=path.split(':');
    const grade=root.querySelector('button[data-grade][aria-pressed="true"]');
    const subject=root.querySelector('button[data-subject][aria-pressed="true"]');
    for(const [control,changed] of [[grade,before[0]!==after[0]],[subject,before[1]!==after[1]]]){
      if(changed)animate(control,[{boxShadow:'0 0 0 0 rgba(23,111,123,0)'},{boxShadow:'0 0 0 4px rgba(23,111,123,.18)',offset:.4},{boxShadow:'0 0 0 7px rgba(23,111,123,0)'}],{duration:240});
    }
    const gradeText=grade?.textContent?.trim(),subjectText=subject?.textContent?.trim();
    if(gradeText&&subjectText){
      const next=root.querySelector('.start-card h2')?.textContent?.trim();
      announce(`مسارك الآن: ${gradeText}، ${subjectText}.${next?' الخطوة التالية: '+next+'.':''}`);
    }
  }
  function activeTask(){return !area.hidden&&!!area.querySelector('.playground,.question-layout,.activity-result,.result-hero');}
  function setFocus(enabled,{restore=true}={}){
    enabled=Boolean(enabled&&activeTask());if(focusMode===enabled)return;
    if(enabled){focusAnchor=area.querySelector('.play-question,#answerForm legend,.activity-result h2,.result-hero h1,h1');focusRoute=location.hash;}
    focusMode=enabled;document.body.classList.toggle('study-focus',enabled);
    focusButton?.setAttribute('aria-pressed',String(enabled));if(focusLabel)focusLabel.textContent=enabled?'إنهاء التركيز':'وضع التركيز';
    announce(enabled?'وضع التركيز مفعّل. يمكنك إنهاؤه من الزر أو بمفتاح Escape.':'عدت إلى العرض الكامل.');
    if(restore){window.nafsUI?.focus(focusButton);const target=area.querySelector('.play-question,#answerForm legend,.activity-result h2,.result-hero h2')||focusAnchor;target?.scrollIntoView({block:'start',behavior:'instant'});}
  }
  focusButton?.addEventListener('click',()=>setFocus(!focusMode));
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!event.defaultPrevented&&focusMode&&!document.querySelector('dialog[open]')){event.preventDefault();setFocus(false);}});
  // Explicit navigation can re-open the same route (for example from search).
  // Restore its visible page heading before the app moves keyboard focus there.
  // Ordinary answer/question redraws do not dispatch this navigation event.
  window.addEventListener('nafs-navigation',()=>{cancel();if(focusMode)setFocus(false,{restore:false});});
  function refreshFocus(){
    const available=activeTask();if(toolbar)toolbar.hidden=!available;
    if(!available&&focusMode)setFocus(false,{restore:false});
    if(focusMode&&location.hash!==focusRoute)setFocus(false,{restore:false});
    if(toolbar){const label=area.querySelector('.activity-heading h1,.session-header>span,.learn-heading h1');const el=document.querySelector('#studyContext');const text=label?.textContent?.trim()||'مساحة تركيزك';if(el&&el.textContent!==text)el.textContent=text;}
  }
  function playArt(el){
    const key=el.dataset.experienceArt;if(seenArt.has(key)||!motionAllowed())return;
    seenArt.add(key);
    for(const path of el.querySelectorAll('[data-route-stroke]'))animate(path,[{strokeDashoffset:'1'},{strokeDashoffset:'0'}],{duration:1900,easing:'cubic-bezier(.3,.05,.3,1)'});
    [...el.querySelectorAll('[data-route-node]')].forEach((node,i)=>animate(node,[{transform:'translateY(7px) rotate(-2deg)'},{transform:'translateY(-3px) rotate(1deg)',offset:.65},{transform:'translateY(0) rotate(0)'}],{duration:900,delay:i*200}));
  }
  const intersection=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting)playArt(entry.target);else cancel(entry.target);}},{threshold:.3}):null;
  function registerArt(){
    for(const el of observed)if(!el.isConnected){intersection?.unobserve(el);observed.delete(el);cancel(el);}
    for(const el of document.querySelectorAll('[data-experience-art]'))if(!observed.has(el)){observed.add(el);if(intersection)intersection.observe(el);else playArt(el);}
  }
  function refresh(){
    for(const [el,animation] of running)if(!el.isConnected){animation.cancel();running.delete(el);}
    refreshFocus();registerArt();
    const screen=document.body.dataset.screen||'',path=(document.body.dataset.grade||'')+':'+(document.body.dataset.currentSubject||''),root=area.hidden?content:area;
    const selectionReady=Boolean(document.body.dataset.grade&&document.body.dataset.currentSubject&&root.querySelector('button[data-grade][aria-pressed="true"]')&&root.querySelector('button[data-subject][aria-pressed="true"]'));
    const question=root.querySelector('.play-question,#answerForm legend,.flip-card,.play-title');
    const questionKey=(question?.textContent||'')+'|'+(root.querySelector('.session-count,.play-status b')?.textContent||'');
    const feedback=root.querySelector('.play-feedback,.feedback,.activity-result,.result-hero');
    const feedbackKey=feedback?.textContent?.trim()||'';
    if(screen!==lastView||location.hash!==lastRoute){
      animate(root.querySelector('.home-intro-copy,.page-heading,.learn-heading,.section-heading,.activity-heading,.session-header'),[{opacity:.7,transform:'translateY(-5px)'},{opacity:1,transform:'translateY(0)'}],{duration:240});
    }else if(path!==lastPath){
      // Body context and selected controls can arrive in separate startup
      // renders. Establish a complete previous selection before announcing
      // changes; the first hydrated path is not a user interaction.
      if(lastSelectionReady&&selectionReady)confirmPath(root,lastPath,path);
      const panel=root.querySelector('.start-card-copy,.activity-grid,.mode-grid,.video-grid');
      // Keep controls under the pointer while their content changes. In the
      // start card, a transform would also re-anchor its stretched action.
      animate(panel,[{opacity:.8},{opacity:1}],{duration:180});
    }else if(questionKey&&questionKey!==lastQuestion){
      animate(question,[{opacity:.7,transform:'translateX(-7px)'},{opacity:1,transform:'translateX(0)'}],{duration:190});
    }
    const catalog=root.querySelector('#activityGrid,#resourceGrid,#videoResults');
    const catalogKey=catalog?[...catalog.querySelectorAll('h2,h3,.card-title')].map(el=>el.textContent).join('|'):'';
    if(catalogKey!==lastCatalog&&lastCatalog&&screen===lastView&&path===lastPath)animate(catalog,[{opacity:.65},{opacity:1}],{duration:160});
    if(feedbackKey&&feedbackKey!==lastFeedback){
      animate(feedback,[{opacity:.6,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}],{duration:240});
    }
    const progress=root.querySelector('.play-track i,.session-track i');
    if(progress){const width=parseFloat(progress.style.width);if(lastProgress&&lastProgress.path===location.hash&&Number.isFinite(width)&&width>0&&lastProgress.value!==width)animate(progress,[{transform:`scaleX(${Math.max(0,lastProgress.value/width)})`},{transform:'scaleX(1)'}],{duration:320});lastProgress={path:location.hash,value:width};}else lastProgress=null;
    lastView=screen;lastPath=path;lastRoute=location.hash;lastQuestion=questionKey;lastFeedback=feedbackKey;lastCatalog=catalogKey;lastSelectionReady=selectionReady;
    if(!motionAllowed())cancel();
  }
  document.addEventListener('toggle',event=>{const el=event.target;if(el.tagName==='DETAILS'&&el.open){const panel=[...el.children].find(child=>child.tagName!=='SUMMARY');animate(panel,[{opacity:.6,transform:'translateY(-3px)'},{opacity:1,transform:'translateY(0)'}],{duration:180});}},true);
  const dialogs=new MutationObserver(records=>{for(const {target} of records){if(target.open)animate(target,[{opacity:.8,transform:'translateY(7px) scale(.995)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:180});else cancel(target);}});
  document.querySelectorAll('dialog').forEach(dialog=>dialogs.observe(dialog,{attributes:true,attributeFilter:['open']}));
  const preferences=new MutationObserver(()=>{if(!motionAllowed())cancel();});preferences.observe(document.body,{attributes:true,attributeFilter:['class']});
  system.addEventListener?.('change',()=>{if(!motionAllowed())cancel();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();});
  window.addEventListener('beforeprint',()=>{printing=true;cancel();});
  window.addEventListener('afterprint',()=>{printing=false;});
  window.addEventListener('pagehide',()=>{cancel();intersection?.disconnect();observed.clear();});
  window.addEventListener('pageshow',()=>{refresh();});
  window.NafsExperience={refresh,refreshFocus,cancel};
  refresh();
})();
