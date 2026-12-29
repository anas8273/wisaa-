import {script} from './engine.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const d=JSON.parse(fs.readFileSync(process.argv[2]));
const steps=['home','create','init',...d.questions.map((_,i)=>i),'verify'];
const F=step=>Function('return ('+script(step,d,['create','home'].includes(step)?undefined:'abc')+')')();
for (const s of steps) {
 const f=F(s);assert.equal(typeof f,'function');
 for(const url of ['https://evil.test/Pages/DesignPageV2.aspx','https://forms.cloud.microsoft/Pages/DesignPageV2.aspx?id=wrong','https://forms.cloud.microsoft/Pages/DesignPageV2.aspx?id=abc&Id=def','https://forms.office.com/Pages/DesignPageV2.aspx?ShareToken=test']){
  assert.equal((await f({context:{pages:()=>[{url:()=>url}]}})).ok,false);
 }
}
for(const change of [d=>d.totalPoints++,d=>d.createTemplate=true,d=>d.questions[0].key=-1,d=>d.questions[1].image='invalid',d=>d.questions[0].options[1]=d.questions[0].options[0]]){
 const c=structuredClone(d);change(c);assert.throws(()=>script('create',c));
}
assert.throws(()=>script('init',d));assert.throws(()=>script('create',d,'abc'));assert.throws(()=>script(10,d,'abc'));
const host='https://forms.cloud.microsoft/Pages/DesignPageV2.aspx';
let creations=0,opened;
const popup={url:()=>host+'?id=abc',isClosed:()=>false,getByRole:(kind,{name}={})=>({count:async()=>0,isVisible:async()=>['البدء السريع باستخدام','عنوان النموذج اختبار بدون عنوان'].includes(name)})};
const home={url:()=>host,setDefaultTimeout(){},waitForTimeout:async()=>{},on:(kind,fn)=>opened=fn,off(){},locator:()=>({innerText:async()=>''}),getByRole:(kind,{name})=>({isVisible:async()=>name==='إنشاء اختبار جديد',isEnabled:async()=>true,click:async({trial}={})=>{if(!trial){creations++;opened(popup)}}})};
const call=(step,pages)=>F(step)({context:{pages:()=>pages}});
assert.equal((await call('home',[home])).ready,true);
assert.deepEqual(await call('create',[home]),{ok:true,id:'abc'});
assert.equal((await call('create',[home,popup])).ok,false);
assert.equal(creations,1);
home.locator=()=>({innerText:async()=>'يرجى تسجيل الدخول مرة أخرى'});
assert.equal((await call('create',[home])).error,'login-required');
assert.equal(creations,1);
console.log('PASS 14 scripts, 56 wrong-context guards, malformed drafts, one simulated popup, replay/expired login denied. No remote test.');
