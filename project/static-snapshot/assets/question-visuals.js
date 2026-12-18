'use strict';
(() => {
 const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
 const allowedImage=/^figures\/[a-z0-9-]+\.svg$/;
 function validate(stimulus){
  if(!stimulus||typeof stimulus!=='object'||Array.isArray(stimulus))return false;
  if(stimulus.type==='image')return typeof stimulus.src==='string'&&allowedImage.test(stimulus.src)&&typeof stimulus.alt==='string'&&stimulus.alt.trim().length>0&&stimulus.alt.length<=1600&&(stimulus.caption===undefined||typeof stimulus.caption==='string');
  if(stimulus.type!=='table'||typeof stimulus.caption!=='string'||!stimulus.caption.trim()||!Array.isArray(stimulus.columns)||stimulus.columns.length<1||stimulus.columns.length>6||!stimulus.columns.every(cell=>typeof cell==='string'&&cell.length>0&&cell.length<=200)||!Array.isArray(stimulus.rows)||stimulus.rows.length<1||stimulus.rows.length>12)return false;
  return stimulus.rows.every(row=>Array.isArray(row)&&row.length===stimulus.columns.length&&row.every(cell=>typeof cell==='string'&&cell.length<=500));
 }
 function cell(value){
  const text=String(value),mixed=window.nafsLearning?.numberSpan;
  return mixed?mixed(text):escape(text);
 }
 function render(question){
  const stimulus=question?.stimulus;if(!stimulus)return '';
  if(!validate(stimulus))return '<p class="question-stimulus-unavailable" role="alert">تعذّر عرض المعطيات البصرية لهذا السؤال. أعد تحميل الصفحة قبل الإجابة.</p>';
  if(stimulus.type==='image')return `<figure class="question-stimulus question-stimulus-image"><img src="/${escape(stimulus.src)}" alt="${escape(stimulus.alt)}" decoding="async">${stimulus.caption?`<figcaption>${escape(stimulus.caption)}</figcaption>`:''}</figure>`;
  return `${stimulus.columns.length>=4?'<p class="question-table-hint">مرّر الجدول أفقيًا لعرض جميع الأعمدة. يمكنك استخدام السهمين بعد تحديد الجدول بلوحة المفاتيح.</p>':''}<div class="question-stimulus question-stimulus-table" tabindex="0" role="region" aria-label="${escape(stimulus.caption)}"><table><caption>${escape(stimulus.caption)}</caption><thead><tr>${stimulus.columns.map(column=>`<th scope="col">${cell(column)}</th>`).join('')}</tr></thead><tbody>${stimulus.rows.map(row=>`<tr>${row.map((value,index)=>index===0?`<th scope="row">${cell(value)}</th>`:`<td>${cell(value)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
 }
 function describe(question){
  const stimulus=question?.stimulus;if(!validate(stimulus))return '';
  return stimulus.type==='image'?['وصف الرسم: '+stimulus.alt,stimulus.caption||''].filter(Boolean).join('\n'):[stimulus.caption,stimulus.columns.join(' | '),...stimulus.rows.map(row=>row.join(' | '))].join('\n');
 }
 window.NafsQuestionVisuals=Object.freeze({validate,render,describe});
})();
