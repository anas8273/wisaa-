// Wave 2 Comprehensive Simulated Verification Suite for F01..F07 & M05.
// All provider calls and browser contexts are strictly isolated in-memory mocks;
// no live Microsoft/Google accounts, sockets, or production bindings are touched.
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {deflateSync,crc32} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import relay,{Trial} from './relay.mjs';
import {script} from './engine.mjs';
import {validateSheet} from './sheet.mjs';
import {cloudQuiz,cloudCapability} from '../../project/worker/cloud-quiz23.mjs';
import {googleRoute,googlePayload,formsCapabilityReport} from '../../project/cloudflare/published81/wisaa/google-executable.mjs';
import {prepareMs25,ms25SourceId,cloud23,illustratedGoogle17} from '../../project/cloudflare/published81/wisaa/google-draft.mjs';
import {validateThreeLinkSeparation,validateEnglishVariantIntegrity} from '../../project/cloudflare/published81/wisaa/wisaa-forms-bridge.mjs';

const sha256=s=>createHash('sha256').update(s).digest('hex');
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
function pngChunk(k,v){const a=Buffer.concat([Buffer.from(k),v]);return Buffer.concat([u32(v.length),a,u32(crc32(a))]);}
function makePng(seed,w=32,h=24){
  const raw=Buffer.alloc((w*3+1)*h);
  for(let y=0;y<h;y++){
    raw[y*(w*3+1)]=0;
    for(let x=0;x<w;x++){
      const o=y*(w*3+1)+1+x*3;
      raw[o]=(seed*37+x*7)%256;
      raw[o+1]=(seed*53+y*11)%256;
      raw[o+2]=(seed*71+x+y)%256;
    }
  }
  const buf=Buffer.concat([
    Buffer.from('89504e470d0a1a0a','hex'),
    pngChunk('IHDR',Buffer.concat([u32(w),u32(h),Buffer.from([8,2,0,0,0])])),
    pngChunk('IDAT',deflateSync(raw)),
    pngChunk('IEND',Buffer.alloc(0)),
  ]);
  return {dataUrl:'data:image/png;base64,'+buf.toString('base64'),b64:buf.toString('base64'),w,h,buf};
}
function makeD1(){
  const conn=new DatabaseSync(':memory:');
  const db={
    conn,
    prepare(sql){
      const st=conn.prepare(sql);
      const exec=(...args)=>{
        const all=()=>st.all(...args).map(r=>({...r}));
        return {
          first:async()=>all()[0]||null,
          all:async()=>({results:all()}),
          run:async()=>st.columns().length?{results:all()}:{meta:st.run(...args)},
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
  return db;
}

// ---------------------------------------------------------------------------
// 1. Google Forms REST API v1: Quiz + Question Images + Choice Images + Repeated
//    Images + unpublished=true + D1 Idempotency + D1 Persistent Revocation + F07
// ---------------------------------------------------------------------------
test('F04/F05/F07: Google Forms REST API v1 with question+choice+repeated images, D1 idempotency, D1 persistent revocation & copy/revoke',async()=>{
  const db=makeD1();
  const actor={role:'teacher',teacherId:'teacher-g1',scopeId:'school:Riyadh1',account:{sessionHash:'sess-1'},email:'teacher1@school.invalid'};
  const env={
    DB:db,
    WISAA_GOOGLE_ORIGIN:'https://wisaa.example.test',
    WISAA_GOOGLE_CLIENT:'client123.apps.googleusercontent.com',
    WISAA_GOOGLE_SECRET:'fixture-secret',
    WISAA_GOOGLE_REST_API:'1',
    WISAA_GOOGLE_COOKIE_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url'),
  };
  const p1=makePng(1,40,30), p2=makePng(2,44,30), p3=makePng(3,48,30), p4=makePng(4,52,30);
  const formsStore=new Map(), driveFiles=new Map(), perms=new Map();
  let createCalls=0, batchCalls=0, driveUploads=0, dropAfterCreate=false;
  const origFetch=globalThis.fetch;
  globalThis.fetch=async(url,init={})=>{
    const u=new URL(url);
    if(u.hostname==='oauth2.googleapis.com'&&u.pathname==='/token'){
      return Response.json({access_token:'tok-rest-v1-secret',expires_in:1800,scope:'openid email https://www.googleapis.com/auth/drive.file'});
    }
    if(u.hostname==='oauth2.googleapis.com'&&u.pathname==='/revoke')return new Response(null,{status:200});
    if(u.hostname==='openidconnect.googleapis.com')return Response.json({email_verified:true,email:actor.email});
    if(u.hostname==='www.googleapis.com'&&u.pathname==='/upload/drive/v3/files'){
      driveUploads++;
      const fid='drv_file_000000000000'+driveUploads;
      driveFiles.set(fid,{id:fid,webContentLink:'https://drive.google.com/uc?id='+fid+'&export=download'});
      return Response.json(driveFiles.get(fid));
    }
    if(u.hostname==='www.googleapis.com'&&/^\/drive\/v3\/files\/([^/]+)\/permissions$/.test(u.pathname)&&init.method==='POST'){
      const fid=u.pathname.split('/')[4], body=JSON.parse(init.body);
      const pid='perm_0001';
      perms.set(fid+':'+pid,body);
      return Response.json({id:pid,role:body.role,type:body.type});
    }
    if(u.hostname==='www.googleapis.com'&&/^\/drive\/v3\/files\/([^/]+)\/permissions\/([^/]+)$/.test(u.pathname)&&init.method==='DELETE'){
      const parts=u.pathname.split('/');
      perms.delete(parts[4]+':'+parts[6]);
      return new Response(null,{status:204});
    }
    if(u.hostname==='forms.googleapis.com'&&u.pathname==='/v1/forms'&&init.method==='POST'){
      assert.equal(u.searchParams.get('unpublished'),'true');
      createCalls++;
      const body=JSON.parse(init.body);
      const fid='gform_rest_000000000'+createCalls;
      formsStore.set(fid,{formId:fid,info:{title:body.info.title,description:''},settings:{quizSettings:{isQuiz:false}},publishSettings:{publishState:{isPublished:false,isAcceptingResponses:false}},responderUri:'https://docs.google.com/forms/d/e/resp_'+fid+'/viewform',items:[]});
      return Response.json({formId:fid,info:body.info});
    }
    const batchM=u.pathname.match(/^\/v1\/forms\/([^:]+):batchUpdate$/);
    if(u.hostname==='forms.googleapis.com'&&batchM){
      batchCalls++;
      if(dropAfterCreate){dropAfterCreate=false;throw new Error('simulated network drop after forms.create');}
      const f=formsStore.get(batchM[1]);
      const {requests}=JSON.parse(init.body);
      for(const r of requests){
        if(r.updateSettings?.settings?.quizSettings)f.settings.quizSettings=r.updateSettings.settings.quizSettings;
        if(r.updateFormInfo?.info?.description!==undefined)f.info.description=r.updateFormInfo.info.description;
        if(r.createItem){
          const item=structuredClone(r.createItem.item);
          if(item.questionItem?.image?.sourceUri)item.questionItem.image.contentUri=item.questionItem.image.sourceUri;
          if(item.questionItem?.question?.choiceQuestion?.options){
            for(const o of item.questionItem.question.choiceQuestion.options){
              if(o.image?.sourceUri)o.image.contentUri=o.image.sourceUri;
            }
          }
          f.items.splice(r.createItem.location.index,0,item);
        }
      }
      return Response.json({replies:requests.map(()=>({}))});
    }
    const pubM=u.pathname.match(/^\/v1\/forms\/([^:]+):setPublishSettings$/);
    if(u.hostname==='forms.googleapis.com'&&pubM){
      const f=formsStore.get(pubM[1]);
      f.publishSettings=JSON.parse(init.body).publishSettings;
      return Response.json(f.publishSettings);
    }
    const getM=u.pathname.match(/^\/v1\/forms\/([^/]+)$/);
    if(u.hostname==='forms.googleapis.com'&&getM&&init.method==='GET'){
      return Response.json(formsStore.get(getM[1]));
    }
    throw new Error('Unexpected fetch: '+url);
  };
  try{
    let cookie='';
    const invoke=(op,body,method='POST')=>googleRoute(new Request('https://wisaa.example.test/api/wisaa/forms/google/'+op,{
      method,headers:{...(cookie?{cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},
      ...(body?{body:JSON.stringify(body)}:{}),
    }),env,actor);
    const cap=await (await invoke('capability',null,'GET')).json();
    assert.equal(cap.channels.googleForms.mode,'forms_rest_v1');
    assert.equal(cap.channels.googleForms.supportsImages,true);
    assert.equal(cap.channels.googleForms.supportsChoiceImages,true);
    assert.equal(cap.channels.googleForms.zeroCodePaste,true);
    assert.equal(cap.channels.googleForms.scope,'https://www.googleapis.com/auth/drive.file');

    const connRes=await invoke('connect',{});
    cookie=connRes.headers.get('Set-Cookie').split(';')[0];
    const authUrl=new URL((await connRes.json()).url);
    assert.equal(authUrl.searchParams.get('scope'),'openid email https://www.googleapis.com/auth/drive.file');
    const cbRes=await invoke('callback?state='+authUrl.searchParams.get('state')+'&code=ok',null,'GET');
    assert.equal(cbRes.status,200);
    cookie=cbRes.headers.get('Set-Cookie').split(';')[0];

    // 5-image quiz: Q1 has stem image p1, Q2 has 4 choice images [p2,p3,p4,p2(repeated!)], Q3 repeats p1!
    // Total 6 image slots using only 4 unique PNGs -> Drive uploads MUST deduplicate to 4!
    const payload={
      examId:'exam-g-5img',title:'اختبار علوم Google REST v1',description:'الصف الخامس',points:4,approved:true,
      questions:[
        {title:'س١: ما الشكل في الصورة؟',options:['دائرة','مربع','مثلث','مستطيل'],key:0,points:1,png:p1.b64},
        {title:'س٢: أي البدائل المصورة صحيح؟',options:['أ','ب','ج','د'],key:2,points:2,optionImages:[p2.b64,p3.b64,p4.b64,p2.b64]},
        {title:'س٣: سؤال آخر بنفس الشكل المرجعي',options:['نعم','لا'],key:0,points:1,png:p1.b64},
      ],
    };
    // Simulate network drop AFTER forms.create persisted provider_form_id in D1!
    dropAfterCreate=true;
    await assert.rejects(()=>invoke('create',payload),e=>e.status===409);
    assert.equal(createCalls,1,'Form was created once and persisted before batchUpdate failed');

    // Retry MUST reuse the persisted provider_form_id without creating a second Google Form!
    const res1=await (await invoke('create',payload)).json();
    assert.equal(createCalls,1,'ZERO duplicate Google Forms after network drop!');
    assert.equal(driveUploads,4,'6 image slots deduplicated to 4 unique Drive uploads');
    assert.equal(res1.unpublished,true);
    assert.equal(res1.acceptingResponses,false);
    assert.equal(res1.images,2);
    assert.equal(res1.choiceImages,4);
    assert.equal(res1.identityFields,2);
    assert.equal(res1.points,4);
    assert.equal(res1.transport,'forms_rest_v1');

    // Double-tap / retry returns durable D1 verified receipt with ZERO additional API calls!
    const batchBefore=batchCalls;
    const res2=await (await invoke('create',payload)).json();
    assert.equal(res2.reused,true);
    assert.equal(res2.formId,res1.formId);
    assert.equal(createCalls,1);
    assert.equal(batchCalls,batchBefore);

    // Durable server receipt recovery via GET /jobs (survives tab close)
    const jobs=await (await invoke('jobs?examId=exam-g-5img',null,'GET')).json();
    assert.equal(jobs.jobs.length,1);
    assert.equal(jobs.jobs[0].formId,res1.formId);

    // F07: Refuse unrestricted anyone link in restricted tenant; allow scoped teacher copy + revoke
    await assert.rejects(()=>invoke('share-copy',{formId:res1.formId,anyone:true,restrictedTenant:true}),e=>e.status===403);
    const shared=await (await invoke('share-copy',{formId:res1.formId,targetEmail:'colleague@school.invalid',restrictedTenant:true})).json();
    assert.equal(shared.editAccessGranted,false);
    assert.equal(shared.independentCopyRequired,true);
    const linkCheck=validateThreeLinkSeparation({ownerEditUrl:res1.editUrl,teacherDuplicateUrl:shared.duplicateUrl,studentResponseUrl:res1.respondentUrl});
    assert.equal(linkCheck.valid,true);assert.equal(linkCheck.distinctCount,3);
    const revoked=await (await invoke('revoke-copy',{formId:res1.formId,permissionId:shared.permissionId})).json();
    assert.equal(revoked.revoked,true);assert.equal(revoked.existingCopiesPreserved,true);
    assert.equal(perms.size,0);

    // Disconnect persists revocation in D1 wisaa_forms_revoked_grants -> survives Worker restart!
    const oldCookie=cookie;
    const disc=await (await invoke('disconnect',{})).json();
    assert.equal(disc.revokedPersisted,true);
    const revRow=db.conn.prepare('SELECT COUNT(*) AS n FROM wisaa_forms_revoked_grants').get().n;
    assert.equal(revRow,1);
    // Replay old cookie -> MUST be rejected 403!
    cookie=oldCookie;
    await assert.rejects(()=>invoke('create',payload),e=>e.status===403);
  }finally{globalThis.fetch=origFetch;db.conn.close();}
});

// ---------------------------------------------------------------------------
// 2. Fixed Wisaa-Google-Executable.gs supports legitimately repeated images
//    while still rejecting swapped/corrupt images
// ---------------------------------------------------------------------------
test('Legacy Wisaa-Google-Executable.gs permits repeated images across two distinct questions',async()=>{
  const gs=readFileSync(new URL('../../project/scripts/Wisaa-Google-Executable.gs',import.meta.url),'utf8');
  const p1=makePng(9,32,32);
  const store=new Map(), forms=[];
  const ctx=vm.createContext({
    Utilities:{base64Decode:s=>Buffer.from(s,'base64'),base64Encode:b=>Buffer.from(b).toString('base64'),newBlob:(b,_m,n)=>({name:n,getBytes:()=>b})},
    LockService:{getUserLock:()=>({tryLock:()=>true,releaseLock(){}})},
    PropertiesService:{getUserProperties:()=>({getProperty:k=>store.get(k),setProperty:(k,v)=>store.set(k,v)})},
    FormApp:{
      create(title,pub){
        assert.equal(pub,false);
        const f={title,pub,acc:false,shuf:true,quiz:false,items:[],getId:()=>'gs_repeat_123456789',supportsAdvancedResponderPermissions:()=>true,setPublished(v){this.pub=v},isPublished(){return this.pub},setAcceptingResponses(v){this.acc=v},isAcceptingResponses(){return this.acc},setIsQuiz(v){this.quiz=v},isQuiz(){return this.quiz},setShuffleQuestions(v){this.shuf=v},getShuffleQuestions(){return this.shuf},getTitle(){return this.title},setDescription(v){this.desc=v},getDescription(){return this.desc},getItems(){return this.items},
          addTextItem(){const r={asTextItem(){return this},setTitle(v){this.t=v;return this},getTitle(){return this.t},setRequired(v){this.req=v;return this},isRequired(){return this.req},setPoints(v){this.p=v;return this},getPoints(){return this.p}};this.items.push(r);return r;},
          addImageItem(){const r={idx:this.items.length,setImage(im){this.im=im},getImage(){return this.im},setTitle(v){this.t=v},getTitle(){return this.t},getIndex(){return this.idx},asImageItem(){return this}};this.items.push(r);return r;},
          addMultipleChoiceItem(){const r={idx:this.items.length,setTitle(v){this.t=v},getTitle(){return this.t},createChoice:(val,cor)=>({getValue:()=>val,isCorrectAnswer:()=>cor}),setChoices(v){this.o=v},getChoices(){return this.o},setPoints(v){this.p=v},getPoints(){return this.p},setRequired(v){this.req=v},isRequired(){return this.req},getIndex(){return this.idx},asMultipleChoiceItem(){return this},hasOtherOption:()=>false};this.items.push(r);return r;},
        };
        forms.push(f);return f;
      },
      openById:()=>forms[0],
    },
  });
  const actor={scopeId:'s1',teacherId:'t1'};
  const data=await googlePayload({title:'صور مكررة',description:'',points:2,approved:true,questions:[
    {title:'سؤال ١ على الخريطة',options:['أ','ب'],key:0,points:1,png:p1.b64},
    {title:'سؤال ٢ على نفس الخريطة',options:['ج','د'],key:1,points:1,png:p1.b64},
  ]},actor);
  ctx.data=data;
  const out=vm.runInContext(gs+'\ncreateWisaaExam(data);',ctx);
  assert.equal(out.images,2);assert.equal(out.count,2);assert.equal(out.points,2);
});

// ---------------------------------------------------------------------------
// 3. Microsoft Forms Multi-Teacher Runner: Real Choice Images (NO composite!),
//    CORS-safe readback, 2 Concurrent Teachers, Durable Receipts, Template+Revoke,
//    No permanent sealed lock, and V31 40Q/22-image/40-mark (>700KB!)
// ---------------------------------------------------------------------------
test('F01/F02/F03/F07/M05: Multi-teacher MS runner with real choice images, CORS-safe verify, 2 concurrent teachers, template+revoke & V31 40Q/22-img',async()=>{
  const db=makeD1();
  const secret='S'.repeat(48);
  const doInstances=new Map();
  const createCountByOwner=new Map();
  function makeDO(ownerHex){
    const m=new Map();
    const storage={
      get:async k=>structuredClone(m.get(k)),
      put:async(k,v)=>m.set(k,structuredClone(v)),
      delete:async k=>(Array.isArray(k)?k:[k]).forEach(x=>m.delete(x)),
      setAlarm:async()=>{},
      transaction:async f=>f(storage),
    };
    const env={
      RUNNER_MODE:'multi-teacher',
      SECRET:secret,
      BROWSER:{
        script:async(code)=>{
          if(!code.includes('async function drive'))return Response.json({link:'https://live.browser.run/multi-'+ownerHex.slice(0,8)},{headers:{'cf-browser-session-id':'sess_'+ownerHex.slice(0,8)}});
          const args=JSON.parse(code.slice(code.lastIndexOf(')(context,')+10,-1));
          const st=args.step;
          if(st==='home')return Response.json({ok:true,ready:true});
          if(st==='create'){
            const n=(createCountByOwner.get(ownerHex)||0)+1;
            createCountByOwner.set(ownerHex,n);
            return Response.json({ok:true,id:'quiz_'+ownerHex.slice(0,8)+'_'+n});
          }
          if(st==='init')return Response.json({ok:true,private:true});
          if(st==='template')return Response.json({ok:true,duplicateUrl:'https://forms.cloud.microsoft/Pages/ShareFormPage.aspx?id='+args.id+'&sharetoken=dupTok123',private:true});
          if(st==='revoke_template')return Response.json({ok:true,revoked:true,private:true});
          if(st==='student'||st==='group')return Response.json({ok:true,index:st,identity:args.row.title,points:0,attached:false,optionAttached:0,private:true});
          if(st==='verify'){
            // Simulate CORS-tainted Microsoft CDN returning corsSafeVerified + renderHash for BOTH stem & choice images!
            const imgs=[];
            for(let i=0;i<args.rows.length;i++){
              const r=args.rows[i];
              if(r.size)imgs.push({number:i+1,w:r.size[0],h:r.size[1],corsSafeVerified:true,renderHash:sha256('stem:'+i)});
              if(Array.isArray(r.optionSizes)){
                r.optionSizes.forEach((sz,j)=>{if(sz)imgs.push({number:i+1,optionIndex:j,w:sz[0],h:sz[1],corsSafeVerified:true,renderHash:sha256('opt:'+i+':'+j)});});
              }
            }
            return Response.json({ok:true,private:true,questions:args.rows.filter(r=>!r.identity).length,identityFields:args.rows.filter(r=>r.identity).map(({title,points})=>({title,points})),points:args.rows.reduce((s,r)=>s+r.points,0),images:imgs});
          }
          const optCount=Array.isArray(args.row.optionPngs)?args.row.optionPngs.filter(Boolean).length:0;
          return Response.json({ok:true,index:st,points:args.row.points,attached:!!args.row.png,optionAttached:optCount,private:true});
        },
        closeSession:async()=>{},
      },
    };
    const trial=new Trial({storage},env);
    return {trial,storage,m,env};
  }
  const runnerEnv={
    RUNNER_MODE:'multi-teacher',
    SECRET:secret,
    TRIAL:{
      idFromName:ownerHex=>ownerHex,
      get:ownerHex=>{if(!doInstances.has(ownerHex))doInstances.set(ownerHex,makeDO(ownerHex));return doInstances.get(ownerHex).trial;},
    },
  };
  const gatewayEnv={DB:db,WISAA_RUNNER_ORIGIN:'https://runner.example.test',WISAA_RUNNER_TOKEN:secret,WISAA_RUNNER_MULTI_TEACHER:'1'};
  const makeTeacherApi=(uid,teacherId,scopeId)=>async(path,body)=>{
    const req=new Request('https://wisaa.example.test'+path,{method:'POST',headers:{Origin:'https://wisaa.example.test','X-CSRF-Token':'csrf-ok','Content-Type':'application/json'},body:JSON.stringify(body)});
    const res=await cloudQuiz(req,gatewayEnv,{uid},async p=>Response.json(p==='/review-context'?{csrf:'csrf-ok'}:{teacherId,scopeId}),(url,init)=>relay.fetch(new Request(url,init),runnerEnv));
    return {ok:res.ok,status:res.status,data:await res.json()};
  };

  const apiA=makeTeacherApi('uid-teacher-A','tA','school:A');
  const apiB=makeTeacherApi('uid-teacher-B','tB','school:B');
  const svcA=cloud23(apiA,'tA','school:A');
  const svcB=cloud23(apiB,'tB','school:B');

  // Both teachers connect concurrently and probe multi-teacher profile
  const [loginA,loginB]=await Promise.all([svcA.connect(),svcB.connect()]);
  assert.match(loginA,/live\.browser\.run/);assert.match(loginB,/live\.browser\.run/);
  const [probeA,probeB]=await Promise.all([svcA.probe(),svcB.probe()]);
  assert.equal(probeA.runnerProfile,'forms-multi-v2');assert.equal(probeA.supportsChoiceImages,true);
  assert.equal(probeB.runnerProfile,'forms-multi-v2');

  // Teacher A builds a 5-image quiz with REAL choice images (4 option images + 1 stem image, ZERO composite panel!)
  const p1=makePng(11,64,48), p2=makePng(12,64,48), p3=makePng(13,64,48), p4=makePng(14,64,48), p5=makePng(15,64,48);
  const draftA=await prepareMs25({
    title:'اختبار صور الخيارات الحقيقية',teacherTools35:true,includeKey:true,reviewed:true,runnerProfile:'forms-multi-v2',
    questions:[
      {stem:'س١: ما الشكل الذي يظهر في السؤال؟',type:'mcq',points:1,options:['أ','ب','ج','د'],answerKey:'أ',media:{type:'image',src:p1.dataUrl}},
      {stem:'س٢: اختر الصورة الصحيحة من الخيارات الأربعة',type:'mcq',points:2,answerKey:'opt_3',options:[
        {id:'opt_1',text:'خيار ١',media:{type:'image',src:p2.dataUrl}},
        {id:'opt_2',text:'خيار ٢',media:{type:'image',src:p3.dataUrl}},
        {id:'opt_3',text:'خيار ٣',media:{type:'image',src:p4.dataUrl}},
        {id:'opt_4',text:'خيار ٤',media:{type:'image',src:p5.dataUrl}},
      ]},
      {stem:'س٣: صورة مكررة من س١',type:'mcq',points:1,options:['نعم','لا'],answerKey:'نعم',media:{type:'image',src:p1.dataUrl}},
    ],
  });
  draftA.createTemplate=false;
  assert.equal(draftA.questions[1].image,undefined,'NO baked composite panel substituted for choice images!');
  assert.equal(draftA.questions[1].optionImages.filter(Boolean).length,4,'All 4 real choice images preserved!');

  // Teacher B builds a V31 English 40-question, 22-image (>700KB!), 40-mark exam with choice + multi + short + true_false
  const bigPngs=Array.from({length:22},(_,i)=>makePng(100+i,260,180));
  const v31Questions=Array.from({length:40},(_,i)=>{
    const img=i<22?{media:{type:'image',src:bigPngs[i].dataUrl}}:{};
    if(i===38)return {stem:'Q39: Select all vowels',type:'multi_select',scoringMode:'exact',points:1,options:['a','b','e','z'],answerKey:['a','e']};
    if(i===39)return {stem:'Q40: Type the capital of KSA',type:'short_answer',points:1,answerKey:'Riyadh',acceptedAnswers:['Riyadh']};
    if(i%10===9)return {stem:'Q'+(i+1)+': Water boils at 100C',type:'true_false',points:1,options:['True','False'],answerKey:true,...img};
    return {
      stem:'Q'+(i+1)+': Choose the matching English word for item '+(i+1),type:'mcq',points:1,
      options:['Alpha '+i,'Beta '+i,'Gamma '+i,'Delta '+i],answerKey:'opt_'+(1+(i%4)),
      ...img,
    };
  });
  const draftB=await prepareMs25({title:'V31 English Placement Variant A',formCode:'A',teacherTools35:true,includeKey:true,reviewed:true,runnerProfile:'forms-multi-v2',questions:v31Questions});
  draftB.createTemplate=false;
  const v31ByteSize=Buffer.byteLength(JSON.stringify(draftB));
  assert.ok(v31ByteSize>700000,'V31 40Q/22-img payload exceeds legacy 700KB cap ('+v31ByteSize+' bytes) and MUST succeed!');

  // Submit Teacher A & Teacher B concurrently + double-tap Teacher A!
  const [remA1,remA2,remB]=await Promise.all([
    svcA.remote(draftA,()=>true,()=>{}),
    svcA.remote(draftA,()=>true,()=>{}), // double-tap idempotent!
    svcB.remote(draftB,()=>true,()=>{}),
  ]);
  assert.equal(remA1.id,remA2.id);

  // Run Durable Object alarms for both isolated teacher DOs
  const doA=doInstances.get(sha256('uid-teacher-A'));
  const doB=doInstances.get(sha256('uid-teacher-B'));
  for(let i=0;i<10;i++)await doA.trial.alarm();
  for(let i=0;i<46;i++)await doB.trial.alarm();

  const [resA,resB]=await Promise.all([remA1.status(),remB.status()]);
  assert.equal(resA.status,'ready');assert.ok(resA.editUrl);
  assert.equal(resB.status,'ready');assert.ok(resB.editUrl);
  assert.notEqual(resA.editUrl,resB.editUrl);
  assert.equal(createCountByOwner.get(sha256('uid-teacher-A')),1,'Double-tap created strictly 1 form for Teacher A');
  assert.equal(createCountByOwner.get(sha256('uid-teacher-B')),1,'Strictly 1 form created for Teacher B');

  // Durable server receipt survives tab close (fresh lookup without sessionStorage)
  const recA=await svcA.receipt(ms25SourceId(draftA));
  assert.equal(recA.found,true);assert.equal(recA.editUrl,resA.editUrl);assert.equal(recA.fromServerReceipt,true);
  // Cross-teacher isolation: Teacher B CANNOT read Teacher A's receipt!
  const crossRec=await svcB.receipt(ms25SourceId(draftA));
  assert.equal(crossRec.found,false);

  // F02/F07: Explicit Teacher Duplication Link (strictly distinct from editUrl & studentResponseUrl) + Revocation!
  await assert.rejects(()=>svcA.createTemplate(ms25SourceId(draftA),{restrictedTenant:true,allowTenantTemplate:false}),e=>e.status===403);
  const tpl=await svcA.createTemplate(ms25SourceId(draftA),{restrictedTenant:false});
  const sep=validateThreeLinkSeparation({ownerEditUrl:tpl.ownerEditUrl,teacherDuplicateUrl:tpl.teacherDuplicateUrl,studentResponseUrl:tpl.studentResponseUrl});
  assert.equal(sep.valid,true);assert.equal(sep.distinctCount,3);
  const rev=await svcA.revokeTemplate(ms25SourceId(draftA));
  assert.equal(rev.revoked,true);assert.equal(rev.existingCopiesPreserved,true);

  // Multi-job verification (NO permanent sealed=true lock!): Teacher A creates a SECOND exam cleanly!
  const draftA2=await prepareMs25({title:'الاختبار الثاني لنفس المعلم',teacherTools35:true,includeKey:true,reviewed:true,runnerProfile:'forms-multi-v2',questions:[{stem:'سؤال جديد مستقل',type:'mcq',points:1,options:['١','٢'],answerKey:'١'}]});
  draftA2.createTemplate=false;
  const remA3=await svcA.remote(draftA2,()=>true,()=>{});
  for(let i=0;i<8;i++)await doA.trial.alarm();
  const resA3=await remA3.status();
  assert.equal(resA3.status,'ready');assert.notEqual(resA3.editUrl,resA.editUrl);

  // V31 Variant A/B integrity & swapped-key rejection!
  const varA={questions:v31Questions.map((q,i)=>({...q,key:0,variantKeyText:'A_KEY_'+i,options:q.options||['A_KEY_'+i,'B_KEY_'+i]}))};
  const varB={questions:v31Questions.map((q,i)=>({...q,key:1,variantKeyText:'B_KEY_'+i,options:q.options||['A_KEY_'+i,'B_KEY_'+i]}))};
  varA.questions[0].options=['A_KEY_0','B_KEY_0'];varA.questions[0].key=0;
  varB.questions[0].options=['A_KEY_0','B_KEY_0'];varB.questions[0].key=1;
  assert.equal(validateEnglishVariantIntegrity(varA,varB,{questions:40,images:22,points:40}).valid,true);
  // Swap keys between A & B on Q1 -> MUST detect and reject!
  varA.questions[0].key=1; varB.questions[0].key=0;
  const swapped=validateEnglishVariantIntegrity(varA,varB,{questions:40,images:22,points:40});
  assert.equal(swapped.valid,false);
  assert.ok(swapped.issues.some(s=>s.includes('swapped_keys_between_variants:q1')));
  db.conn.close();
});

// ---------------------------------------------------------------------------
// 4. UI Controller Fixes: B-02 (runConnectThenCreate preserves tab & auto-opens),
//    B-08 (unconfigured runner never flashes about:blank, honest guest/unlinked states)
// ---------------------------------------------------------------------------
test('F01/B-02/B-08: WisaaFormsUI unlinked 1-tap connect->create auto-opens draft, popup-blocked fallback, and zero about:blank flash when unconfigured',async()=>{
  const uiCode=readFileSync(new URL('../../project/cloudflare/published81/wisaa/visual-assets/wisaa-forms-ui.js',import.meta.url),'utf8')
    .replace("import('/wisaa/google-draft.mjs' + suffix)",'Promise.resolve(global.adapter)');
  const adapter=await import('../../project/cloudflare/published81/wisaa/google-draft.mjs');
  class El{
    constructor(tag){this.tag=tag;this.attrs={};this.kids=[];this.events={};this.value='';this.textContent='';this.isConnected=true;this.dataset={};this.hidden=false;this.disabled=false;}
    appendChild(e){this.kids.push(e);return e;}
    append(...e){this.kids.push(...e);}
    after(e){this.kids.push(e);}
    setAttribute(k,v){this.attrs[k]=String(v);if(k==='id')this.id=v;}
    getAttribute(k){return this.attrs[k];}
    removeAttribute(k){delete this.attrs[k];if(k==='href')delete this.href;}
    addEventListener(k,fn){this.events[k]=fn;}
    replaceChildren(...k){this.kids=k;}
    remove(){this.isConnected=false;}
    querySelector(q){return this.kids.find(k=>k.id===q.slice(1))||this.kids.map(k=>k.querySelector?.(q)).find(Boolean)||null;}
  }

  // Case A: Unconfigured runner -> clicking MUST NOT flash-open about:blank!
  {
    let opens=0;
    const storage=new Map();
    const sandbox={adapter,URL,Promise,console,setTimeout,clearTimeout,
      document:{createElement:t=>new El(t),createTextNode:t=>Object.assign(new El('#'),{textContent:t})},
      sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
      open(){opens++;return {document:{body:{},documentElement:{}},closed:false,location:{href:'about:blank',replace(){}},close(){}};},
    };
    vm.runInNewContext(uiCode,sandbox);
    const ui=sandbox.WisaaFormsUI.mount(new El('div'),{
      getActor:()=>({teacherId:'t1',scopeId:'s1'}),
      captureDraftState:()=>({documentId:'doc1',fingerprint:'fp1'}),
      questionReviewCurrent:()=>true,
      capabilityEndpoint:'/api/wisaa/forms/capability',
      api:async(p)=>p==='/api/wisaa/forms/capability'?{ok:true,data:formsCapabilityReport({}, {role:'teacher',teacherId:'t1'})}:{ok:true,data:{ready:false}},
    });
    await new Promise(r=>setImmediate(r));
    assert.equal(ui.root.querySelector('#cw-ms-primary').disabled,true);
    await ui.root.querySelector('#cw-ms-primary').events.click();
    assert.equal(opens,0,'Unconfigured runner MUST NEVER open/flash about:blank!');
  }

  // Case B: Unlinked teacher 1-tap connect -> create MUST preserve pendingTab and auto-open the created draft!
  {
    let linked=false, tabHistory=[], closedTabs=0;
    const storage=new Map();
    const sandbox={adapter,URL,Promise,console,
      setTimeout:(fn)=>setImmediate(fn),clearTimeout:()=>{},
      document:{createElement:t=>new El(t),createTextNode:t=>Object.assign(new El('#'),{textContent:t})},
      sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
      open(url){
        const tab={document:{body:{},documentElement:{}},closed:false,location:{href:url,replace(x){this.href=x;tabHistory.push(x);}},close(){this.closed=true;closedTabs++;}};
        return tab;
      },
    };
    vm.runInNewContext(uiCode,sandbox);
    const ui=sandbox.WisaaFormsUI.mount(new El('div'),{
      getActor:()=>({teacherId:'t1',scopeId:'s1'}),
      captureDraftState:()=>({documentId:'doc1',fingerprint:'fp1'}),
      draftOperationCurrent:()=>true,
      questionReviewCurrent:()=>true,
      getDraftInput:async()=>({title:'اختبار سريع',includeKey:true,reviewed:true,questions:[{stem:'سؤال واحد',type:'mcq',points:1,options:['أ','ب'],answerKey:'أ'}]}),
      api:async(_p,body)=>{
        if(body.op==='ready')return {ok:true,data:{ready:linked,setup:!linked,multiTeacher:true,runnerProfile:'forms-multi-v2'}};
        if(body.op==='connect'){linked=true;return {ok:true,data:{loginUrl:'https://live.browser.run/auth-tab'}};}
        if(body.op==='submit')return {ok:true,data:{status:'ready',editUrl:'https://forms.cloud.microsoft/Pages/DesignPageV2.aspx?id=AUTOOPEN123&subpage=design'}};
        return {ok:true,data:{found:false}};
      },
    });
    await new Promise(r=>setImmediate(r));
    assert.equal(ui.getState(),'connect');
    await ui.root.querySelector('#cw-ms-primary').events.click();
    assert.equal(ui.getState(),'open');
    assert.equal(closedTabs,0,'Connect tab MUST NOT be prematurely closed before editUrl replaces it!');
    assert.deepEqual(tabHistory,['https://live.browser.run/auth-tab','https://forms.cloud.microsoft/Pages/DesignPageV2.aspx?id=AUTOOPEN123&subpage=design']);
    const rec=ui.getReceipt();
    assert.equal(rec.created,true);
    assert.equal(rec.autoOpened,true);
    assert.equal(ui.root.querySelector('#cw-ms-open-direct').hidden,false);
  }
});

// ---------------------------------------------------------------------------
// 5. Blind Card A (#24): Eliminate contradictory 2-device/helper Step 2 vs Step 3 UX
// ---------------------------------------------------------------------------
test('Blind Card A (#24): WisaaFormsUI.enhance removes 2-device pairing/helper contradictions across Step 2 & Step 3',async()=>{
  const uiCode=readFileSync(new URL('../../project/cloudflare/published81/wisaa/visual-assets/wisaa-forms-ui.js',import.meta.url),'utf8');
  class Node{
    constructor(tag,cls='',text='',id=''){this.tag=tag;this.className=cls;this.textContent=text;this.id=id;this.kids=[];this.dataset={};this.hidden=false;this.events=[];}
    append(...k){this.kids.push(...k);return this;}
    addEventListener(type,fn,cap){this.events.push({type,fn,cap});}
    click(){let stopped=false;const ev={preventDefault(){},stopImmediatePropagation(){stopped=true;}};const ordered=[...this.events.filter(e=>e.cap),...this.events.filter(e=>!e.cap)];for(const e of ordered){if(e.type==='click'&&!stopped)e.fn(ev);}}
    querySelectorAll(sel){
      const out=[];
      const match=n=>{
        if(sel.startsWith('.'))return n.className.split(/\s+/).includes(sel.slice(1));
        if(sel.startsWith('#'))return n.id===sel.slice(1);
        if(sel==='details.cw-saudi-more')return n.tag==='details'&&n.className.includes('cw-saudi-more');
        if(sel.includes(','))return sel.split(',').some(p=>matchSingle(n,p.trim()));
        return n.tag===sel;
      };
      const matchSingle=(n,p)=>p.startsWith('#')?n.id===p.slice(1):p.startsWith('.')?n.className.includes(p.slice(1)):n.tag===p;
      const walk=n=>{for(const c of n.kids){if(match(c))out.push(c);walk(c);}};
      walk(this);return out;
    }
    querySelector(sel){return this.querySelectorAll(sel)[0]||null;}
  }
  const root=new Node('div');
  const pair=new Node('details','cw-ms-pair','ربط جلسة Microsoft Forms رمز الربط الخاص HTTPS على الجهازين');
  const more=new Node('details','cw-saudi-more').append(new Node('summary','','بدائل متقدمة للجهاز المرتبط'));
  const sub=new Node('span','cw-opt-sub','يتطلب إرسال الصور أداة وِساع المرتبطة. تسجيل الدخول إلى Microsoft وحده لا يكفي.');
  const quickBtn=new Node('button','cw-btn','إرسال إلى Microsoft Forms عبر الجهاز المرتبط');
  let legacyHandlerRan=false, step3Reached=false;
  quickBtn.addEventListener('click',()=>{legacyHandlerRan=true;},false);
  const step3Btn=new Node('button','cw-btn','إنشاء اختبار في Microsoft Forms','cw-ms-primary');
  step3Btn.addEventListener('click',()=>{step3Reached=true;},false);
  const quickSec=new Node('section','cw-ms24 cw-ms-quick').append(sub,quickBtn,pair);
  const legacyGs=new Node('button','cw-xrow','Google Forms · تنزيل كود خاص للمعلم Apps Script','cw-x-google');
  root.append(quickSec,more,legacyGs,step3Btn);

  const sandbox={URL,Promise,console,document:root};
  vm.runInNewContext(uiCode,sandbox);
  sandbox.WisaaFormsUI.enhance(root);

  assert.equal(pair.hidden,true,'Legacy 2-device .cw-ms-pair panel MUST be hidden');
  assert.equal(more.hidden,true,'Legacy "بدائل متقدمة للجهاز المرتبط" accordion MUST be hidden');
  assert.equal(legacyGs.hidden,true,'Legacy Apps Script .gs code download button MUST be hidden');
  assert.doesNotMatch(sub.textContent,/أداة وِساع المرتبطة|متصفح الهاتف وحده لا يكفي/);
  assert.doesNotMatch(quickBtn.textContent,/عبر الجهاز المرتبط/);

  // Clicking the unified Step 2 button routes cleanly to Step 3 instead of running legacy 2-device handler!
  quickBtn.click();
  assert.equal(step3Reached,true);
  assert.equal(legacyHandlerRan,false);
});
