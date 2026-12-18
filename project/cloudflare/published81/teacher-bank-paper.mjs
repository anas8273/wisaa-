import {renderPaperLayout,PAPER_LAYOUT_STYLE} from './paper-layouts.mjs';

const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const math=value=>'<span data-bank-math>'+escape(value)+'</span>';

function visual(question){
 const item=question.stimulus;
 if(!item)return '';
 if(item.type==='image'&&/^figures\/[a-z0-9-]+\.svg$/.test(item.src)){
  return '<figure class="question-stimulus question-stimulus-image"><img src="/'+escape(item.src)+'" alt="'+escape(item.alt)+'">'+
   (item.caption?'<figcaption>'+escape(item.caption)+'</figcaption>':'')+'</figure>';
 }
 if(item.type==='table'&&Array.isArray(item.columns)&&Array.isArray(item.rows)){
  return '<div class="question-stimulus question-stimulus-table"><table><caption>'+escape(item.caption)+'</caption><thead><tr>'+
   item.columns.map(value=>'<th scope="col">'+math(value)+'</th>').join('')+'</tr></thead><tbody>'+
   item.rows.map(row=>'<tr>'+row.map((value,index)=>index===0?'<th scope="row">'+math(value)+'</th>':'<td>'+math(value)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 }
 throw Error('unsupported_assignment_visual');
}

export function bankPaper(row,teacher,answer){
 const {questions,passages={}}=JSON.parse(row.snapshot);
 if(!questions?.length)return null;
 const draft={grade:row.grade,subject:row.subject,title:row.title,paperPurpose:row.kind==='practice'?'practice':'test',
  ...(answer?{school:teacher.school,teacher:teacher.name}:{})};
 const details=q=>'<p class="bank-key-question">'+math(q.question)+'</p>'+visual(q)+(q.explanation?'<p>'+math(q.explanation)+'</p>':'');
 const markup=renderPaperLayout({draft,questions,passages,answer,layout:'classic',formatText:math,renderVisual:visual,renderAnswerDetails:details});
 const sheet=markup.slice(('<style>'+PAPER_LAYOUT_STYLE+'</style>').length);
 const title=answer?'مفتاح الإجابة للمعلم':'ورقة أسئلة الطالب';
 return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+' · '+escape(row.title)+'</title>'+
  '<link rel="stylesheet" href="/question-visuals.css"><link rel="stylesheet" href="/teacher-bank-paper.css"><script defer src="/nafs-text.js"></script><script defer src="/teacher-bank-paper.js"></script>'+
  '</head><body><nav aria-label="أدوات الورقة"><a href="/classroom#assignment/'+escape(row.id)+'">العودة إلى التكليف</a><button type="button" id="bank-print">طباعة '+(answer?'المفتاح':'ورقة الطالب')+'</button><span role="status" id="bank-print-status"></span></nav><main class="nafs-pdf-content">'+sheet+'</main></body></html>';
}

export const bankPaperCss=PAPER_LAYOUT_STYLE+`
@font-face{font-family:'Nafs UI';src:url('/fonts/arabic-400.woff2') format('woff2'),url('/fonts/arabic-400.ttf') format('truetype');font-weight:400;font-display:swap}
@font-face{font-family:'Nafs UI';src:url('/fonts/arabic-700.woff2') format('woff2'),url('/fonts/arabic-700.ttf') format('truetype');font-weight:700;font-display:swap}
*{box-sizing:border-box}body{margin:0;background:#eef4f1;color:#183d42;font:16px/1.6 'Nafs UI',Tahoma,Arial,sans-serif}
body>nav,body>main{max-width:210mm;margin:auto}body>nav{display:flex;align-items:center;gap:1rem;flex-wrap:wrap;padding:1rem}
nav a{color:#125d57}button{background:#125d57;color:white;font:inherit;border:0;border-radius:.4rem;padding:.4rem 1rem}button:focus-visible,a:focus-visible{outline:3px solid #9b5c09}
body>main{padding:10mm;background:white;overflow-wrap:anywhere}.nafs-paper img{max-width:100%;max-height:52mm;object-fit:contain}
.bank-key-question{font-weight:700}.nafs-math{unicode-bidi:isolate-override}.sheet-prompt,[data-bank-math]{white-space:pre-line}
.nafs-paper .sheet-answer-table table{table-layout:auto}.nafs-paper .sheet-answer-table .question-stimulus-table th,.nafs-paper .sheet-answer-table .question-stimulus-table td{width:auto;white-space:normal}
@page{size:A4;margin:12mm}@media print{body,body>main{max-width:none;background:white;margin:0;padding:0}body>nav{display:none}.nafs-paper .nafs-sheet-page{break-inside:auto;page-break-inside:auto}.sheet-question,.sheet-answer-table tr{break-inside:avoid}}
`;

function enablePaperPrint(){
 const button=document.getElementById('bank-print'),status=document.getElementById('bank-print-status');
 if(window.NafsText)for(const node of document.querySelectorAll('[data-bank-math]'))node.innerHTML=window.NafsText.format(node.textContent);
 button.onclick=async()=>{
  button.disabled=true;status.textContent='جارٍ تجهيز الطباعة…';
  try{
   const reply=await fetch(location.href,{method:'HEAD',credentials:'same-origin',cache:'no-store'});
   if(!reply.ok)throw Error('افتح التكليف من حساب المعلم الحالي ثم أعد المحاولة.');
   await Promise.all(Array.from(document.images,image=>image.decode()));
   await document.fonts.ready;status.textContent='';window.print();
  }catch(error){status.textContent=error.message.startsWith('افتح')?error.message:'تعذّر تجهيز الورقة. تحقق من الاتصال ثم أعد المحاولة.';}
  finally{button.disabled=false;}
 };
}
export const bankPaperJs='('+enablePaperPrint.toString()+')();';
