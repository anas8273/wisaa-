// No browser, HTTP server, or external calls. Execute the actual student's
// exam module and question collectors. Storage, responses and DOM are simulated.
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
const defaultBase=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../project');
const base=process.env.WISAA_ROOT||defaultBase;
const read=file=>readFileSync(base+'/cloudflare/published81/wisaa/'+file,'utf8');
const src=read('wisaa-client.js'),html=read('wisaa-pages.mjs');
const chunk=(from,to)=>{const a=src.indexOf(from),b=src.indexOf(to,a);assert.ok(a>0&&b>a);return src.slice(a,b)};
const block=chunk('  function createQuestionInput(', '  const LEARN_PENDING_KEY')+
  chunk('  // ---------- student exam (/wisaa/exam)', '  // ---------- family (/wisaa/family)');
const field=html.match(/<input id="exam-code"[^>]*>/)[0];
assert.doesNotMatch(field,/\svalue=/);
console.log(JSON.stringify({runtime:process.version,client:createHash('sha256').update(src).digest('hex'),codeHasInitialValueAttribute:false,browser:false,live:false}));
class El{
 constructor(tag,attributes={},...children){
  this.tag=tag;this.attrs=attributes;this.children=children.flat(Infinity).filter(Boolean);
  this.events={};this.classList={contains:()=>false,toggle(){}};
  this.style={};this.dataset={};
  this.disabled=false;this.checked=false;this.hidden=false;this.value=attributes.value??'';
  for(const [k,v] of Object.entries(attributes))if(k.startsWith('on'))this.events[k.slice(2)]=v;
 }
 addEventListener(k,fn){this.events[k]=fn}
 append(x){this.children.push(x)}
 getAttribute(k){return this.attrs[k]??null}
 setAttribute(k,v){this.attrs[k]=v}
 removeAttribute(k){delete this.attrs[k]}
 focus(){this.focused=true}
 scrollIntoView(){}
 querySelectorAll(){return []}
 querySelector(){return null}
 getBoundingClientRect(){return {height:0,top:0}}
}
const storage=()=>({m:new Map(),setItem(k,v){if(this.failed)throw Error('quota');this.m.set(k,String(v))},getItem(k){return this.m.get(k)??null},removeItem(k){this.m.delete(k)}});
const context=()=>({local:storage(),session:storage(),server:{answers:{},version:0},code:'TR4A2BC8'});
function page(f,{useCode=true,offline=false}={}){
 const ids=new Map(),win={},calls=[],timeouts=new Map();
 const h=(tag,attrs,...kids)=>{const el=new El(tag,attrs,...kids);if(attrs?.id)ids.set(attrs.id,el);return el};
 const $=k=>ids.get(k);
 for(const id of ['exam-code','exam-submit-btn','exam-student-name','exam-student-ref','exam-recovery-code','exam-join-card','exam-result','exam-title','exam-load-btn','exam-paper','exam-status','exam-sync-badge','exam-form-badge','exam-count-badge','exam-questions','exam-restricted-note'])h('div',{id});
 $('exam-paper').hidden=true;
 const form={formCode:'A',questionCount:10,totalPoints:10,items:Array.from({length:10},(_,i)=>({type:'mcq',questionId:'item'+i,slot:i+1,points:1,stem:'اختبار '+(i+1),options:['أ','ب','ج','د'].map((text,j)=>({id:'opt_'+(j+1),text}))}))};
 let connected=!offline;
 const env={h,$,page:'exam',Date,URLSearchParams,localStorage:f.local,sessionStorage:f.session,clearInterval(){},setInterval(){},
   setTimeout(fn,ms){timeouts.set(fn,ms);return fn},clearTimeout(fn){timeouts.delete(fn)},
   window:{addEventListener:(name,fn)=>{win[name]=fn},scrollTo(){},scrollY:0},
   document:{querySelectorAll:()=>[],querySelector:()=>null},location:{search:useCode?'?code='+f.code.toLowerCase():''},
   alertBox:msg=>msg,arNum:String,createListeningAudioControl:()=>null,mathFrag:x=>x,busy(){},requestAnimationFrame:fn=>fn(),matchMedia:()=>({matches:true}),
   show:(id,...children)=>{$(id).children=children.flat(Infinity).filter(Boolean)},fail:()=> 'offline',
   api:async(path,{body})=>{
     calls.push({path,probe:!!body.probe});
     if(!connected)return {ok:false,status:0};
     const [code,op]=path.split('/').slice(-2);
     assert.equal(code,f.code);
     if(op==='start'){
       if(body.probe&&!f.started)return {ok:true,data:{active:false}};
       f.started??=Date.now();
       return {ok:true,data:{shareCode:f.code,selectedForm:form,studentKey:'demo-owner',studentName:'تجربة',startedAt:f.started,endsAt:f.started+1800000,serverNow:Date.now(),draftVersion:f.server.version,lastDraft:{answers:structuredClone(f.server.answers)}}};
     }
     if(op==='draft'){
       assert.equal(body.expectedDraftVersion,f.server.version);
       f.server.answers=structuredClone(body.answers);f.server.version++;
       return {ok:true,data:{saved:true,draftVersion:f.server.version}};
     }
     throw Error('unexpected operation');
   }
 };
 runInNewContext(block,env);
 const options=i=>$('exam-q-'+i)?.children.at(-1).children.filter(c=>c.tag==='label').map(x=>x.children[0])||[];
 return {$,calls,
   async start(){if(!useCode)$('exam-code').value=f.code;$('exam-student-name').value='تجربة';await $('exam-load-btn').events.click({currentTarget:$('exam-load-btn')})},
   answer(i){const inp=options(i)[i%4];inp.checked=true;inp.events.change()},
   checked:()=>Array.from({length:10},(_,i)=>options(i).find(x=>x.checked)?.value??null),
   connect:()=>{connected=true;win.online()},
   async flush(){for(const fn of timeouts.keys()){timeouts.delete(fn);await fn()}},
 };
}
const settle=async()=>{await new Promise(r=>setImmediate(r))};
async function four({quota=false,code=true,synced=false}={}){
 const f=context(),p=page(f,{useCode:code});await settle();await p.start();
 for(let i=0;i<4;i++){if(quota&&i===3)f.session.failed=true;p.answer(i)}
 if(synced)await p.flush();
 return f;
}
const fourExpected=['opt_1','opt_2','opt_3','opt_4',null,null,null,null,null,null];
for(const synced of [false,true])test('typed answers survive reload with URL code, synced='+synced,async()=>{
 const f=await four({synced});if(synced){f.session=storage();f.local=storage()}
 const p=page(f);await settle();
 const input=p.$('exam-code'),restoreCount=p.checked().filter(Boolean).length;
 console.log(JSON.stringify({synced,loadedCodeAttribute:input.getAttribute('value'),propertyMatches:input.value===f.code,correctJoinCode:p.calls.at(0)?.path.endsWith('/'+f.code+'/start'),restoreCount,focusFifth:!!p.$('exam-q-4')?.focused}));
 assert.equal(input.getAttribute('value'),null);assert.equal(input.value,f.code);
 assert.deepEqual(p.checked(),fourExpected);assert.equal(p.$('exam-q-4').focused,true);assert.equal(p.$('exam-paper').hidden,false);
 await p.flush();
 assert.deepEqual(Object.values(f.server.answers),fourExpected);
 assert.equal(f.server.version,1);
});
test('manual entry with no URL code needs the code again before any restore',async()=>{
 const f=await four({code:false}),p=page(f,{useCode:false});await settle();
 assert.equal(p.calls.length,0);assert.equal(p.$('exam-code').value,'');assert.equal(p.$('exam-paper').hidden,true);
 await p.start();assert.deepEqual(p.checked(),fourExpected);
});
test('fully offline reload does not restore until start is retried',async()=>{
 const f=await four(),p=page(f,{offline:true});await settle();p.connect();await settle();
 assert.equal(p.$('exam-paper').hidden,true);assert.equal(p.calls.length,1);
 await p.start();assert.deepEqual(p.checked(),fourExpected);
});
test('newer local fourth answer survives a single storage write failure',async()=>{
 const f=await four({quota:true});f.session.failed=false;
 const before=JSON.parse([...f.local.m.values()][0]);
 assert.equal(before.answers.item3,'opt_4');
 const p=page(f);await settle();
 const after=JSON.parse([...f.local.m.values()][0]);
 console.log(JSON.stringify({sessionWriteFailureAt:4,before: Object.values(before.answers).filter(Boolean).length,restored:p.checked().filter(Boolean).length,after:Object.values(after.answers).filter(Boolean).length}));
 assert.deepEqual(p.checked(),fourExpected);
 assert.equal(after.answers.item3,'opt_4');
});
test('save keeps last good session snapshot if both writes failed and warns',async()=>{
 const f=context(),p=page(f);await settle();await p.start();
 for(let i=0;i<3;i++)p.answer(i);
 f.session.failed=f.local.failed=true;
 p.answer(3);
 assert.equal(p.$('exam-sync-badge').dataset.syncState,'unsaved');
 f.session.failed=f.local.failed=false;
 const recovered=page(f);await settle();
 assert.deepEqual(recovered.checked().slice(0,4),['opt_1','opt_2','opt_3',null]);
});
test('session copy remains usable on local storage quota failure',async()=>{
 const f=context(),p=page(f);await settle();await p.start();
 for(let i=0;i<3;i++)p.answer(i);
 f.local.failed=true;p.answer(3);f.local.failed=false;
 const recovered=page(f);await settle();assert.deepEqual(recovered.checked(),fourExpected);
});

// Backend F06 integration checks against actual wisaa-assessments.mjs + SQLite D1:
// offline drop after Q4 -> reload -> Q1..Q4 restored -> Q5..Q10 -> double submit (1 row) ->
// exact 10/10, 8/10, 0/10 scoring with ungraded identity fields excluded + same-name clientToken isolation.
test('F06 backend: offline drop at Q4, double-submit idempotency, 10/10 8/10 0/10 scoring, identity exclusion, and same-name clientToken isolation',async()=>{
 const modUrl=new URL('../project/cloudflare/published81/wisaa/wisaa-assessments.mjs',import.meta.url);
 const {startAssessmentSession,saveAssessmentDraft,submitAssessmentAttempt}=await import(modUrl);
 const conn=new DatabaseSync(':memory:');
 conn.exec(`
  CREATE TABLE wisaa_saved_assessments (
   id TEXT PRIMARY KEY, scope_id TEXT NOT NULL, owner_id TEXT NOT NULL, title TEXT NOT NULL,
   track_id TEXT NOT NULL, share_code TEXT NOT NULL, policy_json TEXT NOT NULL,
   forms_json TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL,
   created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE TABLE wisaa_assessment_submissions (
   id TEXT PRIMARY KEY, assessment_id TEXT NOT NULL, scope_id TEXT NOT NULL,
   student_name TEXT NOT NULL, student_ref TEXT, form_code TEXT NOT NULL,
   answers_json TEXT NOT NULL, earned REAL, max_points REAL, pending_manual INTEGER DEFAULT 0,
   submitted_at INTEGER NOT NULL
  );
 `);
 const db={
  prepare(sql){
   const st=conn.prepare(sql);
   const exec=(...args)=>{
    const readAll=()=>st.all(...args).map(r=>({...r}));
    return {
     first:async()=>readAll()[0]||null,
     all:async()=>({results:readAll()}),
     run:async()=>st.columns().length?{results:readAll()}:{meta:st.run(...args)},
    };
   };
   return {...exec(),bind:(...args)=>exec(...args)};
  },
  async batch(stmts){
   conn.exec('BEGIN IMMEDIATE');
   try{const out=[];for(const s of stmts)out.push(await s.run());conn.exec('COMMIT');return out;}
   catch(e){conn.exec('ROLLBACK');throw e;}
  },
 };
 const T0=1_800_000_000_000;
 const items=[
  {slot:1,questionId:'id_name',type:'short_answer',stem:'اسم الطالب الكامل',points:0,identity:true,ungraded:true},
  {slot:2,questionId:'id_class',type:'short_answer',stem:'الصف والشعبة',points:0,identity:true,ungraded:true},
  ...Array.from({length:10},(_,i)=>({
   slot:i+3,questionId:'q'+(i+1),type:'mcq',stem:'السؤال '+(i+1),points:1,
   options:[{id:'a',text:'أ'},{id:'b',text:'ب'},{id:'c',text:'ج'},{id:'d',text:'د'}],
   answerKey:['a','b','c','d'][i%4],
  })),
 ];
 const forms={durationMinutes:30,forms:[{formId:'fA',formCode:'أ',items}]};
 const policy={durationMinutes:30,restricted:false,allowRepeats:false,revealScoreOnSubmit:true,revealKeyAfterSubmit:false};
 conn.prepare('INSERT INTO wisaa_saved_assessments VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
  .run('as-f06','school:1','teacher:1','اختبار F06','science','F06CODE1',JSON.stringify(policy),JSON.stringify(forms),1,'assigned',T0,T0);

 // Student A ("أحمد محمد") starts with clientToken A, saves Q1-Q3, loses network on Q4, reloads, restores + completes Q4-Q10, submits TWICE -> 10/10 single attempt!
 const sA=await startAssessmentSession(db,'F06CODE1',{studentName:'أحمد محمد',clientToken:'device-student-A-001'},T0);
 assert.equal(sA.offlineResumable,true);
 assert.equal(sA.paperCacheVersion,1);
 const tokA=sA._sessionToken;
 const d1=await saveAssessmentDraft(db,'F06CODE1',{studentName:'أحمد محمد',answers:{id_name:'أحمد محمد',id_class:'خامس أ',q1:'a',q2:'b',q3:'c'},expectedDraftVersion:0},T0+5000,{sessionToken:tokA});
 assert.equal(d1.saved,true);
 // Simulate reload recovery with cookie tokA (without even resending clientToken)
 const reloadA=await startAssessmentSession(db,'F06CODE1',{studentName:'أحمد محمد'},T0+10000,{sessionToken:tokA});
 assert.equal(reloadA.reloaded,true);
 assert.equal(reloadA.studentKey,sA.studentKey);
 assert.equal(reloadA.lastDraft.answers.q3,'c');
 // Replay unacknowledged Q4 + complete Q5..Q10 for 10/10
 const allRight={id_name:'أحمد محمد',id_class:'خامس أ'};
 for(let i=0;i<10;i++)allRight['q'+(i+1)]=['a','b','c','d'][i%4];
 const subA1=await submitAssessmentAttempt(db,'F06CODE1',{studentName:'أحمد محمد',answers:allRight,clientSubmissionId:'sub-f06-A-001'},T0+20000,{sessionToken:tokA});
 const subA2=await submitAssessmentAttempt(db,'F06CODE1',{studentName:'أحمد محمد',answers:allRight,clientSubmissionId:'sub-f06-A-001'},T0+21000,{sessionToken:tokA});
 const subA3=await submitAssessmentAttempt(db,'F06CODE1',{studentName:'أحمد محمد',answers:allRight},T0+22000,{sessionToken:tokA});
 assert.equal(Boolean(subA1.replayed),false);
 assert.equal(subA2.replayed,true);assert.equal(subA2.submissionId,subA1.submissionId);
 assert.equal(subA3.replayed,true);assert.equal(subA3.submissionId,subA1.submissionId);
 assert.equal(subA1.earned,10);assert.equal(subA1.maxPoints,10);assert.equal(subA1.autoItemCount,10);assert.equal(subA1.pendingManualCount,0);

 // Same-name Student B ("أحمد محمد") with distinct clientToken B -> ZERO collision, scores 8/10!
 const sB=await startAssessmentSession(db,'F06CODE1',{studentName:'أحمد محمد',clientToken:'device-student-B-002'},T0+30000);
 assert.notEqual(sB.studentKey,sA.studentKey);
 const eightRight={...allRight,q9:'d',q10:'a'}; // wrong on q9 (a) and q10 (b)
 const subB=await submitAssessmentAttempt(db,'F06CODE1',{studentName:'أحمد محمد',answers:eightRight,clientSubmissionId:'sub-f06-B-002'},T0+35000,{sessionToken:sB._sessionToken});
 assert.equal(subB.earned,8);assert.equal(subB.maxPoints,10);assert.equal(subB.pendingManualCount,0);

 // Student C scores 0/10 with identity fields filled!
 const sC=await startAssessmentSession(db,'F06CODE1',{studentName:'سارة علي',clientToken:'device-student-C-003'},T0+40000);
 const allWrong={id_name:'سارة علي',id_class:'خامس ب'};
 for(let i=0;i<10;i++)allWrong['q'+(i+1)]=['b','c','d','a'][i%4];
 const subC=await submitAssessmentAttempt(db,'F06CODE1',{studentName:'سارة علي',answers:allWrong,clientSubmissionId:'sub-f06-C-003'},T0+45000,{sessionToken:sC._sessionToken});
 assert.equal(subC.earned,0);assert.equal(subC.maxPoints,10);assert.equal(subC.pendingManualCount,0);

 // Attacker passing Student A's clientToken WITHOUT cookie A MUST be rejected (401)!
 await assert.rejects(()=>startAssessmentSession(db,'F06CODE1',{studentName:'أحمد محمد',clientToken:'device-student-A-001'},T0+50000),e=>e.status===401);

 // Strictly 3 submissions total (A once, B once, C once) despite A submitting 3 times!
 const totalRows=conn.prepare('SELECT COUNT(*) AS n FROM wisaa_assessment_submissions').get().n;
 assert.equal(totalRows,3);
 conn.close();
 console.log(JSON.stringify({f06BackendVerified:true,scores:{A:'10/10',B:'8/10',C:'0/10'},identityFieldsExcluded:true,sameNameIsolated:true,doubleSubmitRows:3}));
});
