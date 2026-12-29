import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const {mobile28,sendToForms}=await import(pathToFileURL(resolve(process.argv[2]||'cloudflare/published81/wisaa/google-draft.mjs')).href);
const noop=()=>{},doc={querySelectorAll:()=>[],addEventListener:noop};
Object.assign(globalThis,{window:doc,document:doc,sessionStorage:{getItem:()=>null},matchMedia:()=>({matches:false})});
const calls=[];
globalThis.fetch=async(url,{body})=>{calls.push({url,bodySent:!!body});throw Error('synthetic test, no outgoing request')};
for(const [teacherPhone,teacherTools35,expected] of [[true,true,0],[false,true,0],[false,false,1]]){
 calls.length=0;
 const dev=mobile28(noop,()=>'test',{teacherPhone,teacherTools35}),out={};
 await sendToForms({title:'Synthetic',questions:[{key:'SAMPLE'}]},out,()=>true,dev);
 console.log(JSON.stringify({teacherPhone,teacherTools35,calls,feedback:out.textContent}));
 assert.equal(calls.length,expected);
 if(!expected)assert.match(out.textContent,/لم تُرسل/);
}
for(const dev of [undefined,{teacherTools35:true,remote:async()=>null}]){
  calls.length=0;
  const out={};
  await sendToForms({title:'Synthetic',questions:[{key:'TEST'}]},out,()=>true,dev);
  assert.equal(calls.length,0);
  assert.match(out.textContent,/لم تُرسل/);
}
console.log("PASS missing module and failed teacher channel")
