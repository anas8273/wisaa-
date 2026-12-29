// Minimal DOM contract. No network, account, browser or Microsoft session.
import assert from 'node:assert/strict';
import {mobile28} from '../cloudflare/published81/wisaa/google-draft.mjs';
class Element {
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.classList={add(){}};}
  append(...nodes){this.children.push(...nodes)}
  setAttribute(k,v){this[k]=v}
  replaceChildren(...nodes){this.children=nodes}
  querySelector(s){
    const k={'[data-lookup]':'lookup','[data-receipt]':'receipt','[data-phone-leave]':'phoneLeave','[data-phone-activate]':'phoneActivate'}[s];
    if(this.tag===s||this.dataset[k]||s==='[role="status"]'&&this.role==='status')return this;
    for(const child of this.children){const found=child.querySelector(s);if(found)return found;}
    return null;
  }
  querySelectorAll(){return []}
}
const panels=[],events={},store=new Map();
globalThis.document={createElement:t=>new Element(t),querySelectorAll:()=>panels,getElementById:()=>null,addEventListener:(k,v)=>events[k]=v};
globalThis.window={addEventListener:(k,v)=>events[k]=v};
globalThis.sessionStorage={getItem:k=>store.get(k),removeItem:k=>store.delete(k),setItem:(k,v)=>store.set(k,v)};
globalThis.fetch=()=>assert.fail('refresh must never call a provider');
let owner='teacher:A';
const adapter=mobile28(()=>assert.fail('no API requests'),()=>owner,{teacherPhone:true,teacherTools35:true});
const add=()=>adapter.mount({append(el){panels.push(el)}});
const set=value=>store.set('wisaa-forms28:'+encodeURIComponent(owner)+':teacher35',JSON.stringify({teacher35:true,here:true,code:'test',until:Date.now()+60000,...value}));
function check(ready,hasJob,links=0){
  for(const panel of panels){
    assert.equal(panel.querySelector('input').hidden,ready);
    assert.equal(panel.querySelector('[data-lookup]').hidden,!hasJob);
    assert.equal(panel.querySelector('[data-receipt]').children.length,links);
  }
}
try{
  add();add();check(false,false);
  set({});events.pageshow();check(true,false);
  set({requestId:'pending'});events.visibilitychange();check(true,true);
  set({id:'A'});events.pageshow();
  for(const p of panels)p.querySelector('[data-receipt]').append(new Element('a'));
  events.pageshow();check(true,true,1);
  set({requestId:'new'});events.visibilitychange();check(true,true,0);
  set({id:'B'});events.pageshow();
  for(const p of panels)p.querySelector('[data-receipt]').append(new Element('a'));
  owner='teacher:B';events.pageshow();check(false,false);
  owner='teacher:A';events.pageshow();check(true,true);
  adapter.disconnect();check(false,false);
  set({until:Date.now()-1,id:'C'});events.pageshow();check(false,false);
  console.log('PASS: two panels, pairing, pending receipt, same job, new job, owner change, return, disconnect and expiry');
}finally{store.clear();events.visibilitychange()}
