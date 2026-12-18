import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';
import {patchSmartAssistantClient} from '../cloudflare/published81/smart-assistant-recovery.mjs';

const original=await fs.readFile('static-snapshot/assets/classroom-smart.js','utf8');
const patched=patchSmartAssistantClient(original);
parse(patched,{ecmaVersion:'latest',sourceType:'script'});
const checks=[];
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const available={available:true,teacherId:'a'.repeat(32),remaining:5,dailyLimit:6,sharedLimitReached:false};
const sampleDraft={
 output:{title:'عنوان مقترح',objective:'هدف تعليمي',steps:['اقرأ التعليمات','أجب عن الأسئلة'],coverageNote:'مسودة قابلة للمراجعة'},
 selectedCount:1,reviewQuestions:[{id:'q1',question:'السؤال الأول',skill:'المقارنة',options:['أ','ب'],correct:0}],
 reviewActivities:[{id:'activity1',mode:'quiz',title:'نشاط مناسب'}],
};

function fixture(source=patched){
 const fields=new Map(),requests=[],messages=[],ownerDocument={body:{}};
 ownerDocument.activeElement=ownerDocument.body;
 const state={active:true,status:async()=>available,plan:async()=>{throw Error('No generation fixture selected');},markup:'',reviewMarkup:''};
 function node(id,value=''){
  const item={id,value,textContent:'',disabled:false,attrs:{},events:{},dataset:{},
   setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,fn){(this.events[k]??=[]).push(fn);},focus(){ownerDocument.activeElement=this;},dispatchEvent(){}};
  fields.set(id,item);return item;
 }
 const panel={ownerDocument,querySelector:s=>fields.get(s.slice(1))||null,querySelectorAll:()=>[],set innerHTML(html){
  state.markup=html;
  for(const match of html.matchAll(/<(?:button|input|p|textarea|div|select)\b[^>]*\bid="([^"]+)"[^>]*>/g)){
   const item=node(match[1]);item.disabled=/\bdisabled\b/.test(match[0]);
   item.value=match[0].match(/\bvalue="([^"]*)"/)?.[1]||'';
  }
  fields.get('smartGoal').value='balanced';fields.get('smartDifficulty').value='auto';
  const output=fields.get('smartDraftResult');
  output.querySelector=s=>fields.get(s.slice(1))||null;
  const reviewedQuestions=[{value:'q1',checked:true}],reviewedActivities=[{value:'activity1',checked:true}];
  output.querySelectorAll=selector=>{
   if(selector==='[data-smart-question],[data-smart-activity]')return [...reviewedQuestions,...reviewedActivities];
   return (selector.includes('activity')?reviewedActivities:reviewedQuestions).filter(x=>x.checked);
  };
  Object.defineProperty(output,'innerHTML',{set(html){
   state.reviewMarkup=html;
   for(const match of html.matchAll(/<(?:button|input|p|h3)\b[^>]*\bid="([^"]+)"[^>]*>/g)){
    const item=node(match[1]);item.value=match[0].match(/\bvalue="([^"]*)"/)?.[1]||'';
   }
  }});
 }};
 node('grade','g3');node('subject','math');node('kind','test');node('skillFilter','');node('title','عنوان محفوظ');
 node('className','الشعبة أ');node('dueAt','2026-11-23T12:30');node('students','قائمة خاصة');
 const questions=[{value:'q1',checked:false},{value:'q2',checked:true}];
 const activities=[{value:'activity1',checked:false},{value:'activity2',checked:true}];
 const activityModes={activity1:{value:'boxes',options:[{value:'quiz'},{value:'boxes'}]},activity2:{value:'match',options:[{value:'match'}]}};
 const catalog={dispatchEvent(){}};
 const form={dataset:{},events:{},querySelector(selector){
  if(selector==='#smartDraft')return panel;
  if(selector==='#catalog [name=question]')return questions[0];
  if(selector==='#catalog')return catalog;
  const field=selector.match(/^\[name=(\w+)\]$/);
  if(field)return fields.get(field[1]);
  const mode=selector.match(/^\[data-activity-mode="([^"]+)"\]$/);
  if(mode)return activityModes[mode[1]];
  return fields.get(selector.slice(1))||null;
 },querySelectorAll(selector){
  const candidates=selector.includes('activity')?activities:questions;
  return selector.endsWith(':checked')?candidates.filter(x=>x.checked):candidates;
 },dispatchEvent(){},addEventListener(k,fn){(this.events[k]??=[]).push(fn);}};
 const window={};
 vm.runInNewContext(source,{window,console,Event:class{constructor(type,options){this.type=type;Object.assign(this,options);}}},{filename:'actual-classroom-smart.js'});
 const api=async(url,options)=>{requests.push({url,method:options?.method||'GET'});return url==='/ai/status'?state.status():state.plan(options?.data);};
 const mount=()=>window.NafsSmart.mount({form,api,current:()=>state.active,escape:String,num:String,message:m=>messages.push(m)});
 return{fields,form,questions,activities,activityModes,requests,messages,state,mount,get:id=>fields.get(id),window,ownerDocument};
}

{
 const f=fixture(original);f.state.status=async()=>{throw Error('temporary network failure');};f.mount();await settle();
 assert.equal(f.get('smartSuggest').disabled,true);assert.equal(f.get('smartStatusRetry'),undefined);
 f.state.status=async()=>available;await settle();
 assert.equal(f.get('smartSuggest').disabled,true);assert.equal(f.requests.length,1);
 checks.push({name:'reproduced-before-fix',passed:true,detail:'Actual pinned mount remains disabled after its first failed status request; no retry control exists when the connection recovers.'});
}
{
 const f=fixture();f.state.status=async()=>{throw Error('temporary network failure with internal detail');};f.mount();await settle();
 assert.equal(f.get('smartSuggest').disabled,true);assert.equal(f.get('smartStatusRetry').disabled,false);
 assert.equal(f.get('smartStatusRetry').hidden,false);
 assert.match(f.get('smartQuota').textContent,/أعد المحاولة/);assert(!f.get('smartQuota').textContent.includes('internal detail'));
 f.get('smartPrompt').value='هدف المعلم المحفوظ';f.get('smartDraftResult').textContent='اختيارات سابقة للمراجعة';
 f.state.status=async()=>available;await f.get('smartStatusRetry').onclick();
 assert.equal(f.get('smartSuggest').disabled,false);assert.equal(f.get('smartStatusRetry').disabled,false);
 assert.equal(f.get('smartStatusRetry').hidden,true);
 assert.equal(f.get('smartPrompt').value,'هدف المعلم المحفوظ');assert.equal(f.get('title').value,'عنوان محفوظ');
 assert.equal(f.get('smartDraftResult').textContent,'اختيارات سابقة للمراجعة');
 assert.deepEqual(f.requests,[{url:'/ai/status',method:'GET'},{url:'/ai/status',method:'GET'}]);
 checks.push({name:'network-retry-recovers-without-generation',passed:true,detail:'Manual retry restores availability and preserves the prompt, title and existing review output; both requests are status GETs.'});
}
{
 const f=fixture(),pending=deferred();f.state.status=()=>pending.promise;f.mount();
 assert.equal(f.get('smartSuggest').disabled,true);assert.equal(f.get('smartStatusRetry').disabled,true);
 assert.equal(f.get('smartStatusRetry').attrs['aria-busy'],'true');
 await Promise.all([f.get('smartStatusRetry').onclick(),f.get('smartStatusRetry').onclick(),f.get('smartSuggest').onclick()]);
 assert.equal(f.requests.length,1);
 // Input changes must not release the pending availability gate.
 f.form.events.change[0]({target:{matches:()=>true}});
 assert.equal(f.get('smartSuggest').disabled,true);assert.equal(f.get('smartStatusRetry').disabled,true);
 pending.resolve(available);await settle();
 assert.equal(f.get('smartSuggest').disabled,false);assert.equal(f.get('smartStatusRetry').attrs['aria-busy'],'false');
 checks.push({name:'pending-and-duplicate-guard',passed:true,detail:'Repeated clicks and form changes while status is pending send no duplicate request or generation and keep controls disabled until completion.'});
}
{
 const f=fixture();f.state.status=async()=>({...available,available:false,sharedLimitReached:true});f.mount();await settle();
 assert.match(f.get('smartQuota').textContent,/غير متاح لهذا الحساب/);assert(!f.get('smartQuota').textContent.includes('تعذّر الاتصال'));
 assert.equal(f.get('smartSuggest').disabled,true);assert.equal(f.get('smartStatusRetry').disabled,false);
 f.state.status=async()=>available;await f.get('smartStatusRetry').onclick();assert.equal(f.get('smartSuggest').disabled,false);
 const service=fixture();service.state.status=async()=>({...available,available:false,unavailableReason:'service_not_configured'});service.mount();await settle();
 assert.match(service.get('smartQuota').textContent,/غير مفعّل في هذه النسخة/);assert(!service.get('smartQuota').textContent.includes('لهذا الحساب'));
 assert.equal(service.get('smartSuggest').disabled,true);assert.equal(service.get('smartStatusRetry').disabled,false);
 assert.deepEqual(service.requests,[{url:'/ai/status',method:'GET'}]);
 service.state.status=async()=>({...available,available:false,unavailableReason:'account_not_enabled'});await service.get('smartStatusRetry').onclick();
 assert.match(service.get('smartQuota').textContent,/غير متاح لهذا الحساب/);
 const trial=fixture();trial.state.status=async()=>({available:false,unavailableReason:'subscription_required'});trial.mount();await settle();
 assert.match(trial.get('smartQuota').textContent,/باشتراك سارٍ/);assert.equal(trial.get('smartSuggest').disabled,true);
 assert.doesNotMatch(trial.get('smartQuota').textContent,/تعذّر|غير مفعّل في هذه النسخة/);
 checks.push({name:'unavailable-is-not-network-failure',passed:true,detail:'Server-reported service_not_configured is described as an unconfigured version, account_not_enabled as account availability, and neither as a failed provider connection; retries remain status-only.'});
}
{
 for(const status of [{...available,remaining:0},{...available,sharedLimitReached:true}]){
  const f=fixture();f.state.status=async()=>status;f.mount();await settle();
  assert.equal(f.get('smartSuggest').disabled,false);assert.match(f.get('smartQuota').textContent,/بلغ التوليد حد اليوم/);
  assert.match(f.get('smartQuota').textContent,/قد يتوفر اقتراح محفوظ مطابق/);
 }
 checks.push({name:'quota-keeps-cached-request-path',passed:true,detail:'Personal and shared quota exhaustion are described accurately without promising a cached match or blocking the existing cached-request path.'});
}
{
 for(const value of [null,{}, {available:'yes'}, {available:true}, {...available,teacherId:null}, {...available,remaining:'5'}, {...available,remaining:-1}, {...available,remaining:7}, {...available,dailyLimit:NaN}]){
  const f=fixture();f.state.status=async()=>value;f.mount();await settle();
  assert.equal(f.get('smartSuggest').disabled,true);assert.equal(f.get('smartStatusRetry').disabled,false);
  assert.match(f.get('smartQuota').textContent,/تعذّر التحقق/);
 }
 const f=fixture();f.state.status=async()=>{throw Object.assign(Error('private error'),{code:'login_required'});};f.mount();await settle();
 assert.match(f.get('smartQuota').textContent,/انتهت جلسة المعلم/);assert(!f.get('smartQuota').textContent.includes('private error'));
 checks.push({name:'malformed-and-expired-session-recovery',passed:true,detail:'Malformed status cannot enable generation; expired sessions receive a sign-in instruction and an actionable retry control without raw technical errors.'});
}
{
 const f=fixture(),pending=deferred();f.state.status=()=>pending.promise;f.mount();
 const before={text:f.get('smartQuota').textContent,disabled:f.get('smartSuggest').disabled,retry:f.get('smartStatusRetry').disabled};
 f.state.active=false;pending.resolve(available);await settle();
 assert.deepEqual({text:f.get('smartQuota').textContent,disabled:f.get('smartSuggest').disabled,retry:f.get('smartStatusRetry').disabled},before);
 await f.get('smartStatusRetry').onclick();assert.equal(f.requests.length,1);
 checks.push({name:'old-view-or-identity-does-not-change-ui',passed:true,detail:'A status response arriving after current() invalidates the view cannot mutate its controls or trigger another request.'});
}
{
 const f=fixture(),pending=deferred();f.mount();await settle();f.state.plan=()=>pending.promise;
 const attempt=f.get('smartSuggest').onclick();
 assert.equal(f.get('smartSuggest').disabled,true);assert.equal(f.get('smartStatusRetry').disabled,true);
 await f.get('smartSuggest').onclick();await f.get('smartStatusRetry').onclick();
 assert.equal(f.requests.filter(r=>r.url==='/ai/plan').length,1);
 assert.equal(f.requests.filter(r=>r.url==='/ai/status').length,1);
 pending.reject(Error('generation temporarily unavailable'));await attempt;await settle();
 assert.equal(f.get('smartSuggest').disabled,false);assert.equal(f.get('smartStatusRetry').disabled,false);
 assert.equal(f.requests.filter(r=>r.url==='/ai/status').length,2);
 checks.push({name:'generation-lifecycle-remains-guarded',passed:true,detail:'A manual generation cannot be duplicated by repeat clicks or status retries while active; the existing post-generation availability check restores controls.'});
}
{
 const f=fixture();
 f.state.plan=async input=>{
  assert.equal(input.count,5);
  assert.equal(input.activityCount,1);
  return sampleDraft;
 };
 f.mount();await settle();
 assert.match(f.state.markup,/<details class="panel smart-panel" open>/);
 assert.match(f.state.markup,/<details class="smart-options">/);
 const optionsPosition=f.state.markup.indexOf('<details class="smart-options">');
 assert(f.state.markup.indexOf('id="smartCount"')<optionsPosition);
 assert(f.state.markup.indexOf('id="smartActivityCount"')<optionsPosition);
 assert.equal(f.get('smartActivityCount').value,'0');
 f.get('smartActivityCount').value='1';
 await f.get('smartSuggest').onclick();await settle();
 assert.equal(f.get('title').value,'عنوان محفوظ');assert(f.questions[1].checked);
 assert.equal(f.ownerDocument.activeElement,f.get('smartReviewHeading'));
 assert(f.state.reviewMarkup.indexOf('id="applySmartDraft"')<f.state.reviewMarkup.indexOf('data-smart-question'));
 const apply=f.get('applySmartDraft'),before=f.requests.length;await apply.onclick();
 assert.equal(apply.textContent,'تأكيد استبدال الحقول');assert.equal(f.requests.length,before);
 await apply.onclick();
 assert.equal(f.get('title').value,'عنوان مقترح');assert.deepEqual(f.questions.map(x=>x.checked),[true,false]);assert.deepEqual(f.activities.map(x=>x.checked),[true,false]);assert.equal(f.activityModes.activity1.value,'quiz');
 assert.equal(f.get('className').value,'الشعبة أ');assert.equal(f.get('dueAt').value,'2026-11-23T12:30');assert.equal(f.get('students').value,'قائمة خاصة');
 assert.equal(f.get('smartApplyStatus').textContent,'تمت تعبئة العنوان. الأسئلة المحددة 1 · الأنشطة المحددة 1');
 assert.equal(f.requests.at(-1).url,'/ai/status');assert.equal(apply.disabled,true);
 checks.push({name:'verified-draft-fills-only-reviewed-fields',passed:true,detail:'The actual mount previews without editing. Existing fields require confirmation. A verified apply sets the title, bank questions and activities while keeping the group, date and roster.'});
}
{
 const f=fixture();f.state.plan=async()=>sampleDraft;f.mount();await settle();
 const pending=deferred();f.state.status=()=>pending.promise;
 const generating=f.get('smartSuggest').onclick();
 pending.resolve({...available,teacherId:'b'.repeat(32)});await generating;await settle();
 assert.equal(f.get('applySmartDraft'),undefined);assert.equal(f.get('title').value,'عنوان محفوظ');
 const g=fixture();g.state.plan=async()=>sampleDraft;g.mount();await settle();await g.get('smartSuggest').onclick();await settle();
 const apply=g.get('applySmartDraft');await apply.onclick();g.state.status=async()=>({available:false,unavailableReason:'subscription_required'});await apply.onclick();
 assert.equal(g.get('title').value,'عنوان محفوظ');assert(g.questions[1].checked);assert.equal(g.get('smartSuggest').disabled,true);
 checks.push({name:'draft-stays-bound-to-active-teacher',passed:true,detail:'Changing the active account during generation hides the result. A subscription expiring before apply preserves the original form without another generation.'});
}
{
 const f=fixture();f.state.plan=async()=>sampleDraft;f.mount();await settle();await f.get('smartSuggest').onclick();await settle();
 const apply=f.get('applySmartDraft');await apply.onclick();
 const pending=deferred();f.state.status=()=>pending.promise;
 const applying=apply.onclick();f.get('title').value='أحدث تحرير';pending.resolve(available);await applying;
 assert.equal(f.get('title').value,'أحدث تحرير');assert(f.questions[1].checked);assert.match(f.get('smartApplyStatus').textContent,/تغيّر النموذج/);
 assert.equal(apply.disabled,false);assert.equal(apply.textContent,'تعبئة التكليف من المسودة');
 checks.push({name:'newer-edits-survive-asynchronous-apply',passed:true,detail:'A manual edit while access is checked leaves the form unchanged and resets the draft confirmation.'});
}
{
 assert.throws(()=>patchSmartAssistantClient(patched),/already_patched/);
 assert.throws(()=>patchSmartAssistantClient(original.replace('const status=async()=>{','const changedStatus=async()=>{')),/status_changed/);
 assert.throws(()=>patchSmartAssistantClient(original.replace('const invalidate=()=>{','const changedInvalidate=()=>{')),/invalidate_changed/);
 checks.push({name:'guarded-source-integration',passed:true,detail:'Patched JavaScript parses, repeated application is rejected, and changed source anchors fail closed.'});
}
const result={scope:'simulated-browser using the actual pinned classroom-smart.js mount; no hosted identity or provider health acceptance',baseline:'public81 source / private version 13',passed:checks.every(c=>c.passed),count:checks.length,checks};
const output=process.argv[2]||'docs/quality/verification-20261109/ux-ai-recovery.json';
await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
