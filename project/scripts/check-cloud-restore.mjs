import assert from 'node:assert/strict';
import test from 'node:test';
import {prepareMs25,cloud23} from '../cloudflare/published81/wisaa/google-draft.mjs';
const src='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const draft=await prepareMs25({title:'القياس',includeKey:true,teacherTools35:true,reviewed:true,questions:[{stem:'حدّد الشكل',type:'mcq',points:1,answerKey:'opt_1',options:['أ','ب'],media:{type:'image',src,alt:'قياس'}}]});
draft.createTemplate=false;
const queued={ok:true,data:{status:'queued'}},ready={ok:true,data:{status:'ready',editUrl:'https://forms.office.com/Pages/DesignPageV2.aspx?id=test&subpage=design'}};
function fixture(responses,{expire=false}={}){
 let active=true; const ops=[];
 return {ops, async go(){
  const service=cloud23(async(path,body)=>{
    assert.equal(path,'/api/wisaa/teacher/cloud-quiz');
    if(body.op==='status')assert.equal('draft' in body,false);
    assert.equal(body.teacherId,'T1');assert.equal(body.scopeId,'S1');
    ops.push(body.op);
    return responses.shift()||{ok:false,status:503};
  },'T1','S1');
  const remote=await service.remote(draft,()=>active,()=>{if(expire&&ops.length>1)active=false;});
  return await remote.status();
 }};
}
for(const code of [0,408,502,503,504])test('recover transient read '+code,async()=>{
 const f=fixture([queued,{ok:false,status:code},ready]);
 assert.equal((await f.go()).editUrl,ready.data.editUrl);
 assert.deepEqual(f.ops,['submit','status','status']);
});
for(const code of [401,403,409,422,429])test('terminal read '+code,async()=>{
 const f=fixture([queued,{ok:false,status:code},ready]);
 await assert.rejects(f.go()); assert.deepEqual(f.ops,['submit','status']);
});
test('never auto-resubmit writer',async()=>{
 const f=fixture([{ok:false,status:408},ready]);
 await assert.rejects(f.go()); assert.deepEqual(f.ops,['submit']);
});
test('identity changes during retry',async()=>{
 const f=fixture([queued,{ok:false,status:503},ready],{expire:true});
 await assert.rejects(f.go()); assert.deepEqual(f.ops,['submit','status']);
});
test('explicit cancellation',async()=>{
 const f=fixture([queued,{ok:false,status:0,aborted:true},ready]);
 await assert.rejects(f.go()); assert.deepEqual(f.ops,['submit','status']);
});
test('bounded attempts',async()=>{
 const f=fixture([queued]);
 await assert.rejects(f.go()); assert.deepEqual(f.ops,['submit','status','status','status']);
});
test('restore ready receipt without second read',async()=>{
 const f=fixture([ready]);assert.equal((await f.go()).editUrl,ready.data.editUrl);assert.deepEqual(f.ops,['submit']);
});
