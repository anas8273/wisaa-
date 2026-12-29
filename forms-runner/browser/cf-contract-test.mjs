// Offline contract checks. See https://developers.cloudflare.com/browser-run/script/
// "Workers binding" and "Close the session". No network or credential use.
import assert from 'node:assert/strict';
import test from 'node:test';
import {Trial} from './relay.mjs';
import {script} from './engine.mjs';
function fixture(failLogin=false){
 const stack=[],closed=[],mem=new Map();
 const storage={get:async k=>mem.get(k),put:async(k,v)=>mem.set(k,v),transaction:async f=>f(storage),setAlarm:async()=>{},delete:async keys=>keys.forEach(k=>mem.delete(k))};
 const OWNER='a'.repeat(64),SECRET='x'.repeat(40),id='synthetic-session';
 const BROWSER={
   async script(code,options){
     stack.push({...options});
     const {sessionId}=options;
     if(!sessionId){
       assert.equal(options.recording,false);
       return Response.json(failLogin?{success:false}:{success:true,result:{ok:true}},
         {status:failLogin?422:200,headers:{'cf-browser-session-id':id}});
     }
     assert.equal(sessionId,id);
     for(const k of ['recording','keepAlive','lab','browser'])if(k in options)throw Error('unexpected launch-only option');
     if(code.includes('Cloudflare.getLiveView'))return Response.json({success:true,result:{link:'https://live.browser.run/synthetic'}});
     return Response.json({success:true,result:{ok:true,ready:true}});
   },
   async closeSession(s){closed.push(s)}
 };
 const t=new Trial({storage},{OWNER,SECRET,PILOT:'synthetic-only',BROWSER});
 const call=path=>t.fetch(new Request('https://pilot.invalid'+path,{method:path==='/connect'?'POST':'GET',
   headers:{Authorization:'Bearer '+SECRET,'X-Wisaa-Owner':OWNER}}));
 return {id,t,call,stack,mem,closed,OWNER};
}
test('live-view lookup reuses the session without launch options and recording remains off',async()=>{
 const f=fixture();
 const r=await f.call('/connect');
 assert.equal(r.status,200);
 assert.equal(f.stack.length,2);
 assert.equal(f.stack[0].recording,false);
 assert.equal(f.stack[1].sessionId,f.id);
 f.mem.get('session').until=0;
 await f.t.alarm();
 assert.deepEqual(f.closed,[f.id]);
});
test('existing session script accepts only the documented replay options',async()=>{
 const f=fixture();
 const v=await f.t.run({id:f.id,owner:f.OWNER,until:Date.now()+15000},script('home'));
 assert.equal(v.ready,true);
 assert.deepEqual(Object.keys(f.stack[0]).sort(),['library','sessionId','timeout']);
});
test('failed login script after acquisition closes the acquired session',async()=>{
 const f=fixture(true);
 assert.equal((await f.call('/connect')).status,503);
 assert.equal(f.mem.has('session'),false);assert.deepEqual(f.closed,[f.id]);
});
