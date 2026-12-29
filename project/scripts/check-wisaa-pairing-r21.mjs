import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const {mobile28,sendToForms}=await import(pathToFileURL(resolve(process.argv[2]||'cloudflare/published81/wisaa/google-draft.mjs')).href);
const doc={querySelectorAll:()=>[],addEventListener:()=>{},getElementById:()=>null};
let session=null;
Object.assign(globalThis,{window:doc,document:doc,sessionStorage:{getItem:()=>session,removeItem:()=>{session=null}},matchMedia:()=>({matches:false})});
const calls=[];
globalThis.fetch=async(url,{body})=>{calls.push({url,bodySent:!!body});throw Error('synthetic test, no outgoing request')};
for(const [teacherPhone,teacherTools35] of [[false,false],[false,true],[true,true],[true,false]]){
 calls.length=0;
 session=null;
 const dev=mobile28(()=>assert.fail('no API'),()=>'demo',{teacherPhone,teacherTools35,pairedOnly:true}),out={};
 await sendToForms({title:'Synthetic',questions:[{key:'test',image:'demo'}]},out,()=>true,dev);
 console.log(JSON.stringify({teacherPhone,teacherTools35,calls,feedback:out.textContent}));
 assert.equal(calls.length,0);
 assert.match(out.textContent,/لم تُرسل/);
 if(!teacherPhone&&!teacherTools35){
  for(const value of [{code:'sample'},{code:'sample',until:Date.now()-1}]){
   session=JSON.stringify(value);
   assert.equal(dev.teacherReady(),false);
   await sendToForms({title:'Synthetic',questions:[{key:'TEST'}]},out,()=>true,dev);
   assert.equal(calls.length,0)
  }
  session=JSON.stringify({code:'A'.repeat(43),until:Date.now()+5000});
  assert.equal(dev.teacherReady(),true);
 }
}
console.log('paired-only check PASS')
