import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';

const root=path.resolve(import.meta.dirname,'..');
const source=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/wisaa-client.js'),'utf8');
const ast=parse(source,{ecmaVersion:'latest'});
let hookBlock;
function find(node){
  if(!node||typeof node!=='object')return;
  if(node.type==='BlockStatement'&&node.body?.some(child=>child.type==='FunctionDeclaration'&&child.id?.name==='openLibraryEditorAnchor'))hookBlock=node;
  for(const value of Object.values(node))if(Array.isArray(value))value.forEach(find);else if(value&&typeof value==='object')find(value);
}
find(ast);assert.ok(hookBlock,'The library anchor hook exists in the tools page');
const hookNodes=hookBlock.body.slice(0,5);
assert.equal(hookNodes[0].id.name,'openLibraryEditorAnchor');
assert.equal(hookNodes[4].type,'IfStatement');
const code=hookNodes.map(node=>source.slice(node.start,node.end)).join('\n');
function node(dataset){return {dataset,hidden:false,attrs:{},classes:new Set(),classList:{toggle(name,on){if(on)this.owner.classes.add(name);else this.owner.classes.delete(name);}},setAttribute(k,v){this.attrs[k]=v;}};}
const buttons=['records','family-diff','schedule-school'].map(tabTarget=>node({tabTarget}));
const panels=['records','family-diff','schedule-school'].map(tabId=>node({tabId}));
[...buttons,...panels].forEach(n=>{n.classList.owner=n;});
const events={window:{},document:{}},frames=[],focus=[],scroll=[];
const heading={focus:options=>focus.push(options)};
const tabs={querySelectorAll:selector=>selector.includes('ws-tab-btn')?buttons:panels};
const card={closest:()=>tabs,querySelector:()=>heading,scrollIntoView:options=>scroll.push(options)};
const context=vm.createContext({$:id=>id==='lib-card'?card:null,URL,location:{hash:'#lib-card',href:'https://fixture.test/wisaa/teacher-tools#lib-card',origin:'https://fixture.test',pathname:'/wisaa/teacher-tools'},window:{addEventListener:(name,fn)=>{events.window[name]=fn;}},document:{readyState:'loading',addEventListener:(name,fn)=>{events.document[name]=fn;}},requestAnimationFrame:fn=>frames.push(fn)});
const flush=()=>{while(frames.length)frames.shift()();};
function setOtherTab(){buttons.forEach(b=>{b.attrs['aria-selected']=String(b.dataset.tabTarget==='family-diff');});panels.forEach(p=>{p.hidden=p.dataset.tabId!=='family-diff';p.classes.clear();if(!p.hidden)p.classes.add('is-active');});}
const checks=[];
const check=(name,fn)=>{fn();checks.push({name,passed:true});};
vm.runInContext(code,context);
check('Direct #lib-card entry opens records and focuses the editor heading after DOM readiness',()=>{
  setOtherTab();events.document.DOMContentLoaded();flush();
  assert.equal(panels[0].hidden,false);assert.equal(panels[0].attrs['aria-hidden'],'false');assert.equal(panels[1].hidden,true);
  assert.equal(buttons[0].attrs['aria-selected'],'true');assert.equal(buttons[0].tabIndex,0);assert.equal(buttons[1].tabIndex,-1);
  assert.equal(heading.tabIndex,-1);assert.equal(focus.length,1);assert.equal(scroll.length,1);
});
check('Changing the hash reopens records; other anchors do not steal focus',()=>{
  setOtherTab();context.location.hash='#tt-family-card';events.window.hashchange();flush();assert.equal(focus.length,1);
  context.location.hash='#lib-card';events.window.hashchange();flush();assert.equal(panels[0].hidden,false);assert.equal(focus.length,2);
});
check('Clicking the same #lib-card after selecting another tab still reopens the editor',()=>{
  setOtherTab();events.document.click({button:0,target:{closest:()=>({href:'https://fixture.test/wisaa/teacher-tools#lib-card',target:''})}});flush();
  assert.equal(panels[0].hidden,false);assert.equal(focus.length,3);
});
check('The shared tab controller receives records when available',()=>{
  const calls=[];context.window.WisaaActivateTab=tab=>calls.push(tab);events.window.hashchange();flush();assert.deepEqual(calls,['records']);assert.equal(focus.length,4);
});
const shell=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/wisaa-shell.mjs'),'utf8');
const catalogPages=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/catalog-pages.mjs'),'utf8');
const featureCatalog=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/feature-catalog.mjs'),'utf8');
check('Teacher navigation reaches the editor while student library route remains the history page',()=>{
  assert.match(shell,/\['\/wisaa\/teacher-tools#lib-card', '(?:مكتبتي والتجميعات|مساحة المعلم)'/);
  assert.match(catalogPages,/id="wc-lib-teacher" href="\/wisaa\/teacher-tools#lib-card"/);
  assert.match(featureCatalog,/'\/wisaa\/library': renderLibrary/);
  assert.match(shell,/const STUDENT_PRIMARY_NAV = \[[\s\S]*?\['\/wisaa\/library', 'مكتبتي', 'library'\]/);
});
const output=path.join(root,'../evidence/implementation-v10/library/navigation-receipt.json');
await fs.mkdir(path.dirname(output),{recursive:true});
await fs.writeFile(output,JSON.stringify({date:'2026-12-25',evidence:'Actual source anchor hook in Node VM with DOM/event stubs; no browser or build acceptance.',passed:checks.length,total:checks.length,editorPath:'/wisaa/teacher-tools#lib-card',routeCollision:false,checks},null,2)+'\n');
checks.forEach(c=>console.log('PASS '+c.name));console.log(JSON.stringify({passed:checks.length,total:checks.length,output}));
