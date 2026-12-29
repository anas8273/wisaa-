// Mock Apps Script services only. STDIN comes from the trusted local wizard test.
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
function mock(change = () => {}, advanced=true, interrupt=false) {
  const store = new Map(), logs=[], forms=[];
  let locked=false, reads=0;
  const context = vm.createContext({
    Utilities:{
      base64Decode(s){return Buffer.from(s,'base64');},
      base64Encode(b){return Buffer.from(b).toString('base64');},
      newBlob(bytes,mime,name){assert.equal(mime,'image/png');assert.equal(bytes.subarray(1,4).toString(),'PNG');return {name,getBytes:()=>bytes};},
    },
    console:{log:message=>logs.push(message)},
    LockService:{getUserLock:()=>({tryLock:()=>!locked && (locked=true),releaseLock(){locked=false;}})},
    PropertiesService:{getUserProperties:()=>({getProperty:key=>store.get(key),setProperty:(k,v)=>store.set(k,v)})},
    FormApp:{
      create(title,published) {
        assert.equal(published,false);
        const form = {
          title, published, accepting:false, shuffle:true, quiz:false, items:[],
          getId(){return 'mock_draft_123456789';}, supportsAdvancedResponderPermissions:()=>advanced,
          setPublished(v){assert.equal(v,false);this.published=v;},isPublished(){return this.published;},
          setAcceptingResponses(v){assert.equal(v,false);this.accepting=v;},isAcceptingResponses(){return this.accepting;},
          setIsQuiz(v){this.quiz=v;},isQuiz(){return this.quiz;},
          setShuffleQuestions(v){this.shuffle=v;},getShuffleQuestions(){return this.shuffle;},
          getTitle(){return this.title;},setDescription(v){this.desc=v;},getDescription(){return this.desc;},
          getItems(){return this.items;},
          addTextItem(){
            const row={asTextItem(){return this},setTitle(x){this.title=x;return this},getTitle(){return this.title},setRequired(x){this.req=x;return this},isRequired(){return this.req},setPoints(x){this.points=x;return this},getPoints(){return this.points}};
            this.items.push(row);return row;
          },
          addImageItem(){
            assert.equal(this.published,false);assert.equal(this.accepting,false);
            const row={index:this.items.length,setImage(img){this.img=img;},getImage(){return this.img;},
              setTitle(v){this.title=v;},getTitle(){return this.title;},
              getIndex(){return this.index;},asImageItem(){return this;}};
            this.items.push(row);return row;
          },
          addMultipleChoiceItem(){
            assert.equal(this.published,false); assert.equal(this.accepting,false);
            const row={
              index:this.items.length,
              setTitle(v){this.title=v;},getTitle(){return this.title;},
              createChoice(value,correct){
                return {value,correct,getValue(){return this.value;},isCorrectAnswer(){return this.correct;}};
              },
              setChoices(v){this.options=Array.from(v);},getChoices(){return this.options;},
              setPoints(v){this.points=v;},getPoints(){return this.points;},
              setRequired(v){this.required=v;},isRequired(){return this.required;},
              getIndex(){return this.index;},asMultipleChoiceItem(){return this;}, hasOtherOption(){return false;},
            };
            this.items.push(row);return row;
          },
        };
        forms.push(form);if(interrupt)throw Error('connection lost');return form;
      },
      openById(id){assert.equal(id,'mock_draft_123456789');reads++;change(forms[0]);return forms[0];},
    }
  },{codeGeneration:{strings:false,wasm:false}});
  const exec = data=>{context.data=data;return vm.runInContext(script+'\ncreateWisaaExam(data);',context,{timeout:800})};
  return {exec,forms,logs,reads:()=>reads,locked:()=>locked};
}
import {deflateSync,crc32} from 'node:zlib';
import {createHash} from 'node:crypto';
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
function chunk(k,v){let a=Buffer.concat([Buffer.from(k),v]);return Buffer.concat([u32(v.length),a,u32(crc32(a))])}
function png(k,len) {
 const raw=Buffer.alloc(128*129);for(let y=0;y<128;y++)for(let x=0;x<128;x++)raw[129*y+1+x]=(x+k*y)%256;
 const p=[Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([u32(128),u32(128),Buffer.from([8,0,0,0,0])])),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))];
 if(len)p.splice(-1,0,chunk('tEXt',Buffer.concat([Buffer.from('Note\x00'),Buffer.alloc(len-17-Buffer.concat(p).length,65)])));
 return 'data:image/png;base64,'+Buffer.concat(p).toString('base64');
}
const digest=src=>createHash('sha256').update(Buffer.from(src.split(',')[1],'base64')).digest('hex');
const bytes=82000;
const questions=Array.from({length:10},(_,i)=>({
 id:'test_'+i,version:'1.0',type:'mcq',stem:'أي البدائل يطابق القيمة المطلوبة في البند '+(i+1)+'؟',
 options:['شمال','جنوب','شرق','غرب'],answerKey:['شمال','جنوب','شرق','غرب'][i%4],points:1,
 ...(i<5?{media:{type:'image',src:png(i+1,bytes),alt:'رسم توضيحي '+i}}:{})
}));
const data={formCode:'أ',title:'فحص قنوات النقل',subject:'علوم',grade:'الخامس',includeKey:true,questions};
import {googleRoute,googlePayload} from '../cloudflare/published81/wisaa/google-executable.mjs';
const script=readFileSync(new URL('./Wisaa-Google-Executable.gs',import.meta.url),'utf8');
assert.doesNotMatch(script,/setPublished\(true|setAcceptingResponses\(true|UrlFetchApp|DriveApp|addEditor|addViewer/);
const actor={role:'teacher',teacherId:'fixture',scopeId:'school:A',account:{sessionHash:'one'},email:'teacher@example.invalid'};
const payload={title:'اختبار تجريبي',description:'الخامس',points:10,approved:true,questions:questions.map((q,i)=>({
  title:q.stem,points:1,key:i%4,options:q.options,...(q.media?{png:q.media.src.split(',')[1]}:{})
}))};
const env={WISAA_GOOGLE_ORIGIN:'https://local.invalid',WISAA_GOOGLE_CLIENT:'example.apps.googleusercontent.com',WISAA_GOOGLE_SECRET:'fixture',WISAA_GOOGLE_EXECUTABLE:'fixture-authorization-test-id',WISAA_GOOGLE_COOKIE_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')};
const provider=mock();
let calls=0,fail='',cookie='';
globalThis.fetch=async(address,opts)=>{
 calls++;
 const t=new URL(address);
 if(t.hostname==='oauth2.googleapis.com')return Response.json({access_token:'test-only',expires_in:500,scope:'https://www.googleapis.com/auth/forms'});
 assert.equal(opts.headers.Authorization,'Bearer test-only');
 if(t.hostname==='openidconnect.googleapis.com')return Response.json({email_verified:true,email:fail==='owner'?'other@example.invalid':actor.email});
 assert.equal(t.href,'https://script.googleapis.com/v1/scripts/fixture-authorization-test-id:run');
 if(fail==='revoked')return new Response(null,{status:403});
 const args=JSON.parse(opts.body);
 assert.equal(args.devMode,false);assert.equal(args.function,'createWisaaExam');
 const result=provider.exec(args.parameters[0]);
 if(fail==='lost')throw Error('offline');
 if(fail==='published')result.unpublished=false;
 if(fail==='keys')result.checks[0].keyVerified=false;
 if(fail==='miss')result.images--;
 return Response.json({done:true,response:{result}});
};
const invoke=(path,data=payload,owner=actor,config=env)=>googleRoute(new Request('https://local.invalid/api/wisaa/forms/google/'+path,
 {method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(data)}),config,owner);
const remember=r=>{cookie=r.headers.get('Set-Cookie').split(';')[0];assert.ok(!cookie.includes('test-only'));assert.match(r.headers.get('Set-Cookie'),/HttpOnly/);};
assert.equal((await invoke('create',payload,actor,{})).status,503);
await assert.rejects(()=>invoke('create'),{status:403});
assert.equal(calls,0);
const open=await invoke('connect',{});remember(open);
const state=new URL((await open.json()).url).searchParams.get('state');
await assert.rejects(()=>invoke('callback?state=wrong&code=code'),{status:403});assert.equal(calls,0);
fail='owner';await assert.rejects(()=>invoke('callback?state='+state+'&code=code'),{code:'google_owner_mismatch'});
fail='';remember(await invoke('callback?state='+state+'&code=code'));
const before=calls;
for(const change of [{teacherId:'changed'},{scopeId:'school:B'},{account:{sessionHash:'new'}},{role:'student'}]){
 await assert.rejects(()=>invoke('create',payload,{...actor,...change}),{status:403});
}
for(const change of [{approved:false},{teacherNote:'private'},{points:4},{questions:[{...payload.questions[0],key:6}]}]){
 await assert.rejects(()=>invoke('create',{...payload,...change}),{status:422});
}
assert.equal(calls,before);
fail='lost';await assert.rejects(()=>invoke('create'),{code:'provider_unconfirmed'});
fail='';const receipt=await (await invoke('create')).json();
assert.equal(receipt.count,10);assert.equal(receipt.images,5);assert.equal(receipt.points,10);assert.equal(receipt.unpublished,true);
assert.equal(provider.forms.length,1);assert.equal(provider.forms[0].items.length,17);
assert.deepEqual(provider.forms[0].items.filter(x=>x.img).map(x=>x.img.getBytes().toString('base64')),Array.from({length:5},(_,i)=>png(i+1,0).split(',')[1]));
assert.equal((await googlePayload(payload,actor)).slot,(await googlePayload({...payload,questions:payload.questions.map((q,i)=>q.png?{...q,png:png(i+1,0).split(',')[1]}:q)},actor)).slot);
assert.deepEqual(provider.forms[0].items.filter(x=>x.options).map(x=>x.options.findIndex(y=>y.correct)),payload.questions.map(q=>q.key));
for(fail of ['miss','published','keys','revoked'])await assert.rejects(()=>invoke('create'),{status:fail==='revoked'?403:409});
remember(await invoke('disconnect',{}));await assert.rejects(()=>invoke('create'),{status:403});
const lost=mock(undefined,true,true),prepared=await googlePayload(payload,actor);
assert.throws(()=>lost.exec(prepared),/connection lost/);assert.throws(()=>lost.exec(prepared),/انقطع إنشاء/);
assert.equal(lost.forms.length,1);
console.log(JSON.stringify({simulated:true,liveProvider:false,MOCK:{images:5,answers:10,identityFields:2,items:17,closed:true,afterLostResponse:provider.forms.length,failClosed:['identity','school','role','session','approval','unexpected field','incorrect points','key','picture','published','revocation','disconnect','unresolved creation']}}));
