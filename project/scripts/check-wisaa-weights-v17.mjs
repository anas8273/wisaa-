import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const {parseTeacherIntent}=await import(pathToFileURL(resolve('cloudflare/published81/wisaa/wisaa-search-engine.mjs')));
const requests=['٥ أسئلة ١٫٢٥ درجة لكل سؤال','5 أسئلة 1.25 درجة لكل سؤال','۵ أسئلة ۱٫۲۵ درجة لكل سؤال','٤ أسئلة ٢٫٥ درجة لكل سؤال','٣ أسئلة ٢٫٧٥ درجة لكل سؤال','١٠ اختيار من متعدد و٥ صح وخطأ','٢ أكمل الفراغ و ٤ مقالية','٦ توصيل و٢ إجابة قصيرة','٥ أسئلة كل سؤال بدرجتين','١٠ أسئلة ١٠ درجات','٢ صح أو خطأ و٤ مطابقة','١٫٢٥ درجة و٣ مقالية','١١ اختيار متعدد، ٤ مقالي'];
const rows=requests.concat(['و٥','الصف ٤ اختيار متعدد','و ٣ متوسط','والصف الخامس','و ٢ ثانوي','الصف ١١']).map((q,k)=>{
 const s=parseTeacherIntent('اختبار نهائي رياضيات سادس ف١ '+q);
 const expected=k>=requests.length?'grade':null;
 return {q,expected,grade:s.grade,conflict:s.conflict?.field??null,pass:(s.conflict?.field??null)===expected&&(expected||s.grade==='p6')?true:false};
});
console.log(JSON.stringify(rows,null,2));process.exitCode=+!rows.every(x=>x.pass);
