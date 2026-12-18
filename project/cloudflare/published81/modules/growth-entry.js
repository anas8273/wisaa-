import previous from './outcome-entry.js';
import {nafsGroundedAI,nafsQuestionBank,nafsActivityBank} from './worker-v46.js';
import {reportFetch} from './weekly-report.js';
import {verifiedVariants} from './verified-variants.js';
import {files} from './growth-assets.js';
const RELEASE='grounded-growth-v1',catalog=verifiedVariants();
const bankIds=new Set(nafsQuestionBank.map(q=>q.id));for(const q of catalog.questions){if(!bankIds.has(q.referenceQuestionId))throw Error('generated_anchor_missing');if(!bankIds.has(q.id)){nafsQuestionBank.push(q);bankIds.add(q.id);}}
const activityIds=new Set(nafsActivityBank.map(u=>u.id));for(const u of catalog.activityUnits)if(!activityIds.has(u.id)){nafsActivityBank.push(u);activityIds.add(u.id);}
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Nafs-Growth-Release':RELEASE};
const replace=(s,a,b)=>{if(s.split(a).length!==2)throw Error('integration_changed');return s.replace(a,()=>b);};
export function patchClient(code){
 code=replace(code,'function choose(rows,count){','function choose(rows,count){\n if(window.NafsSelection)return window.NafsSelection.choose(rows,count);');
 code=replace(code,'requestId:randomId()};remember();updatePreview();','requestId:randomId()};window.NafsSelection?.remember(qs);remember();updatePreview();');
 const marker="$('#easy-edit').onclick=()=>";
 const control="const newModel=document.querySelector('#easy-new-model')||document.createElement('button');newModel.type='button';newModel.id='easy-new-model';newModel.textContent='نموذج جديد';if(!newModel.isConnected)$('#easy-edit').after(newModel);newModel.onclick=()=>{if(exporting||saving)return;if((draft?.url||Object.keys(trialAnswers).length)&&!confirm('إنشاء نموذج بأسئلة أخرى؟ تبقى الروابط المنشأة سابقًا ونتائجها كما هي، وتبدأ هنا محاولة جديدة.'))return;form.requestSubmit();};\n ";
 code=replace(code,marker,control+marker);
 return rewriteBankPaths(code);
}
export function rewriteBankPaths(code){return code.split('practice-extension.json').join('easy-practice-v2.json').split('supplemental-questions.json').join('easy-supplemental-v2.json');}
const response=(body,type='application/javascript; charset=utf-8',method='GET')=>new Response(method==='HEAD'?null:body,{headers:{...headers,'Content-Type':type}});
export default{async fetch(request,env,ctx){const url=new URL(request.url),path=url.pathname;
 if(path==='/api/classroom/reports/weekly')return reportFetch(request,env,ctx,{previous,runAI:nafsGroundedAI});
 if(files[path]){if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers:{...headers,Allow:'GET, HEAD'}});return response(files[path].body,files[path].type,request.method);}
 if(['/easy-practice-v2.json','/easy-supplemental-v2.json','/easy-generated-catalog.json'].includes(path)){
  if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers:{...headers,Allow:'GET, HEAD'}});
  if(path==='/easy-generated-catalog.json')return response(JSON.stringify(catalog),'application/json; charset=utf-8',request.method);
  const isPractice=path==='/easy-practice-v2.json',r=await env.ASSETS.fetch(new Request(new URL(isPractice?'/practice-extension.json':'/supplemental-questions.json',request.url),{method:'GET'}));if(!r.ok)return r;
  const data=await r.json();if(!Array.isArray(data.questions))return new Response('Question catalog unavailable',{status:503,headers});
  if(isPractice)data.questions=[...data.questions,...catalog.questions.filter(q=>!data.questions.some(x=>x.id===q.id))];
  else data.activityUnits=[...(data.activityUnits||[]),...catalog.activityUnits.filter(u=>!(data.activityUnits||[]).some(x=>x.id===u.id))];
  return response(JSON.stringify(data),'application/json; charset=utf-8',request.method);
 }
 let r=await previous.fetch(request,env,ctx);
 if(!r.ok)return r;
 if(path==='/easy-outcome.js'&&request.method==='GET'){let text=await r.text();try{text=replace(text,'const anchors=new Set([...matched,...related].map(q=>q.baseQuestionId||q.id));','const anchors=new Set([...matched,...related].flatMap(q=>[q.baseQuestionId||q.id,q.id]));');}catch{return new Response('Skill mapping integration changed',{status:503,headers});}return response(text);}
 if(path==='/easy-plan-resource-index.json'&&request.method==='GET'){const data=await r.json();data.questions=[...data.questions,...catalog.questions.filter(q=>!data.questions.some(x=>x.id===q.id)).map(q=>({id:q.id,baseQuestionId:q.baseQuestionId,skillId:q.skillId,skill:q.skill,grade:q.grade,subject:q.subject}))];data.units=[...data.units,...catalog.activityUnits.filter(u=>!data.units.some(x=>x.id===u.id))];return response(JSON.stringify(data),'application/json; charset=utf-8');}
 if(request.method==='GET'&&['/easy-client.js','/easy-learning.js','/easy-activities-v3.js'].includes(path)){let text=await r.text();try{text=path==='/easy-client.js'?patchClient(text):rewriteBankPaths(text);}catch{return new Response('Learning integration changed',{status:503,headers});}return response(text);}
 if(request.method==='GET'&&(r.headers.get('content-type')||'').includes('text/html')&&['/','/index.html','/classroom','/classroom.html','/create-test','/easy-help','/easy-school'].includes(path)){
  r=new HTMLRewriter().on('head',{element(e){e.prepend('<script defer src="/easy-selection.js"></script>',{html:true});e.append('<script defer src="/easy-growth-nav.js"></script>',{html:true});}}).transform(r);const h=new Headers(r.headers);h.delete('Content-Length');h.delete('ETag');for(const[k,v]of Object.entries(headers))h.set(k,v);return new Response(r.body,{status:r.status,headers:h});
 }
 return r;
}};
