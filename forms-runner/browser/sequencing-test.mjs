// Only synthetic in-process stubs. No real browser, login, or network.
import assert from 'node:assert/strict';
import {script} from './engine.mjs';
import {readFileSync} from 'node:fs';
const d=JSON.parse(readFileSync(new URL('./science27.json',import.meta.url)));
const editor='https://forms.cloud.microsoft/Pages/DesignPageV2.aspx';
const run=Function('return ('+script('create',d)+')')();
assert.ok(!script('create',d).includes(d.title));
async function blank(after){
 let handler,creates=0,pinned='',title='';
 const popup={url:()=>editor+pinned,isClosed:()=>false,getByRole:(kind,{name}={})=>({
   count:async()=>0,
   isVisible:async()=>['البدء السريع باستخدام','عنوان النموذج اختبار بدون عنوان','عنوان النموذج'].includes(name),
   click:async()=>{assert.equal(name,'عنوان النموذج اختبار بدون عنوان');pinned=after;},
   fill:async text=>{title=text;},evaluate:async()=>title,blur:async()=>{if(!pinned)pinned='?id=quiz_1'}
 })};
 const home={url:()=>editor,setDefaultTimeout(){},waitForTimeout:async()=>{},on:(kind,fn)=>handler=fn,off(){},
  locator:()=>({innerText:async()=>''}),
  getByRole:(kind,{name})=>({isVisible:async()=>name==='إنشاء اختبار جديد',isEnabled:async()=>true,
   click:async({trial}={})=>{if(!trial){creates++;handler(popup)}}})};
 const result=await run({context:{pages:()=>[home]}});
 assert.equal(creates,1);assert.ok(!title||title==='مسودة خاصة');
 return result;
}
assert.deepEqual(await blank(''),{ok:true,id:'quiz_1'});
assert.equal((await blank('?id=bad&sharetoken=oops')).ok,false);
assert.equal((await blank('?id=q&id=another')).ok,false);
assert.deepEqual(await blank('?id=quiz_1'),{ok:true,id:'quiz_1'});
console.log('PASS blank quiz ID on title activation or blur, one creation click, invalid and template links blocked');
