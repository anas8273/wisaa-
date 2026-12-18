'use strict';
// Use the same validated bank renderer as the public practice experience.
window.NafsVisuals=Object.freeze({render(stimulus){
 if(!stimulus)return '';
 return window.NafsQuestionVisuals?.render({stimulus})||'<p role="alert">تعذّر عرض معطيات السؤال. حدّث الصفحة قبل الإجابة.</p>';
}});
