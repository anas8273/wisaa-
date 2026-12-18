// Original Upgrade paper designs. No third-party worksheet artwork or logos.
// The same markup is passed to NafsExport for PDF and printing.
export const PAPER_LAYOUT_STYLE = `
.nafs-paper{direction:rtl;color:#173d43;font-family:'Nafs UI',Tahoma,Arial,sans-serif}
.nafs-paper .nafs-sheet-page{--sheet-ink:#155f67;--sheet-light:#edf7f4;--sheet-line:#c2d8d4;width:100%;margin:0;padding:0;break-inside:avoid;page-break-inside:avoid}
.nafs-paper .sheet-heading{border-bottom:2px solid var(--sheet-ink);padding:0 0 6px;margin:0 0 7px}
html body .nafs-pdf-content .nafs-paper .sheet-heading h1{font-size:22px!important;line-height:1.4!important;margin:0 0 3px!important;color:var(--sheet-ink)}
html body .nafs-pdf-content .nafs-paper .sheet-meta{font-size:13px!important;line-height:1.5!important;margin:0!important}
.nafs-paper .sheet-heading-line,.nafs-paper .sheet-identity{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
html body .nafs-pdf-content .nafs-paper .sheet-kind{font-size:13px!important;font-weight:700;color:var(--sheet-ink)}
html body .nafs-pdf-content .nafs-paper .sheet-identity{font-size:13px!important;line-height:1.6!important;margin:5px 0!important}
html body .nafs-pdf-content .nafs-paper .sheet-instructions{font-size:13px!important;line-height:1.6!important;margin:4px 0 9px!important}
.nafs-paper .sheet-columns{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-items:start}
.nafs-paper [data-paper-layout=sidebar] .sheet-columns{grid-template-columns:minmax(0,1fr) 128px}
.nafs-paper[data-paper-subject=reading] [data-paper-layout=sidebar] .sheet-columns{display:flow-root}
.nafs-paper[data-paper-subject=reading] [data-paper-layout=sidebar] .sheet-sidebar{float:left;width:115px;margin-inline-start:10px;margin-bottom:6px}
.nafs-paper[data-paper-subject=reading] [data-paper-layout=sidebar] :is(.sheet-question,.sheet-passage){display:flow-root}
.nafs-paper [data-paper-layout=mono]{--sheet-ink:#252525;--sheet-light:#fff;--sheet-line:#aaa}
.nafs-paper .sheet-questions{min-width:0}
.nafs-paper .sheet-question{border-bottom:1px solid var(--sheet-line);padding:0 0 5px;margin:0 0 5px;break-inside:avoid;page-break-inside:avoid}
html body .nafs-pdf-content .nafs-paper .sheet-question h2{display:flex;align-items:baseline;gap:6px;color:#173d43;font-size:16px!important;line-height:1.5!important;margin:0 0 3px!important}
.nafs-paper .sheet-number{flex:0 0 22px;min-width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;background:var(--sheet-ink);color:#fff;border-radius:50%;font-size:13px!important;font-variant-numeric:tabular-nums}
.nafs-paper [data-paper-layout=mono] .sheet-number{background:#fff;color:#111;border:1px solid #555}
.nafs-paper .sheet-prompt{min-width:0;overflow-wrap:break-word;word-break:normal}
.nafs-paper .sheet-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 9px;margin-inline-start:28px}
.nafs-paper .sheet-options-short{grid-template-columns:repeat(4,minmax(0,1fr))}
html body .nafs-pdf-content .nafs-paper .sheet-option{display:flex;align-items:baseline;gap:5px;font-size:14px!important;line-height:1.5!important;overflow-wrap:break-word;min-width:0}
.nafs-paper .sheet-option-letter{font-size:13px!important;font-weight:700;flex:0 0 13px;text-align:center;color:var(--sheet-ink)}
.nafs-paper .sheet-option-text{min-width:0}
.nafs-paper .sheet-question .question-stimulus{margin:3px auto 5px;padding:4px 6px;max-width:100%;overflow:visible}
.nafs-paper .sheet-question .question-stimulus img{display:block;margin:auto;width:auto;height:auto;max-height:140px;max-width:100%}
html body .nafs-pdf-content .nafs-paper .sheet-question .question-stimulus :where(td,th){font-size:13px!important;line-height:1.45!important;padding:3px 5px!important}
html body .nafs-pdf-content .nafs-paper .sheet-question .question-stimulus :where(figcaption,caption){font-size:12px!important;line-height:1.5!important;margin:3px 0 0!important}
.nafs-paper .sheet-question .question-table-hint{display:none}
.nafs-paper .sheet-passage{border-inline-start:2px solid var(--sheet-ink);padding:5px 8px;background:var(--sheet-light);margin:0 0 6px}
html body .nafs-pdf-content .nafs-paper .sheet-passage h2{font-size:16px!important;line-height:1.5!important;margin:0 0 3px!important}
html body .nafs-pdf-content .nafs-paper .sheet-passage p{font-size:15px!important;line-height:1.65!important;white-space:pre-line;margin:0!important}
.nafs-paper[data-paper-subject=reading] .sheet-question{padding-bottom:3px;margin-bottom:3px}
html body .nafs-pdf-content .nafs-paper[data-paper-subject=reading] .sheet-question h2{font-size:15px!important;line-height:1.35!important;font-weight:600!important}
html body .nafs-pdf-content .nafs-paper[data-paper-subject=reading] .sheet-option{line-height:1.36!important}
html body .nafs-pdf-content .nafs-paper[data-paper-subject=reading] .sheet-passage p{line-height:1.48!important}
.nafs-paper .sheet-sidebar{border:1px solid var(--sheet-line);border-radius:8px;overflow:hidden}
html body .nafs-pdf-content .nafs-paper .sheet-sidebar h2{font-size:14px!important;line-height:1.5!important;margin:0!important;padding:5px!important;background:var(--sheet-ink);color:#fff;text-align:center}
.nafs-paper .sheet-bubbles{width:100%;border-collapse:collapse;table-layout:fixed}
html body .nafs-pdf-content .nafs-paper .sheet-bubbles :where(td,th){padding:3px 1px!important;text-align:center;vertical-align:middle;font-size:13px!important;line-height:1.5!important;border-bottom:1px solid var(--sheet-line)}
.nafs-paper .sheet-bubbles th:first-child{width:24px;background:var(--sheet-light)}
.nafs-paper .sheet-bubble{display:inline-block;vertical-align:middle;width:17px;height:17px;border:1.5px solid var(--sheet-ink);border-radius:50%;background:white}
html body .nafs-pdf-content .nafs-paper .sheet-page-note{font-size:11px!important;line-height:1.7!important;margin:7px 0 0!important;color:#53696c}
.nafs-paper .sheet-answer-table{border-collapse:collapse;width:100%;table-layout:fixed}
html body .nafs-pdf-content .nafs-paper .sheet-answer-table :where(td,th){font-size:15px!important;line-height:1.8!important;border:1px solid var(--sheet-line);padding:7px 9px!important;text-align:right}
.nafs-paper .sheet-answer-table th{background:var(--sheet-light)}
.nafs-paper .sheet-answer-table td:first-child,.nafs-paper .sheet-answer-table th:first-child{width:76px;text-align:center;white-space:nowrap}
.nafs-paper .sheet-answer-table td:nth-child(2),.nafs-paper .sheet-answer-table th:nth-child(2){width:56px;text-align:center;white-space:nowrap}
.nafs-paper .sheet-answer-table tr{break-inside:avoid}
.nafs-paper .sheet-answer-tag{color:#8a3030;font-weight:700}
.nafs-paper [data-paper-low-ink]{--sheet-ink:#222;--sheet-light:#fff;--sheet-line:#999}
html body .nafs-pdf-content .nafs-paper [data-paper-low-ink] .sheet-sidebar h2{background:#fff;color:#222}
.nafs-paper [data-paper-low-ink] .sheet-number{background:#fff;color:#222;border:1px solid #666;box-sizing:border-box}
`;

export function paperDisplayTitle(draft){
  const grades={g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'},subjects={math:'الرياضيات',science:'العلوم',reading:'القراءة'},purposes={test:'اختبار تدريبي',practice:'تدريبات',worksheet:'ورقة عمل'};
  if(draft&&typeof draft.customTitle==='string'&&!draft.customTitle.trim()&&grades[draft.grade]&&subjects[draft.subject])return (purposes[draft.paperPurpose]||purposes.test)+' في '+subjects[draft.subject]+' — '+grades[draft.grade];
  return String(draft?.title||'تدريبات نافس');
}
export function renderPaperLayout({draft,questions,passages={},answer=false,layout,lowInk=false,formatText,renderVisual,renderAnswerDetails}) {
  if(!draft||!Array.isArray(questions)||!questions.length)throw Error('جهّز التدريب أولًا.');
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num=value=>Number(value).toLocaleString('ar-SA-u-nu-arab');
  const math=formatText||esc,visual=renderVisual||(()=>''),letters=['أ','ب','ج','د'];
  const grades={g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'},subjects={math:'الرياضيات',science:'العلوم',reading:'القراءة'};
  layout=['classic','sidebar','mono'].includes(layout||draft.paperLayout)?(layout||draft.paperLayout):'sidebar';
  const purposes={test:'اختبار تدريبي',practice:'تدريبات',worksheet:'ورقة عمل'};
  const purpose=purposes[draft.paperPurpose]||purposes.test;
  const ids=new Set();
  for(const q of questions){if(!q?.id||ids.has(q.id)||!q.question||!Array.isArray(q.options)||q.options.length!==4||!Number.isInteger(q.correct)||q.correct<0||q.correct>3)throw Error('تحتوي الورقة على سؤال غير مكتمل. أعد تجهيز التدريب.');ids.add(q.id);if(q.passage&&!passages[q.passage])throw Error('نص القراءة غير متاح. أعد تجهيز التدريب.');}
  const rows=questions.map((question,index)=>({question,index}));
  const pages=[];
  // Bound the source markup without turning a change of passage into a page break.
  for(let i=0;i<rows.length;i+=60)pages.push(rows.slice(i,i+60));
  function heading(){
    const title=paperDisplayTitle(draft);
    const grade=grades[draft.grade]||draft.grade,subject=subjects[draft.subject]||draft.subject;
    const custom=title!==purpose+' في '+subject+' — '+grade;
    const label=answer?'<b class="sheet-kind">مفتاح الإجابة للمعلم</b>':'';
    const metadata=custom?'<span class="sheet-meta">'+esc(purpose)+' · '+esc(grade)+' · '+esc(subject)+'</span>':'';
    const summary=label||metadata?'<div class="sheet-heading-line">'+label+metadata+'</div>':'';
    const identity=answer?'':'<p class="sheet-identity"><span>اسم الطالب/ـة: ........................................</span><span>الفصل: ..........</span><span>التاريخ: ................</span></p>';
    const instructions=answer?'نسخة المعلم/ـة — تُحفظ منفصلة عن ورقة الطالب.':layout==='sidebar'?'اختر إجابة واحدة لكل سؤال، وظلّل دائرتها في ورقة الإجابة الجانبية.':'اختر إجابة واحدة لكل سؤال، وضع دائرة حول رمزها.';
    return '<header class="sheet-heading">'+summary+'<h1>'+esc(title)+'</h1><div class="sheet-heading-line"><span class="sheet-meta">المدرسة: '+esc(draft.school||'..................................')+'</span><span class="sheet-meta">المعلم/ـة: '+esc(draft.teacher||'..................................')+'</span></div></header>'+identity+'<p class="sheet-instructions'+(answer?' sheet-answer-tag':'')+'">'+instructions+'</p>';
  }
  function questionHTML({question:q,index},passageRun){
    const optionLayout=q.options.every(option=>String(option).length<=16)?' sheet-options-short':'';
    const options=q.options.map((option,i)=>'<div class="sheet-option"><b class="sheet-option-letter">'+letters[i]+'</b><span class="sheet-option-text">'+math(option)+'</span></div>').join('');
    return '<section class="sheet-question" data-question-id="'+esc(q.id)+'" data-question-number="'+(index+1)+'" data-passage-id="'+esc(q.passage||'')+'" data-passage-run="'+passageRun+'"><h2><span class="sheet-number">'+num(index+1)+'</span><span class="sheet-prompt">'+math(q.question)+'</span></h2>'+visual(q)+'<div class="sheet-options'+optionLayout+'">'+options+'</div></section>';
  }
  function sidebar(page){return '<aside class="sheet-sidebar"><h2>ورقة الإجابة</h2><table class="sheet-bubbles" aria-label="ورقة تظليل فارغة"><thead><tr><th scope="col">س</th>'+letters.map(l=>'<th scope="col">'+l+'</th>').join('')+'</tr></thead><tbody>'+page.map(r=>'<tr data-answer-for="'+esc(r.question.id)+'"><th scope="row">'+num(r.index+1)+'</th>'+letters.map(l=>'<td><span class="sheet-bubble" aria-label="'+l+'"></span></td>').join('')+'</tr>').join('')+'</tbody></table></aside>';}
  return '<style>'+PAPER_LAYOUT_STYLE+'</style><article class="nafs-paper" data-paper-kind="'+(answer?'teacher-key':'student')+'" data-paper-subject="'+esc(draft.subject)+'">'+pages.map((page,pageIndex)=>{
    let content='';
    if(answer)content='<table class="sheet-answer-table"><thead><tr><th scope="col">السؤال</th><th scope="col">الرمز</th><th scope="col">الإجابة الصحيحة</th></tr></thead><tbody>'+page.map(({question:q,index})=>'<tr class="exam-answer" data-question-id="'+esc(q.id)+'" data-question-number="'+(index+1)+'"><td>'+num(index+1)+'</td><td><b>'+letters[q.correct]+'</b></td><td>'+math(q.options[q.correct])+(renderAnswerDetails?renderAnswerDetails(q):'')+'</td></tr>').join('')+'</tbody></table>';
    else {
      let previousPassage, passageRun='';
      const items=page.map(row=>{
        const id=row.question.passage;
        let intro='';
        if(id!==previousPassage){
          previousPassage=id;
          passageRun=id?String(row.index+1):'';
          if(id){
            const passage=passages[id];
            intro='<section class="sheet-passage" data-passage-id="'+esc(id)+'" data-passage-run="'+passageRun+'"><h2>'+esc(passage.title)+'</h2><p>'+esc(passage.body)+'</p></section>';
          }
        }
        return intro+questionHTML(row,passageRun);
      }).join('');
      const questionColumn='<main class="sheet-questions">'+items+'</main>';
      const answerColumn=layout==='sidebar'?sidebar(page):'';
      // Reading can use the whole line once its questions reach below the answer grid.
      const columns=draft.subject==='reading'?answerColumn+questionColumn:questionColumn+answerColumn;
      content='<div class="sheet-columns">'+columns+'</div>';
    }
    return '<section class="nafs-sheet-page" data-pdf-keep="" data-paper-layout="'+layout+'"'+(lowInk?' data-paper-low-ink=""':'')+' data-sheet-page="'+(pageIndex+1)+'" data-question-numbers="'+page.map(r=>r.index+1).join(',')+'">'+heading()+content+'<p class="sheet-page-note">تدريب مستقل من منصة الترقية</p></section>';
  }).join('')+'</article>';
}

// Inserted inside easyClient; it shares the existing draft and export lock.
export function paperPreviewSignature(){
  return draft?JSON.stringify([draft.requestId,draft.ids,draft.title,draft.school,draft.teacher,draft.grade,draft.subject,draft.paperLayout||'sidebar',draft.paperPurpose||'test',document.querySelector('#easy-paper-settings')?._paperLowInk===true,(()=>{try{return localStorage.getItem('nafs-official-header-v1')==='1';}catch{return false;}})()]):'';
}
export function invalidatePaperPreview(force=false){
  const panel=document.querySelector('#easy-paper-settings');if(!panel)return;
  const state=panel._paperPreviewState||(panel._paperPreviewState={generation:0,identity:''});
  const identity=paperPreviewSignature();if(!force&&identity===state.identity)return;
  state.identity=identity;state.generation++;
  const target=panel.querySelector('#easy-paper-preview-output');
  // Also retire the exporter's target token, so an older asynchronous render
  // cannot mount its pages after the current document has changed.
  target._nafsPreviewToken=null;target.replaceChildren();
  window.NafsExport?.clear?.();
}
export function mountPaperControls(){
  if(document.querySelector('#easy-paper-settings'))return;
  const preview=document.querySelector('#easy-preview');if(!preview)return;
  const style=document.createElement('style');style.textContent=`
  #easy-paper-settings{margin:20px 0;padding:18px;border:1px solid #cbded9;border-radius:14px;background:#f9fcfb;color:#173e43}
  #easy-paper-settings h3{font-size:19px;margin:0 0 5px}#easy-paper-settings p{font-size:15px;line-height:1.8;margin:4px 0 12px}
  #easy-paper-settings fieldset{border:0;padding:0;margin:0;min-width:0}#easy-paper-settings legend{font-size:15px;font-weight:700;margin-bottom:8px}
  .paper-layout-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}.paper-layout-option{position:relative;display:flex;flex-direction:column;align-items:center;gap:7px;padding:12px 8px;background:#fff;border:1px solid #bdcfca;border-radius:10px;cursor:pointer;min-width:0;font-size:15px;text-align:center}
  .paper-layout-option:has(input:checked){background:#edf8f3;border:2px solid #155f67;padding:11px 7px}.paper-layout-option:focus-within{outline:3px solid #5d9e97;outline-offset:2px}.paper-layout-option input{width:18px;height:18px;margin:0;accent-color:#155f67}.paper-layout-option svg{width:48px;height:61px;display:block}
  #easy-paper-settings .paper-purpose{display:flex;align-items:center;gap:10px;margin:14px 0 0;flex-wrap:wrap;font-size:15px}#easy-paper-settings select{font:inherit;min-height:42px;border:1px solid #b9ccc6;border-radius:8px;background:#fff;padding:5px 10px;max-width:100%}
  #easy-paper-settings .paper-setting-toggle{display:flex;align-items:flex-start;gap:10px;margin:14px 0 0;min-height:44px;font-size:15px;line-height:1.7;cursor:pointer}#easy-paper-settings .paper-setting-toggle input{flex:none;width:20px;height:20px;margin:4px 0 0;accent-color:#155f67}#easy-paper-settings .paper-setting-toggle small{display:block;font-size:13px;line-height:1.7;color:#45615b}
  #easy-paper-format-note{color:#45615b}#easy-paper-layout-preview{font:inherit;min-height:44px;padding:8px 14px;border:1px solid #155f67;border-radius:8px;background:#fff;color:#155f67;cursor:pointer}
  @media(max-width:430px){#easy-paper-settings{padding:13px}.paper-layout-options{gap:6px}.paper-layout-option{font-size:13px;padding-inline:4px}.paper-layout-option:has(input:checked){padding-inline:3px}}
  `;document.head.append(style);
  const panel=document.createElement('section');panel.id='easy-paper-settings';panel.className='no-print';panel.setAttribute('aria-labelledby','easy-paper-settings-title');
  const thumbnail=(kind)=>'<svg viewBox="0 0 48 61" aria-hidden="true"><rect x="1" y="1" width="46" height="59" rx="3" fill="white" stroke="'+(kind==='mono'?'#666':'#b7cbc5')+'"/><rect x="6" y="7" width="36" height="6" rx="2" fill="'+(kind==='mono'?'#555':'#155f67')+'"/>'+[20,31,42].map(y=>'<rect x="'+(kind==='sidebar'?19:6)+'" y="'+y+'" width="'+(kind==='sidebar'?23:36)+'" height="7" rx="1" fill="'+(kind==='mono'?'#eee':'#e8f3ee')+'" stroke="#b7cbc5"/>').join('')+(kind==='sidebar'?'<rect x="5" y="20" width="10" height="29" rx="1" fill="#edf7f4" stroke="#b7cbc5"/>'+[24,32,40].map(y=>'<circle cx="8" cy="'+y+'" r="1.3" fill="none" stroke="#155f67"/><circle cx="12" cy="'+y+'" r="1.3" fill="none" stroke="#155f67"/>').join(''):'')+'</svg>';
  panel.innerHTML='<h3 id="easy-paper-settings-title">تنسيق الورقة</h3><p>اختر شكل النسخة المطبوعة. يطبّق الاختيار نفسه على الطباعة وملف PDF.</p><fieldset><legend>التصميم</legend><div class="paper-layout-options">'+[['classic','واضح ومريح'],['sidebar','تظليل جانبي'],['mono','أبيض وأسود بلا تظليل جانبي']].map(([value,label])=>'<label class="paper-layout-option">'+thumbnail(value)+'<span>'+label+'</span><input type="radio" name="paper-layout" value="'+value+'"'+(value==='sidebar'?' checked':'')+'></label>').join('')+'</div></fieldset><label class="paper-purpose">نوع الورقة <select id="easy-paper-purpose"><option value="test">اختبار تدريبي</option><option value="practice">تدريبات</option><option value="worksheet">ورقة عمل</option></select></label>'+
    '<label class="paper-setting-toggle"><input type="checkbox" id="easy-paper-ink" aria-labelledby="easy-paper-ink-label" aria-describedby="easy-paper-ink-description"><span><span id="easy-paper-ink-label">نسخة موفّرة للحبر</span><small id="easy-paper-ink-description">تخفّف الخلفيات في ورقة الطالب ومفتاح الإجابة مع الحفاظ على التصميم المختار.</small></span></label>'+
    '<label class="paper-setting-toggle"><input type="checkbox" id="easy-paper-official"><span>إظهار ترويسة وشعار وزارة التعليم<small>اختياري لأوراق مدارس الوزارة. نافس منصة تدريب مستقلة وليست خدمة رسمية.</small></span></label><p id="easy-paper-format-note">ورقة التظليل فارغة للطالب. مفتاح الإجابة ملف منفصل للمعلم.</p><button id="easy-paper-layout-preview" type="button">معاينة الورقة قبل التنزيل</button><div id="easy-paper-preview-output" aria-live="polite"></div>';
  const ink=panel.querySelector('#easy-paper-ink');
  panel._paperLowInk=false;
  try{panel._paperLowInk=localStorage.getItem('nafs-paper-low-ink-v1')==='1';}catch{}
  ink.checked=panel._paperLowInk;
  const before=preview.querySelector('.easy-actions')||preview.querySelector('#easy-paper');if(before)before.before(panel);else preview.append(panel);
  panel.addEventListener('change',event=>{
    if(exporting){refreshPaperControls();return;}
    if(event?.target===ink){
      panel._paperLowInk=ink.checked;
      try{localStorage.setItem('nafs-paper-low-ink-v1',ink.checked?'1':'0');}catch{}
      invalidatePaperPreview();
      if(draft)status('تغيّر خيار توفير الحبر. عاين الورقة أو نزّلها بالتنسيق المحدّث.');
      return;
    }
    if(!draft)return;
    try{localStorage.setItem('nafs-official-header-v1',panel.querySelector('#easy-paper-official')?.checked?'1':'0');}catch{}
    draft.paperLayout=panel.querySelector('input[name="paper-layout"]:checked')?.value||'sidebar';
    draft.paperPurpose=panel.querySelector('#easy-paper-purpose').value;
    remember();invalidatePaperPreview(true);refreshPaperControls();
    if(typeof refreshWorkspaceSave==='function'){syncWorkspacePurpose(draft.paperPurpose);document.querySelector('#preview-title').textContent=paperDisplayTitle(draft);refreshWorkspaceSave();}
    status('طُبّق تنسيق الورقة. احفظ المسودة إذا أردت استعادته لاحقًا.');
  });
  panel.querySelector('#easy-paper-layout-preview').onclick=async()=>{
    if(exporting||!draft)return;invalidatePaperPreview(true);
    const button=panel.querySelector('#easy-paper-layout-preview'),target=panel.querySelector('#easy-paper-preview-output'),state=panel._paperPreviewState,generation=state.generation,identity=state.identity;
    const current=()=>{
      try{return !!draft&&panel.isConnected!==false&&target.isConnected!==false&&state.generation===generation&&state.identity===identity&&paperPreviewSignature()===identity;}
      catch{return false;}
    };
    const onProgress=value=>{
      if(!current())return;
      const labels={frame:'جارٍ تجهيز محتوى الورقة…',pagination:'جارٍ توزيع الأسئلة على صفحات A4…',resources:'جارٍ تحميل صور الورقة وخطوطها…',logo:'جارٍ تجهيز ترويسة الورقة…',layout:'اكتمل توزيع الأسئلة. جارٍ رسم الصفحات…'};
      const message=value.stage==='render'?'جارٍ تجهيز المعاينة · صفحة '+Number(Math.min(value.completed+1,value.total)).toLocaleString('ar-SA')+' من '+Number(value.total).toLocaleString('ar-SA'):labels[value.stage];
      if(message)target.textContent=message;
    };
    exporting=true;button.disabled=true;target.textContent='جارٍ تجهيز المعاينة…';
    try{const result=await window.NafsExport.previewInto({html:paper(false),title:paperDisplayTitle(draft),styles:['/question-visuals.css'],current,onProgress},target);if(result&&current())status('المعاينة جاهزة. عدد الصفحات: '+Number(result.pages).toLocaleString('ar-SA')+'. الطباعة وPDF يستخدمان الصفحات نفسها.');}
    catch(error){if(current()){target.replaceChildren();status(error.message||'تعذّر تجهيز المعاينة. حاول مرة أخرى.',true);}}
    finally{button.disabled=false;exporting=false;}
  };
}

export function refreshPaperControls(){
  mountPaperControls();const panel=document.querySelector('#easy-paper-settings');if(!panel||!draft)return;
  invalidatePaperPreview();
  const layout=['classic','sidebar','mono'].includes(draft.paperLayout)?draft.paperLayout:'sidebar';
  panel.querySelectorAll('input[name="paper-layout"]').forEach(input=>input.checked=input.value===layout);
  panel.querySelector('#easy-paper-purpose').value=['test','practice','worksheet'].includes(draft.paperPurpose)?draft.paperPurpose:'test';
  panel.querySelector('#easy-paper-ink').checked=panel._paperLowInk;
  const official=panel.querySelector('#easy-paper-official');
  if(official){try{official.checked=localStorage.getItem('nafs-official-header-v1')==='1';}catch{official.checked=false;}}
  panel.querySelector('#easy-paper-format-note').textContent=layout==='sidebar'?'ورقة التظليل فارغة للطالب. مفتاح الإجابة ملف منفصل للمعلم.':'ورقة الطالب بلا إجابات. مفتاح الإجابة ملف منفصل للمعلم.';
}
