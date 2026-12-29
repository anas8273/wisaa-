import vm from 'node:vm';
import { readFileSync, writeFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
import { strict as assert } from 'node:assert';
import * as QUESTION_PLAN from '../cloudflare/published81/wisaa/question-plan.mjs';
const source = name => readFileSync(new URL('../cloudflare/published81/wisaa/'+name,import.meta.url),'utf8');
const wizard=source('create-wizard.js'), receiver=source('create-print.js');
const extract=(src,start,end)=>{const a=src.indexOf(start), b=src.indexOf(end,a); assert(a>=0&&b>a,start);return src.slice(a,b);};
const PRINT_STORE='wisaa_create_print_v1';
class Storage {
  constructor(prior={},quota=Infinity){this.quota=quota;this.data={...prior};}
  getItem(k){return this.data[k]??null;}
  removeItem(k){delete this.data[k];}
  setItem(k,v){if(v.length>this.quota)throw new Error('QuotaExceededError');this.data[k]=String(v);}
}
const doc=(title,answerKey,size=0)=>[{title,items:[{id:'q1',type:'mcq',stem:'عملية حسابية '+'.'.repeat(size),answerKey,options:[{id:'a',text:'ربع',isCorrect:true,explanation:'PRIVATE_NESTED'},{id:'b',text:'نصف'}],explanation:'PRIVATE_KEY'}]}];
const run=({sessionStorage=new Storage(),localStorage=new Storage(),extras={}}={})=>{
  const env={crypto, URLSearchParams,PRINT_STORE,sessionStorage,localStorage,QUESTION_PLAN,
    copyQuestionData:QUESTION_PLAN.copyQuestionRecord,assertBlueprintReviewed(){},assertPointsConsistent(){},printOpts:()=>({font:'naskh'}),...extras};
  vm.runInNewContext(extract(wizard,'var MAP_TYPES =','function hasRegisteredSourceQuestions('),env);
  return env;
};
function openWin(storage) { return {location:{href:'about:blank'},sessionStorage:storage}; }
function receive({sessionStorage,localStorage=new Storage(),id,key='',search='?download=text'}) {
  const calls=[],events={},attr={};
  const node=()=>({textContent:'',classList:{add(){}},style:{setProperty(){}},setAttribute(k,v){attr[k]=v;},appendChild(){},addEventListener(){},querySelectorAll:()=>[]});
  const nodes=Object.fromEntries(['cp-root','cp-native-text','cp-close','cp-pdf','cp-print'].map(k=>[k,node()]));
  const document={title:'',getElementById:k=>nodes[k],createElement:node};
  const window={WisaaExamFonts:{async requireRendered(){}},addEventListener:(k,fn)=>events[k]=fn,
    WisaaPaper:{render(s){calls.push('sheet '+s.title);return node();},renderKey(s){calls.push('key '+s.title+' '+s.items[0].answerKey);return node();},renderSchoolPortfolio(s){calls.push('portfolio '+s.title);return node();}}};
  const location={pathname:'/wisaa/create/print',search:search+(key?'&key='+key:''),hash:id?'#handoff='+id:''};
  const history={replaceState(_s,_t,_url){location.hash='';}};
  Object.assign(window,{history,location});
  vm.runInNewContext(receiver,{document,window,history,location,URLSearchParams,sessionStorage,localStorage,setTimeout(){}});
  const title=document.title, disabled=!!nodes['cp-pdf'].disabled;
  if(events.pagehide)events.pagehide();
  return {calls,disabled,title,afterHide:document.title,hash:location.hash,stored:!!sessionStorage.getItem(PRINT_STORE)};
}
const checks=[];
const check=(id,ok,details={})=>checks.push({id,ok:!!ok,details});
for (let reverse of [false,true]) {
  const older=run(), oldId=older.storePrint(doc('OLD','PRIVATE_OLD'),reverse?false:'only');
  const pop=new Storage(older.sessionStorage.data,3500);
  let failure='',id;
  try { id=older.storePrint(doc('CURRENT','PRIVATE_KEY',12000),reverse?'only':false,openWin(pop)); }
  catch(e) {failure=e.message;}
  const out=receive({sessionStorage:pop,id,key:reverse?'only':''});
  check('P01/quota-'+(reverse?'teacher':'student'),failure&&out.disabled&&!out.calls.length&&!out.stored&&!out.title.includes('OLD'),{failure,...out});
}
for (let [role,key,expected] of [[false,'',['sheet CURRENT']],['only','only',['key CURRENT PRIVATE_KEY']],[true,'1',['sheet CURRENT','key CURRENT PRIVATE_KEY']]]) {
  const env=run(),pop=new Storage(), id=env.storePrint(doc('CURRENT','PRIVATE_KEY'),role,openWin(pop)),raw=pop.getItem(PRINT_STORE);
  if(!role)check('P02/student-sentinel',raw&&!/PRIVATE|isCorrect|answerKey/.test(raw),{privateMarkers:raw?.match(/PRIVATE\w+|isCorrect|answerKey/g)});
  const out=receive({sessionStorage:pop,id,key});
  check('P01/deliver-'+role,JSON.stringify(out.calls)===JSON.stringify(expected)&&!out.disabled&&!out.stored&&!out.hash&&!out.afterHide.includes('CURRENT'),out);
  const replay=receive({sessionStorage:pop,id,key});
  check('P01/no-replay-'+role,replay.disabled&&!replay.calls.length,replay);
  for(let variation of ['wrong-role','wrong-id','expired','persistent-only']) {
    const s=new Storage(),l=new Storage();
    const body=JSON.parse(raw);
    if(variation==='expired')body.at-=3600000;
    (variation==='persistent-only'?l:s).setItem(PRINT_STORE,JSON.stringify(body));
    const forged=receive({sessionStorage:s,localStorage:l,id:variation==='wrong-id'?crypto.randomUUID():id,key:variation==='wrong-role'?key?'':'only':key});
    check('P01/'+variation+'-'+role,forged.disabled&&!forged.calls.length&&!forged.stored,forged);
  }
}
const report={suite:'R126 print handoff • production functions, emulated tabs and quota, no browser',checks,failed:checks.filter(c=>!c.ok).length};
console.log(JSON.stringify(report,null,2));
if(report.failed)process.exitCode=1;
