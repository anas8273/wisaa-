// Wisa'a public site & info pages client behavior.
// Strictly DOM-only rendering via createElement and textContent.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const page = document.body?.dataset?.wisaaPage || '';

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  // Entry controls select a visible route group or a labelled sheet illustration.
  // They never change account role, exam content, or the real print settings.
  for (const entry of document.querySelectorAll('[data-wx-start]')) {
    const roleButtons = Array.from(entry.querySelectorAll('[data-wx-role]'));
    const rolePanels = Array.from(entry.querySelectorAll('[data-wx-role-panel]'));
    const roleStatus = entry.querySelector('#wx-role-status');
    for (const button of roleButtons) {
      button.addEventListener('click', () => {
        const role = button.getAttribute('data-wx-role');
        if (role !== 'teacher' && role !== 'student') return;
        for (const candidate of roleButtons) {
          const selected = candidate.getAttribute('data-wx-role') === role;
          candidate.setAttribute('aria-pressed', String(selected));
          candidate.classList.toggle('is-active', selected);
        }
        for (const panel of rolePanels) panel.hidden = panel.getAttribute('data-wx-role-panel') !== role;
        if (roleStatus) roleStatus.textContent = role === 'student' ? 'مسارات الطالب والطالبة معروضة.' : 'مسارات المعلم والمعلمة معروضة.';
      });
    }
    const paper = entry.querySelector('#wx-paper');
    const key = entry.querySelector('#wx-key');
    if (key && paper) key.addEventListener('click', () => {
      const active = key.getAttribute('aria-pressed') !== 'true';
      key.setAttribute('aria-pressed', String(active));
      paper.classList.toggle('wx-key-visible', active);
      for (const el of paper.querySelectorAll('.wx-key-copy')) el.hidden = !active;
    });
    const previewNote = entry.querySelector('#wx-preview-note');
    const templateButtons = Array.from(entry.querySelectorAll('[data-wx-template]'));
    const templateNotes = {
      school: 'ترتيب مدرسي توضيحي. اختر الترويسة الفعلية وعدّل بياناتها داخل المصمم.',
      yamal: 'ترتيب توضيحي مستوحى من يا مال العز. اختر الترويسة الفعلية داخل المصمم.',
      compact: 'ترتيب مختصر توضيحي. اختر الترويسة الفعلية وعدّل بياناتها داخل المصمم.',
    };
    for (const button of templateButtons) {
      button.addEventListener('click', () => {
        const template = button.getAttribute('data-wx-template');
        if (!paper || !Object.hasOwn(templateNotes, template)) return;
        paper.setAttribute('data-template', template);
        for (const candidate of templateButtons) {
          const selected = candidate === button;
          candidate.setAttribute('aria-pressed', String(selected));
          candidate.classList.toggle('is-active', selected);
        }
        if (previewNote) previewNote.textContent = templateNotes[template];
      });
    }
  }

  // ---------- Landing page (/wisaa) ----------
  if (page === 'landing') {
    const header = $('ws-header');
    const menuBtn = $('ws-menu-btn');
    const menu = $('ws-menu');
    const navLinks = menu ? Array.from(menu.querySelectorAll('a[href^="#"]')) : [];

    const onScroll = () => {
      if (header) header.classList.toggle('is-scrolled', window.scrollY > 12);
    };
    window.addEventListener('scroll', onScroll, {passive: true});
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(onScroll);

    function setMenuOpen(open) {
      if (!menu || !menuBtn) return;
      menu.classList.toggle('is-open', open);
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    menuBtn?.addEventListener('click', () => {
      setMenuOpen(!menu?.classList.contains('is-open'));
    });

    let clickLockUntil = 0;

    function setActiveLink(id) {
      for (const a of navLinks) {
        a.classList.toggle('is-active', a.getAttribute('href') === '#' + id);
      }
    }

    for (const a of navLinks) {
      a.addEventListener('click', () => {
        const targetId = (a.getAttribute('href') || '').slice(1);
        if (targetId) {
          clickLockUntil = Date.now() + 700;
          setActiveLink(targetId);
        }
        setMenuOpen(false);
      });
    }

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') setMenuOpen(false);
    });

    document.addEventListener('click', e => {
      if (!menu || !menuBtn || !menu.classList.contains('is-open')) return;
      if (!menu.contains(e.target) && !menuBtn.contains(e.target)) setMenuOpen(false);
    });

    if ('IntersectionObserver' in window && navLinks.length) {
      const sections = navLinks
        .map(a => document.getElementById((a.getAttribute('href') || '').slice(1)))
        .filter(Boolean);
      if (sections.length) {
        const io = new IntersectionObserver(entries => {
          if (Date.now() < clickLockUntil) return;
          for (const entry of entries) {
            if (entry.isIntersecting) setActiveLink(entry.target.id);
          }
        }, {rootMargin: '-25% 0px -60% 0px', threshold: 0});
        for (const sec of sections) io.observe(sec);
      }
    }
  }

  // ---------- Pro page (/wisaa/pro) ----------
  if (page === 'site-pro') {
    const box = $('sp-entitlement-box');
    const TIER_AR = {
      free: 'المجاني',
      teacher: 'المعلم',
      school: 'المدرسة',
      expired: 'بعد انتهاء الاشتراك (القراءة والتصدير متاحان دائمًا)',
    };
    const toAr = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
    if (box) {
      const selSchool = (() => { try { return localStorage.getItem('wisaa_scope') || ''; } catch { return ''; } })();
      fetch('/api/wisaa/site/plan-status', {
        credentials: 'same-origin',
        headers: selSchool ? {'X-Wisaa-School': selSchool} : {},
      })
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          if (!data || !data.signedIn || !data.entitlements) return;
          const e = data.entitlements;
          const pill = el('div', 'sp-ent-pill');
          if (e.overlapNoteAr) pill.setAttribute('title', String(e.overlapNoteAr));
          const title = el('strong', '', 'باقتك الحالية: ' + (TIER_AR[e.tier] || 'المجاني'));
          const stats = el(
            'span',
            '',
            'المساعد: ' + toAr(e.aiDailyLimit) + ' / يوم · الشهادات: حتى ' + toAr(e.maxCertBatch) + (e.canSchoolApprove ? ' · اعتماد مدرسي' : '')
          );
          pill.append(title, stats);
          box.replaceChildren(pill);
          box.hidden = false;
        })
        .catch(() => {});
    }
    const cycleBtns = Array.from(document.querySelectorAll('[data-sp-cycle]'));
    const cTitle = $('sp-teacher-cycle-title');
    const cSub = $('sp-teacher-cycle-sub');
    const cCta = $('sp-teacher-cta');
    cycleBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-sp-cycle') === 'monthly' ? 'monthly' : 'annual';
        cycleBtns.forEach(b => {
          const on = b.getAttribute('data-sp-cycle') === mode;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if (cTitle) cTitle.textContent = mode === 'monthly' ? 'تفعيل شهري بالتواصل المباشر' : 'تفعيل سنوي بالتواصل المباشر';
        if (cSub) cSub.textContent = mode === 'monthly'
          ? 'مرونة شهرية لمساحتك الشخصية · يُعلن السعر الرسمي عند فتح البوابة'
          : 'تغطية ممتدة للعام الدراسي · يُعلن السعر الرسمي عند فتح البوابة';
        if (cCta) {
          const href = cCta.getAttribute(mode === 'monthly' ? 'data-href-monthly' : 'data-href-annual');
          if (href) cCta.setAttribute('href', href);
        }
      });
    });
  }

  // ---------- Contact page (/wisaa/contact) ----------
  if (page === 'site-contact') {
    const copyBtn = $('sp-copy-email');
    const status = $('sp-copy-status');
    copyBtn?.addEventListener('click', async () => {
      const value = copyBtn.getAttribute('data-copy-value') || '';
      if (!value) return;
      let copied = false;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(value);
          copied = true;
        }
      } catch {}
      if (!copied) {
        try {
          const ta = document.createElement('textarea');
          ta.value = value;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.append(ta);
          ta.select();
          copied = Boolean(document.execCommand('copy'));
          ta.remove();
        } catch {}
      }
      if (status) {
        status.textContent = (copied ? 'تم نسخ البريد الإلكتروني: ' : 'البريد الإلكتروني: ') + value;
      }
    });
  }

  // Register static-asset Service Worker on /wisaa landing too (wisaa-shell.js is not loaded on bare landing).
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/wisaa/sw.js', {scope: '/wisaa/'}).catch(() => {});
    }, {once: true});
  }

  // Defer v5.1 landing island JS download until 1500ms after window.load (or first non-theme interaction) so Cold LCP < 1.8s & Warm INP < 64ms.
  if (page === 'landing' && typeof document.querySelector === 'function') {
    const v51Host = document.querySelector('[data-wisaa-v51-island]');
    if (v51Host) {
      let v51Started = false;
      const loadV51 = () => {
        if (v51Started) return;
        v51Started = true;
        if (document.querySelector('script[data-wisaa-v51-js]')) return;
        const ver = v51Host.getAttribute('data-asset-ver') || '';
        const q = ver ? '?v=' + encodeURIComponent(ver) : '';
        const s = document.createElement('script');
        s.type = 'module';
        s.setAttribute('data-wisaa-v51-js', '1');
        s.src = '/assets/wisaa-visuals/wisaa-v51-island.js' + q;
        document.body.appendChild(s);
      };
      const scheduleV51 = () => {
        setTimeout(() => {
          if (typeof requestIdleCallback === 'function') requestIdleCallback(loadV51, {timeout: 1200});
          else loadV51();
        }, 1500);
      };
      const onInteract = e => {
        if (e && e.target && typeof e.target.closest === 'function' && e.target.closest('#wisaa-theme-toggle')) return;
        loadV51();
      };
      if (document.readyState === 'complete') scheduleV51();
      else window.addEventListener('load', scheduleV51, {once: true});
      window.addEventListener('pointerdown', onInteract, {passive: true});
      window.addEventListener('keydown', onInteract, {once: true, passive: true});
      window.addEventListener('focusin', onInteract, {once: true, passive: true});
      window.addEventListener('scroll', loadV51, {once: true, passive: true});
    }
  }
})();

// Spark keeps the activity local and never sends answers or changes grades.
(()=>{
 const panel=document.querySelector('dialog.sp-lab'),open=document.querySelector('.sp-open');
 if(!panel||!open)return;
 const img=panel.querySelector('img'),steps=[...panel.querySelectorAll('.sp-tabs span')];
 const actions=panel.querySelector('.sp-control'),heading=panel.querySelector('h2');
 function draw(stage,title,body,choices,on=false){
  steps.forEach((s,i)=>i===stage?s.setAttribute('aria-current','step'):s.removeAttribute('aria-current'));
  img.src='/assets/wisaa-visuals/spark-'+(on?'6':'2')+'.png';
  img.alt=on?'اكتملت الدائرة وأضاء المصباح':'بطارية ومصباح ومفتاح مفتوح';
  heading.textContent=title;
  panel.querySelector('.sp-body p').textContent=body;
  actions.replaceChildren();
  for(const [label,next] of choices){
   const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=next;actions.appendChild(b)
  }
  if(panel.open){heading.tabIndex=-1;heading.focus({preventScroll:true});panel.scrollTop=0}
 }
 const start=()=>draw(0,'متى يضيء المصباح؟','يحتاج التيار الكهربائي إلى مسار مغلق. تتبّع السلك من أحد قطبي البطارية إلى القطب الآخر.',[['اختبر فهمك',predict]]);
 const predict=()=>draw(1,'المفتاح مفتوح. هل يضيء المصباح؟','تأمّل الفجوة عند المفتاح البرتقالي قبل اختيار الإجابة.',[['نعم',hint],['لا',correct]]);
 const hint=()=>draw(1,'أين ينقطع المسار؟','بين طرفي المفتاح فجوة. هل يستطيع التيار المرور من خلالها في هذه الدائرة؟',[['حاول مرة أخرى',predict]]);
 const correct=()=>draw(1,'أحسنت، المسار مفتوح','لا يمر التيار عبر الفجوة. أغلق المفتاح لترى ما يحدث.',[['أغلق المفتاح',lit]]);
 const lit=()=>draw(2,'أضاء المصباح!','اكتمل المسار من البطارية عبر المصباح وعاد إلى البطارية، فمرّ التيار الكهربائي.',[['افتح المفتاح مجددًا',start]],true);
 open.addEventListener('click',()=>{start();panel.showModal()});
 panel.querySelector('.sp-close').onclick=()=>panel.close();
 panel.onclose=()=>open.focus();
})();

// Clean Editorial Desk interactions: prompt handoff, demo question toggle, mode button, and real draft resume.
(function(){
 const root=document.querySelector?.('.aura');
 if(!root)return;
 const $=q=>root.querySelector(q);
 const form=$('.au-form'),input=$('#au-brief');
 if(!form||!input)return;
 const samples=['اختبار علوم للصف الخامس الابتدائي، الفصل الثاني، من ١٠ أسئلة','اختبار رياضيات للصف الثالث المتوسط، الفصل الثاني، من ١٥ سؤالًا','اختبار لغتي للصف الرابع الابتدائي، الفصل الثاني، من ١٠ أسئلة'];
 const presets=[...root.querySelectorAll('[data-brief]')];
 const examples=[
   ['العلوم','الخامس الابتدائي','١٠','ما العملية التي تحوّل الماء السائل إلى بخار؟',['التكثّف','التبخّر','التجمّد'],1],
   ['الرياضيات','الثالث المتوسط','١٥','ما الجذر الموجب للمعادلة س² = ٤٩؟',['٧','١٤','٢٤'],0],
   ['لغتي','الرابع الابتدائي','١٠','ما الفاعل في جملة «قرأ خالدٌ القصّةَ»؟',['قرأ','خالدٌ','القصّةَ'],1]
 ];
 const key=$('#folio-key'),paper=$('#folio'),draft=$('#s-draft');
 const reduce=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):{matches:true};
 let current=0,answer=false;
 const submitSpan=$('.au-bar button span'),exTag=$('.s-example'),blurb=$('#wx-role-teacher .tile-0 small'),planHead=$('.plan16>b'),planRows=[...root.querySelectorAll('.plan16>span')],gradeEl=$('#s-grade'),specEl=$('#s-spec'),qEl=$('#s-q'),solEl=$('#s-solution'),choicesEl=$('#s-choices'),qBox=$('.s-question'),choiceSpans=choicesEl?[...choicesEl.querySelectorAll('span')]:[],briefArea=$('.s-brief'),keySpan=key?.querySelector('span');
 function show(index,animate){
   const value=input.value.trim(),custom=index<0&&!!value;
   current=Math.max(0,index);
   if(custom)answer=false;
   const [topic,grade,total,q,choices,k]=examples[current];
   if(submitSpan)submitSpan.textContent=value?'راجع طلبك':'أنشئ اختبارًا';
   presets.forEach((el,i)=>el.setAttribute('aria-pressed',String(i===index)));
   if(exTag)exTag.textContent=custom?'طلب جديد':'مثال ١ من '+total;
   const counts=[[3,5,2],[4,6,5],[4,4,2]][current];
   if(blurb)blurb.textContent='مثال — '+counts.map((count,j)=>count.toLocaleString('ar-EG')+' '+['تذكّر','تطبيق','استدلال'][j]).join('، ');
   if(planHead)planHead.textContent='مثال — '+total+(total==='١٥'?' سؤالًا':' أسئلة');
   const maxCount=Math.max(...counts);
   planRows.forEach((row,j)=>{
     const b=row.querySelector('b'),u=row.querySelector('u');
     if(b)b.textContent=counts[j].toLocaleString('ar-EG');
     if(u)u.style.width=100*counts[j]/maxCount+'%';
   });
   if(gradeEl)gradeEl.textContent=custom?'وصف اختبارك':'اختبار '+topic;
   if(specEl)specEl.textContent=custom?'يمكنك تعديل الوصف قبل المتابعة':'الصف '+grade+' — الفصل الثاني — '+total+(total==='١٥'?' سؤالًا':' أسئلة');
   if(qEl)qEl.textContent=q;
   if(draft){draft.hidden=!custom;draft.textContent=custom?value:'';}
   if(qBox)qBox.hidden=custom;
   if(choicesEl)choicesEl.hidden=custom;
   if(key)key.hidden=custom;
   choiceSpans.forEach((el,i)=>{
     const correct=i===k&&answer;
     el.classList.toggle('correct',correct);
     const ic=el.querySelector('i'),tx=el.querySelector('b');
     if(ic)ic.textContent=correct?'✓':'أبج'[i];
     if(tx)tx.textContent=choices[i];
   });
   if(key){
     key.setAttribute('aria-pressed',String(answer));
     if(keySpan)keySpan.textContent=answer?'أخفِ الإجابة':'أظهر الإجابة';
   }
   const solution=custom?'الخطوة التالية — مراجعة الطلب':answer?'تجربة سؤال — الإجابة الصحيحة: '+choices[k]:'تجربة سؤال';
   if(solEl&&solEl.textContent!==solution)solEl.textContent=solution;
   if(animate&&!reduce.matches){
     briefArea?.getAnimations?.().forEach(a=>a.cancel());
     briefArea?.animate?.([{transform:'translateY(6px)',opacity:.72},{transform:'none',opacity:1}],{duration:220,easing:'ease-out'});
   }
 }
 presets.forEach((el,i)=>el.addEventListener('click',()=>{
   input.value=samples[i];answer=false;show(i,true);
   if(paper&&innerWidth<=860){
     requestAnimationFrame(()=>{
       if(paper.getBoundingClientRect().bottom>innerHeight-14){
         el.closest('.au-presets')?.scrollIntoView({block:'start',behavior:reduce.matches?'instant':'smooth'});
       }
     });
   }
 }));
 key?.addEventListener('click',()=>{answer=!answer;show(input.value.trim()?current:-1,false)});
 root.querySelector('[data-ws-mode="prompt"]')?.addEventListener('click',()=>{
   input.focus();
   input.scrollIntoView?.({block:'center',behavior:reduce.matches?'instant':'smooth'});
 });
 const headerDemo=root.querySelector('#ws-header-demo');
 if(headerDemo){
   document.querySelectorAll('a[href="#ws-header-demo"]').forEach(a=>a.addEventListener('click',()=>{headerDemo.open=true;}));
 }
 function sync(){answer=false;show(samples.indexOf(input.value.trim()),false)}
 input.addEventListener('input',sync);
 window.addEventListener('pageshow',sync);
 if(input.value.trim())sync();
 form.addEventListener('submit',e=>{
   e.preventDefault();
   const text=input.value.trim();
   if(!text){location.assign('/wisaa/create');return;}
   try{
     sessionStorage.setItem('wisaa:brief:v1',JSON.stringify({text,time:Date.now()}));
     location.assign('/wisaa/create#brief');
   }catch{
     const msg=$('.au-alert');if(msg){msg.hidden=false;msg.textContent='تعذّر نقل النص تلقائيًا. انسخ الوصف ثم ';
     const jump=document.createElement('a');jump.href='/wisaa/create';jump.textContent='افتح المحرّر';msg.append(jump);}input.select();
   }
 });
 input.addEventListener('keydown',e=>{if(!e.isComposing&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();form.requestSubmit()}});

 // Honest Resume-Last-Draft banner: surfaces ONLY real local/account drafts saved by create-wizard.
 const resumeBox=$('#ws-resume-draft'),resumeTitle=$('#ws-resume-title'),resumeScope=$('#ws-resume-scope');
 function detectDraft(){
   if(!resumeBox||!resumeTitle||!resumeScope)return;
   let best=null,durable=false;
   const scan=(store,isDurable)=>{
     try{
       if(!store||typeof store.length!=='number')return;
       for(let i=0;i<store.length;i++){
         const k=store.key(i);
         if(!k||!k.startsWith('wisaa_create_v2:'))continue;
         const raw=store.getItem(k);
         if(!raw)continue;
         const d=JSON.parse(raw);
         if(!d||typeof d!=='object')continue;
         const n=Array.isArray(d.items)?d.items.length:0;
         const label=String(d.title||d.promptText||[d.subjectLabel||d.subject,d.gradeLabel||d.grade].filter(Boolean).join(' — ')||'').trim();
         if(!n&&!label)continue;
         best={label:label||'مسودة اختبار قيد الإعداد',count:n};
         if(isDurable)durable=true;
       }
     }catch{}
   };
   scan(typeof localStorage!=='undefined'?localStorage:null,true);
   if(!best)scan(typeof sessionStorage!=='undefined'?sessionStorage:null,false);
   if(!best){resumeBox.hidden=true;return;}
   const toAr=n=>String(n).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
   const suffix=best.count>0?' ('+toAr(best.count)+(best.count>=3&&best.count<=10?' أسئلة':' سؤالًا')+')':'';
   resumeTitle.textContent='متابعة آخر مسودة: '+best.label.slice(0,52)+suffix;
   resumeScope.textContent=durable
     ?'محفوظة في مساحتك وعلى هذا الجهاز — افتحها لإكمال المراجعة والتصدير.'
     :'محفوظة محليًا في هذا التبويب فقط — سجّل الدخول للمزامنة السحابية.';
   resumeBox.hidden=false;
 }
 detectDraft();
 window.addEventListener('pageshow',detectDraft);
 if('IntersectionObserver' in window){
   const observer=new IntersectionObserver(entries=>entries.forEach(e=>{
     if(e.isIntersecting&&e.intersectionRatio>=.32){e.target.classList.add('seen16');observer.unobserve(e.target)}
   }),{threshold:[.32]});
   root.querySelectorAll('.tile').forEach(el=>observer.observe(el));
 }
})();

// Private, opt-in device check. Results stay on this screen.
(()=>{
 const home=document.querySelector('.aura');
 if(!home||location.hash!=='#phone-test')return;
 const box=document.createElement('details');
 box.className='device16';box.open=true;
 const label=document.createElement('summary'),note=document.createElement('div'),run=document.createElement('button');
 label.textContent='فحص وِساع على هذا الجهاز';
 run.type='button';run.textContent='إعادة الفحص';
 note.setAttribute('role','status');
 box.append(label,note,run);home.prepend(box);
 function report(){
   const w=document.documentElement.clientWidth;
   const inside=Array.from(home.querySelectorAll('.tile, .au-bar button, #folio, #wx-h1, .s-switch button')).every(el=>{
     const r=el.getBoundingClientRect();return !r.width||(r.left>=-1&&r.right<=w+1)
   });
   const tap=Array.from(home.querySelectorAll('.au-presets button,.au-bar button,#folio-key,.s-switch button')).every(el=>{
     const r=el.getBoundingClientRect();return !r.width||Math.min(r.width,r.height)>=43.9
   });
   const tests=[['عرض الصفحة',document.documentElement.scrollWidth<=w+1],['حدود البطاقات والورقة',inside],['حجم أزرار التفاعل',tap]];
   label.textContent='فحص العرض · '+tests.filter(t=>t[1]).length.toLocaleString('ar-EG')+' من ٣ · '+w+' × '+innerHeight;
   note.textContent=tests.map(t=>t[0]+(t[1]?' ✓':' يحتاج مراجعة')).join('  ·  ')+' — النتيجة محلية فقط. اطوِ الفحص وجرّب تغيير المادة وإظهار الإجابة.';
 }
 run.onclick=report;window.addEventListener('resize',report);document.fonts.ready.then(report);
})();
