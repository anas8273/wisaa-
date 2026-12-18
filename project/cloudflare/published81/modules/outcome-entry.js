import previous from './pdf-entry.js';
import {files} from './outcome-assets.js';
import {metricsFetch} from './metrics.js';
const RELEASE='deferred-outcome-v1';
const statsHTML='<section id="nafsPublicStats" class="nafs-public-stats" aria-labelledby="public-stats-title"><h2 id="public-stats-title">نشاط المنصة</h2><dl><div><dt>الزوار</dt><dd data-public-stat="visitors">—</dd></div><div><dt>حسابات المعلمين</dt><dd data-public-stat="registeredTeachers">—</dd></div><div><dt>ملفات PDF مُجهّزة</dt><dd data-public-stat="preparedPdfs">—</dd></div><div><dt>النشطون الآن</dt><dd data-public-stat="activeNow">—</dd><small>خلال آخر ٥ دقائق</small></div></dl><p data-stats-status role="status"></p><details><summary>كيف تُحسب الأرقام؟</summary><p>الزوار متصفحات مميزة وليست أشخاصًا بالضرورة. الحسابات تخص المعلمين المسجّلين. الملفات عمليات تجهيز PDF ناجحة، لا ملفات المكتبة. النشطون متصفحات مفتوحة ذات تفاعل حديث؛ الأعداد تقريبية وتتحدث دوريًا.</p></details></section>';
const sharedResult=" if(d.submission){const s=d.submission;if(!window.NafsOutcome){box.innerHTML='<p>حُفظت النتيجة. حدّث الصفحة لإكمال عرض التحليل.</p>';return;}window.NafsOutcome.render(box,{questions:d.questions,answers:s.answers,grade:d.assignment.grade,subject:d.assignment.subject,score:s.score,total:s.total,scope:'shared',current:()=>version===routeVersion&&studentData?.submission===s});window.dispatchEvent(new CustomEvent('nafs:learning-completed',{detail:{id:'shared:'+d.assignment.id+':'+d.student.id+':'+s.submitted_at}}));return;}\n";
export function patchClassroom(code){
 const start=code.indexOf(' if(d.submission){const s=d.submission;box.innerHTML'),end=code.indexOf(' const q=d.questions[questionIndex];',start);
 if(start<0||end<0)throw Error('assessment_integration_changed');
 code=code.slice(0,start)+sharedResult+code.slice(end);
 const marker="const missing=d.questions.filter(q=>!Number.isInteger(draft[q.id]?.choice)).length;if(!confirm(";
 if(code.split(marker).length!==2)throw Error('assessment_submit_changed');
 code=code.replace(marker,()=>"const missing=d.questions.filter(q=>!Number.isInteger(draft[q.id]?.choice)).length;if(d.assignment.kind==='test'&&missing){questionIndex=d.questions.findIndex(q=>!Number.isInteger(draft[q.id]?.choice));renderQuestion();message('أكمل '+num(missing)+' أسئلة متبقية قبل التسليم.');box.scrollIntoView({block:'start'});return;}if(!confirm(");
 code=code.replace('$'+'{q.hint?', '$'+"{d.assignment.kind!=='test'&&q.hint?");
 return code;
}
export default {async fetch(request,env,ctx){
 const path=new URL(request.url).pathname;
 if(['/api/site-stats','/api/public-metrics','/api/presence'].includes(path))return metricsFetch(request,env);
 if(files[path]){
  if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers:{Allow:'GET, HEAD'}});
  return new Response(request.method==='HEAD'?null:files[path].body,{headers:{'Content-Type':files[path].type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Nafs-Outcome-Release':RELEASE}});
 }
 let response=await previous.fetch(request,env,ctx);
 if(path==='/classroom.js'&&request.method==='GET'&&response.ok){
  let code;try{code=patchClassroom(await response.text());}catch{return new Response('Assessment integration changed',{status:503});}
  const h=new Headers(response.headers);h.delete('Content-Length');h.delete('ETag');h.set('X-Nafs-Outcome-Release',RELEASE);return new Response(code,{status:response.status,headers:h});
 }
 if(request.method==='GET'&&response.ok&&(response.headers.get('content-type')||'').includes('text/html')){
  const app=['/','/index.html','/create-test','/classroom','/classroom.html','/easy-school','/easy-help'].includes(path);
  if(app){response=new HTMLRewriter().on('head',{element(e){e.prepend('<script defer src="/easy-outcome.js"></script><link rel="stylesheet" href="/easy-outcome.css">',{html:true});e.append('<script defer src="/easy-public-metrics.js"></script>',{html:true});}}).on('script[src]',{element(e){const src=(e.getAttribute('src')||'').split('?')[0].replace(/^\//,'');if(src==='platform-metrics.js')e.remove();}}).on('#siteStats',{element(e){e.setAttribute('style','display:none!important');e.setAttribute('aria-hidden','true');e.after(statsHTML,{html:true});}}).transform(response);const h=new Headers(response.headers);h.delete('Content-Length');h.delete('ETag');h.set('X-Nafs-Outcome-Release',RELEASE);return new Response(response.body,{status:response.status,headers:h});}
 }
 return response;
}};
