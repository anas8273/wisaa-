// Executes the actual coach closure with a controlled DOM and fetch responses.
// This is an isolated logic/DOM test, not a rendered browser or live AI test.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';
import {createHash} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {review81Statements} from './generate-review81-schema.mjs';
import {patchCoachSearch,normalizeCoachQuery,filterCoachQuestions} from '../cloudflare/published81/coach-search.mjs';
import {patchConnectedCoachProvenance} from '../cloudflare/published81/connected-learning-provenance.mjs';

const root=path.resolve(import.meta.dirname,'..');
const built=process.argv.includes('--built');
const output=path.resolve(process.argv.find((arg,index)=>index>1&&!arg.startsWith('--'))||'.sites-runtime/coach-search-checks.json');
let code,mf;
if(built){
 const assets=path.join(root,'dist/client');
 mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:await fs.readFile(path.join(root,'dist/server/index.js'),'utf8'),compatibilityDate:'2026-05-22',d1Databases:{DB:'coach-search-isolated'},bindings:{NAFS_REVIEW81_PRIVATE:'1'},serviceBindings:{ASSETS:async request=>{
  const name=decodeURIComponent(new URL(request.url).pathname),file=path.resolve(assets,'.'+name);
  if(!file.startsWith(assets+path.sep))return new Response('',{status:404});
  try{return new Response(await fs.readFile(file),{headers:{'Content-Type':'application/javascript'}});}catch{return new Response('',{status:404});}
 }}});
 try{
  const db=await mf.getD1Database('DB');
  for(const sql of (await review81Statements({includeSeeds:true})).statements)await db.prepare(sql).run();
  const response=await mf.dispatchFetch('https://coach-search.test/coach.js',{headers:{'oai-authenticated-user-id':'isolated-coach-reader','oai-authenticated-user-email':'reader@example.test'}});
  assert.equal(response.status,200);code=await response.text();
  // Internal function names are minified in the real Worker. Require the
  // actual accessible controls here; execute the entire returned closure and
  // its search/cancellation/provenance behavior below, without substituting it.
  for(const marker of ['id="coachSearch"','aria-controls="coachQuestion"','id="coachSearchStatus"','id="coachClearSearch"'])assert(code.includes(marker),'built coach route is missing '+marker);
 }finally{await mf.dispose();}
}else code=patchCoachSearch(patchConnectedCoachProvenance(await fs.readFile(path.join(root,'static-snapshot/assets/coach.js'),'utf8')));
parse(code,{ecmaVersion:'latest'});
const checks=[];
const check=(label,callback)=>{callback();checks.push(label);};
const q=(id,skill,question,grade='g3',subject='math')=>({id,skill,question,grade,subject,group:'مراجعة الأنماط والأعداد',options:['١','٢','٣','٤'],correct:0,explanation:'شرح '+id,hint:'تلميح '+id});
const questions=[q('place','القيمة المنزلية','ما قيمة الرقم ١٢؟'),q('pattern','الأنماط','أكمل ٢، ٤، ٦'),q('number','الأعداد','حدّد العدد ٣'),q('other','الأنماط','أكمل ٥، ١٠، ١٥','g6'),q('unsafe','عرض حرفي','<img src=x onerror=alert(1)>')];
check('Arabic normalization handles marks, hamza, tatweel and both numeral sets',()=>{
 assert.equal(normalizeCoachQuery(' أَنْـمَاط ١٢ ۳۴ '),'انماط 12 34');
 assert.equal(normalizeCoachQuery('القيمة   المنزلية'),'القيمة المنزلية');
 assert.deepEqual(filterCoachQuestions(questions,'الانماط').map(item=>item.id),['pattern','other','place','number','unsafe']);
 assert.deepEqual(filterCoachQuestions(questions,'الرقم 12').map(item=>item.id),['place']);
 assert.deepEqual(filterCoachQuestions([questions[0],questions[0]],'').map(item=>item.id),['place']);
});

let activeContext={grade:'g3',subject:'math',bank:{questions}},markup='',focused=null;
const nodes=new Map(),help=[],activityHelp=[],requests=[];
const decode=value=>String(value).replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
class Element{
 constructor(id){this.id=id;this.value='';this.textContent='';this.disabled=false;this.hidden=false;this.options=[];this.listeners={};this.attributes={};this._html='';}
 addEventListener(type,listener){this.listeners[type]=listener;}
 setAttribute(name,value){this.attributes[name]=value;}
 replaceChildren(){this.options=[];this.value='';}
 add(option){this.options.push(option);if(option.selected||this.options.length===1)this.value=option.value;}
 focus(){focused=this.id;}
 get innerHTML(){return this._html;}
 set innerHTML(value){this._html=value;if(this.id!=='learningArea')return;markup=value;nodes.clear();nodes.set('learningArea',this);for(const match of value.matchAll(/\bid="([^"]+)"([^>]*)/g)){const item=new Element(match[1]);const valueMatch=match[2].match(/\bvalue="([^"]*)"/);if(valueMatch)item.value=decode(valueMatch[1]);if(/\bhidden\b/.test(match[2]))item.hidden=true;nodes.set(item.id,item);}}
}
const area=new Element('learningArea');nodes.set(area.id,area);
const $=selector=>nodes.get(selector.replace(/^#/,''))||null;
class Option{constructor(text,value,defaultSelected,selected){this.text=text;this.value=value;this.defaultSelected=defaultSelected;this.selected=selected;this.disabled=false;}}
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const pending=[];
const sandbox=vm.createContext({
 $,view:'coach',console,Option,AbortController,AbortSignal,setTimeout,clearTimeout,ar:String,esc:escape,icon:()=>'',resources:[],grades:{g3:'الثالث',g6:'السادس'},subjects:{math:'رياضيات'},openResource(){},
 window:{nafsSession:{authenticated:true},nafsLearning:{context:()=>activeContext,numberSpan:String,gradePicker:()=>'',subjectPicker:()=>'',markAssistance:ids=>help.push(...ids)},nafsActivities:{markAssistance:ids=>activityHelp.push(...ids)},nafsUI:{focus:node=>node?.focus()}},
 fetch:async(url,options)=>{
  if(url==='/api/ai/status')return {ok:true,json:async()=>({available:true})};
  requests.push({url,options});return new Promise(resolve=>pending.push(resolve));
 },
});
vm.runInContext(code,sandbox);
await new Promise(resolve=>setImmediate(resolve));
sandbox.window.renderNafsCoach({q:questions[0]});
const search=text=>{const input=$('#coachSearch');input.value=text;input.listeners.input();};
const select=id=>{const picker=$('#coachQuestion');picker.value=id;picker.onchange({target:picker});};
check('Initial picker is deduplicated and restricted to the active grade and subject',()=>{
 assert.deepEqual($('#coachQuestion').options.map(item=>item.value),['place','pattern','number','unsafe']);
 assert.equal($('#coachQuestion').value,'place');assert.equal($('#coachSearch').value,'');
});
const baselineHelp=[...help],baselineOutput=$('#coachOutput').innerHTML;
check('Searching changes only the choices and leaves the current question and explanation selected',()=>{
 search('الانماط');assert.equal($('#coachQuestion').options[0].value,'pattern');
 search('الرقم 12');assert.equal($('#coachQuestion').value,'place');
 search('أكمل ٢');assert.equal($('#coachQuestion').value,'');assert($('#coachQuestion').options[0].disabled);
 assert.equal($('#coachOutput').innerHTML,baselineOutput);assert.deepEqual(help,baselineHelp);assert(markup.includes('ما قيمة الرقم ١٢؟'));
});
check('No results has an explicit status; clearing retains the question and returns focus to search',()=>{
 search('ليس-موجودًا');assert.equal($('#coachQuestion').disabled,true);assert($('#coachSearchStatus').textContent.includes('لا توجد نتائج'));
 $('#coachClearSearch').onclick();assert.equal($('#coachQuestion').disabled,false);assert.equal($('#coachQuestion').value,'place');assert.equal($('#coachQuestion').options.length,4);assert.equal(focused,'coachSearch');assert.equal($('#coachClearSearch').hidden,true);
});
check('Explicit result choice updates the question while preserving the query and draft text',()=>{
 $('#coachMessage').oninput({target:{value:'اشرح الفكرة ببساطة'}});search('أكمل ٢');select('pattern');
 assert.equal($('#coachSearch').value,'أكمل ٢');assert.equal($('#coachQuestion').value,'pattern');assert(markup.includes('اشرح الفكرة ببساطة'));assert.equal($('#coachOutput').innerHTML,'');
 // An event with a placeholder or an out-of-scope value must not change source.
 select('');select('other');assert(markup.includes('أكمل ٢، ٤، ٦'));
});
check('Opening another question or changing grade clears stale search without losing the supplied target',()=>{
 sandbox.window.renderNafsCoach({q:questions[0]});assert.equal($('#coachSearch').value,'');assert.equal($('#coachQuestion').value,'place');
 search('غير موجود');sandbox.window.renderNafsCoach({q:questions[0]});assert.equal($('#coachSearch').value,'');assert.equal($('#coachQuestion').value,'place');
 search('القيمة');activeContext={...activeContext,grade:'g6'};sandbox.window.renderNafsCoach();assert.equal($('#coachSearch').value,'');assert.equal($('#coachQuestion').value,'other');assert.equal($('#coachQuestion').options.length,1);
 // A source explicitly opened from a different route stays selectable alongside active-path rows.
 sandbox.window.renderNafsCoach({q:questions[0]});assert.deepEqual($('#coachQuestion').options.map(item=>item.value),['place','other']);assert.equal($('#coachQuestion').value,'place');
});
activeContext={...activeContext,grade:'g3'};sandbox.window.renderNafsCoach({q:questions[0]});
$('#coachMessage').value='طلب تجريبي';
const generation=$('#coachForm').onsubmit({preventDefault(){}});
assert.equal(requests.length,1);search('أكمل ٢');select('pattern');
assert.equal(requests[0].options.signal.aborted,true);
pending.shift()({ok:true,status:200,json:async()=>({output:{title:'OLD_GENERATION',explanation:'لا يظهر',steps:[],questions:[]}})});
await generation;
check('Choosing a search result cancels the old request and rejects its late response',()=>{
 assert.equal($('#coachOutput').innerHTML,'');assert(!markup.includes('OLD_GENERATION'));assert.equal($('#coachQuestion').value,'pattern');
});
const helpBefore=[...help];
area.listeners.click({target:{closest:selector=>selector==='[data-reviewed-explanation]'?{}:null}});
check('Reviewed explanation still records assistance through both existing provenance APIs',()=>{
 assert.equal(help.length,helpBefore.length+1);assert.equal(help.at(-1),'pattern');assert.equal(activityHelp.at(-1),'pattern');assert($('#coachOutput').innerHTML.includes('شرح pattern'));
});
check('Patch guards refuse an already-patched or changed source',()=>{
 assert.throws(()=>patchCoachSearch(code),/coach_search_boundary_changed/);
 assert.throws(()=>patchCoachSearch(''),/coach_search_boundary_changed/);
});
const report={recordedAt:new Date().toISOString(),passed:true,mode:built?'actual-built-route-controlled-dom':'current-coach-source-plus-provenance-and-search-controlled-dom',sourceSha256:createHash('sha256').update(code).digest('hex'),checks,limits:['Controlled DOM and API fixtures; no real-browser layout or hosted identity assertion.','AI lifecycle uses an intentionally deferred synthetic response; no live model generation is claimed.']};
await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
