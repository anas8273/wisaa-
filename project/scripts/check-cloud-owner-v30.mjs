// Offline boundary tests. Microsoft, the relay and its login session are simulated.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cloudQuiz} from '../worker/cloud-quiz23.mjs';
import {cloud23,prepareMs25} from '../cloudflare/published81/wisaa/google-draft.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
const origin='https://review.invalid',route='/api/wisaa/teacher/cloud-quiz';
const actor={teacherId:'t1',scopeId:'school1'},job={...actor,sourceId:'A'.repeat(32)};
const src='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const trial={
  title:'تدريب في الرياضيات',includeKey:true,teacherTools35:true,reviewed:true,
  questions:[
    {stem:'أي عدد زوجي؟',type:'mcq',points:1,answerKey:'opt_1',options:['٤','٥'],media:{type:'image',src,alt:'PRIVATE_ALT'}},
    {stem:'أوجد حاصل جمع ٣ و٥',type:'numeric',points:2,answerKey:'8'},
    {stem:'اشرح الحل',type:'essay',points:1},
    {stem:'حدد الأعداد الزوجية',type:'multi_select',scoringMode:'exact',points:2,answerKey:['opt_1','opt_3'],options:['٢','٣','٤']}
  ]
};
const draft=await prepareMs25(trial);
draft.createTemplate=false;
const submit={op:'submit',...job,reviewed:true,draft},lookup={op:'status',...job};
const loginUrl='https://live.browser.run/session?ref=PRIVATE_LOGIN';
const editUrl='https://forms.cloud.microsoft/Pages/DesignPageV2.aspx?id=PRIVATE_FORM&subpage=design';
function harness(){
  const h={
    uid:'owner',actor:{...actor},csrf:'local',calls:[],state:{ready:true,bound:true},
    env:{WISAA_RUNNER_OWNER_ID:'owner',WISAA_RUNNER_ORIGIN:'https://relay.invalid',WISAA_RUNNER_TOKEN:'x'.repeat(40)},
    onConnect:()=>Response.json({loginUrl}),
    onJob:id=>Response.json({id,status:'ready',editUrl,loginUrl,privateExtra:'PRIVATE_EXTRA'})
  };
  const internal=async path=>Response.json(path==='/review-context'?{csrf:h.csrf}:h.actor);
  const transport=async(url,opts)=>{
    const {origin:target,pathname:path}=new URL(url);
    assert.equal(target,h.env.WISAA_RUNNER_ORIGIN);
    assert.equal(opts.headers['X-Wisaa-Owner'],sha(h.env.WISAA_RUNNER_OWNER_ID));
    assert.equal(opts.redirect,'error');
    h.calls.push({path,body:opts.body});
    if(path==='/ready'){h.beforeReady?.();return Response.json(h.state)}
    if(path==='/connect')return h.onConnect();
    const id=path==='/jobs'?JSON.parse(opts.body).id:path.split('/').pop();
    return h.onJob(id,path);
  };
  h.send=async(payload,headers={})=>{
    const req=new Request(origin+route,{method:'POST',headers:{Origin:origin,'X-CSRF-Token':'local','Content-Type':'application/json',...headers},body:JSON.stringify(payload)});
    const r=await cloudQuiz(req,h.env,{uid:h.uid},internal,transport);
    assert.match(r.headers.get('cache-control'),/no-store/);
    const data=await r.json();
    if(!r.ok)assert.doesNotMatch(JSON.stringify(data),/PRIVATE_|live\.browser\.run|forms\.cloud\.microsoft|x{20}/);
    return {ok:r.ok,status:r.status,data};
  };
  return h;
}
test('no provider, wrong owner, scope, CSRF and origin all stop before transport',async()=>{
  const h=harness();
  assert.equal((await h.send(submit,{Origin:'https://other.invalid'})).status,403);
  assert.equal((await h.send(submit,{'X-CSRF-Token':'changed'})).status,403);
  assert.equal((await h.send({...submit,scopeId:'school2'})).status,403);
  h.uid='other';
  assert.equal((await h.send(submit)).status,503);
  h.uid='owner';delete h.env.WISAA_RUNNER_TOKEN;
  assert.deepEqual((await h.send({op:'ready'})).data,{ready:false});
  assert.equal((await h.send(submit)).status,503);
  assert.equal(h.calls.length,0);
});
test('setup is offered only if enabled, requested by the owner and available',async()=>{
  const h=harness();h.state={bound:false,ready:false,setup:true};
  assert.deepEqual((await h.send({op:'ready'})).data,{ready:false});
  assert.equal((await h.send({op:'connect'})).status,403);
  h.env.WISAA_RUNNER_CONNECT='1';
  assert.deepEqual((await h.send({op:'ready'})).data,{ready:false,setup:true});
  assert.deepEqual((await h.send({op:'connect'})).data,{loginUrl});
  h.state={bound:true,ready:true,locked:true,setup:true};
  assert.deepEqual((await h.send({op:'ready'})).data,{ready:false,locked:true});
  assert.equal((await h.send({op:'connect'})).status,409);
  assert.deepEqual(h.calls.filter(c=>c.path==='/connect').map(c=>c.body),['{}']);
});
test('bounded login destination and fresh account at delivery',async()=>{
  const h=harness();h.env.WISAA_RUNNER_CONNECT='1';h.state={bound:false,ready:false,setup:true};
  for(const url of ['blob:https://live.browser.run/private','https://live.browser.run.bad.test/','https://user@live.browser.run/',null,['https://live.browser.run/s']]){
    h.onConnect=()=>Response.json({loginUrl:url});
    assert.equal((await h.send({op:'connect'})).status,502);
  }
  h.onConnect=()=>{h.actor.scopeId='school2';return Response.json({loginUrl})};
  assert.equal((await h.send({op:'connect'})).status,403);
});
test('mixed reviewed exam delivers one projected image, no source metadata, stable receipt',async()=>{
  const h=harness();
  const expected=sha(JSON.stringify([h.uid,actor.teacherId,actor.scopeId,job.sourceId]));
  const a=await h.send(submit),b=await h.send(lookup);
  assert.deepEqual(a.data,{status:'ready',editUrl});assert.deepEqual(a,b);
  const writes=h.calls.filter(c=>c.body);
  assert.equal(writes.length,1);
  assert.deepEqual(JSON.parse(writes[0].body),{id:expected,sourceId:job.sourceId,draft});
  assert.equal(draft.questions[0].image,src);
  assert.doesNotMatch(writes[0].body,/PRIVATE_ALT|school1|teacherId/);
  assert.equal(h.calls.at(-1).path,'/jobs/'+expected);
});
test('private raw files, out-of-range keys, broken media and inconsistent grades rejected at gateway',async()=>{
  const h=harness();const q=draft.questions[0];
  const one=change=>({...draft,questions:[{...q,...change},...draft.questions.slice(1)]});
  for(const d of [{...draft,attachment:'PRIVATE_FILE'},{...draft,totalPoints:80},{...draft,liveVerified:true},{...draft,createTemplate:true},
    one({sourceFile:'PRIVATE_NAME'}),one({points:0}),one({image:'https://bad.invalid/a.jpg'}),one({image:'data:image/jpeg;base64,AAAA'}),one({key:2}),one({options:['١','١']})]){
    assert.equal((await h.send({...submit,draft:d})).status,422);
  }
  assert.equal(h.calls.length,0);
});
test('English profile is legitimate but file URIs cannot transit in a field',async()=>{
  const h=harness();
  const sendTitle=title=>h.send({...submit,draft:{...draft,questions:[{...draft.questions[0],title},...draft.questions.slice(1)]}});
  assert.equal((await sendTitle('Read the profile: Which word is plural?')).status,200);
  for(const s of ['file:///private/sample','file:private','(FILE:private)','abcfile:/private','abcfile:\\private','رابطfile:private']){
    assert.equal((await sendTitle(s)).status,422);
  }
  assert.equal(h.calls.filter(c=>c.body).length,1);
});
test('bound lock permits a status check for the original job but no new submit or connect',async()=>{
  const h=harness();h.state.locked=true;
  h.onJob=id=>Response.json({id,status:'failed',editUrl});
  assert.equal((await h.send(submit)).status,503);
  assert.deepEqual((await h.send(lookup)).data,{status:'failed'});
  h.state.bound=false;
  assert.equal((await h.send(lookup)).status,503);
  assert.equal(h.calls.filter(c=>c.path.startsWith('/jobs')).length,1);
});
test('identity change during readiness stops upload and during status blocks owner URL',async()=>{
  const h=harness();h.beforeReady=()=>{h.actor.scopeId='school2'};
  assert.equal((await h.send(submit)).status,403);
  assert.equal(h.calls.filter(c=>c.body).length,0);
  h.beforeReady=null;h.actor={...actor};
  h.onJob=id=>{h.csrf='expired';return Response.json({id,status:'ready',editUrl})};
  assert.equal((await h.send(lookup)).status,403);
});
test('malformed owner link, unverified receipt and mismatched job are rejected without raw URLs',async()=>{
  const h=harness();
  for(const change of [{editUrl:[editUrl]},{editUrl:'blob:'+editUrl},{editUrl:editUrl+'&id=wrong'},{editUrl:editUrl+'&token=PRIVATE'},{editUrl:null},{id:'wrong'},{verified:false}]){
    h.onJob=id=>Response.json({id,status:'ready',editUrl,...change});
    assert.equal((await h.send(lookup)).status,502);
  }
});
test('lost receipt uses client reconciliation without a second submit, even if writes locked',async()=>{
  const h=harness();let committed;
  h.onJob=(id,path)=>{
    if(path==='/jobs'){committed=id;h.state.locked=true;throw Error('PRIVATE_CONNECTION_ERROR')}
    assert.equal(id,committed);return Response.json({id,status:'ready',editUrl});
  };
  const dev=cloud23(async(path,body)=>{assert.equal(path,route);return h.send(body)},actor.teacherId,actor.scopeId);
  let source;
  await assert.rejects(dev.remote(draft,()=>true,()=>{}),e=>{source=e.sourceId;return e.uncertainSubmit===true});
  assert.deepEqual(await dev.reconcile(source,()=>true,()=>{}),{id:source,status:'ready',editUrl});
  assert.equal(h.calls.filter(c=>c.path==='/jobs').length,1);
});
