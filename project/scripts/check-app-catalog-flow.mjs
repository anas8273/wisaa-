// Whole-client VM regression. This is a simulated DOM, not a browser/device test.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';

const root = path.resolve(import.meta.dirname, '..');
const source = await fs.readFile(path.join(root, 'cloudflare/published81/nafes-app-v2.js'), 'utf8');
const html = await fs.readFile(path.join(root, 'cloudflare/published81/nafes-app-v2.html'), 'utf8');
const script = new vm.Script(source, {filename: 'nafes-app-v2.js'});
const checks = [];
const settle = async () => { await new Promise(setImmediate); await new Promise(setImmediate); };
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => {resolve=a; reject=b;}); return {promise,resolve,reject}; };

function fixture(fetchImpl, initialHash = '') {
  class Node {
    constructor(tag = 'div') {
      this.tagName = tag.toUpperCase(); this.children=[]; this._text='';
      this.className=''; this.dataset={}; this.attrs={}; this.listeners={};
      this.hidden=false; this.disabled=false; this.style={setProperty(){}};
      this.classList={toggle:(name,active)=>{
        const classes=new Set(this.className.split(/\s+/).filter(Boolean));
        active ? classes.add(name) : classes.delete(name); this.className=[...classes].join(' ');
      }};
    }
    set textContent(value) { this._text=String(value); this.children=[]; }
    get textContent() { return this._text+this.children.map(n=>n.textContent).join(''); }
    setAttribute(name,value) {this.attrs[name]=String(value);}
    removeAttribute(name) {delete this.attrs[name];}
    append(...nodes) {this.children.push(...nodes);}
    replaceChildren(...nodes) {this._text=''; this.children=[...nodes];}
    addEventListener(type,fn) {(this.listeners[type] ||= []).push(fn);}
    click() {if(this.disabled)return; for(const fn of this.listeners.click||[])fn({target:this});this.onclick?.({target:this});}
    remove() {}
    all() {return this.children.flatMap(n=>[n,...n.all()]);}
  }
  const nodes={};
  for(const [,id] of html.matchAll(/id="([^"]+)"/g))nodes[id]=new Node();
  const nav=['student','teacher','school','family'].map(workspace=>{
    const n=new Node('button');n.dataset.workspace=workspace;return n;
  });
  const location={hash:initialHash};
  const events={};
  const storageWrites=[];
  const requests=[];
  const document={
    documentElement:{dataset:{}},
    getElementById:id=>nodes[id]||null,
    querySelector:()=>null,
    querySelectorAll:selector=>selector==='[data-workspace]'?nav:[],
    createElement:tag=>new Node(tag),
    createTextNode:text=>{const n=new Node('#text');n.textContent=text;return n;},
  };
  const context=vm.createContext({document,location,
    history:{replaceState:(_state,_title,hash)=>{location.hash=hash;}},
    localStorage:{getItem:()=>null,setItem:(...args)=>storageWrites.push(args)},
    window:{matchMedia:()=>({matches:true}),addEventListener:(type,fn)=>{events[type]=fn;}},
    fetch:(...args)=>{requests.push(args);return fetchImpl(...args);},
    setTimeout,clearTimeout,console,
  });
  script.runInContext(context,{timeout:1000});
  const canvas=nodes['v2-canvas'];
  const all=()=>canvas.all();
  return {canvas,nodes,nav,requests,storageWrites,location,
    role:workspace=>nav.find(n=>n.dataset.workspace===workspace).click(),
    button:text=>all().find(n=>n.tagName==='BUTTON'&&n.textContent===text),
    cards:()=>all().filter(n=>n.className==='v2-skill-node'),
    classes:name=>all().filter(n=>n.className.split(/\s+/).includes(name)),
    hash:hash=>{location.hash=hash;events.hashchange?.();},
  };
}
const question=(id,skillId,skill,extra={})=>({id,skillId,skill,grade:'g6',subject:'math',...extra});
const catalog={questions:[
  question('base-a','skill-a','مهارة واحدة'),
  question('extension-a','skill-a','مهارة واحدة',{referenceQuestionId:'base-a'}),
  question('supplemental-b','skill-b','مهارة مضافة'),
  question('same-title-distinct-id','skill-c','مهارة واحدة'),
  question('reassessment','skill-a','مهارة واحدة',{reassessment:true,baseQuestionId:'base-a'}),
  question('other-grade','skill-g3','مهارة صف آخر',{grade:'g3'}),
  question('other-subject','skill-reading','مهارة قراءة',{subject:'reading'}),
]};
const ok=()=>Promise.resolve({ok:true,json:async()=>catalog});

{
  const app=fixture(ok); await settle();
  assert.equal(app.requests.length,1);
  assert.equal(app.requests[0][0],'/journey-catalog.json');
  assert.equal(app.requests[0][1].cache,'no-store');
  assert.equal(app.cards().length,3,'extensions contribute to the map and distinct skill IDs stay separate');
  assert.match(app.classes('v2-kicker')[0].textContent,/٤ أسئلة/);
  assert.match(app.cards()[0].textContent,/سؤالان/);
  assert.equal(app.cards()[0].href,'/#improvement/g6/math/base-a');
  assert.equal(app.classes('v2-skill-bar').length,0,'no fabricated progress bars');
  assert.equal(app.nodes['v2-student-hud'],undefined,'tour has no independent score HUD');
  assert.equal(app.storageWrites.length,0,'tour does not write a second learning store');
  app.button('الثالث الابتدائي').click(); await settle();
  assert.equal(app.cards().length,1);
  assert.equal(app.button('العلوم').disabled,true);
  assert.equal(app.requests.length,1,'successful catalog is shared across filters');
  checks.push('Canonical metadata drives counts, skill IDs, links and filters; reassessments are excluded; no fictitious progress or independent writes');
}
{
  let tries=0;
  const app=fixture(()=>++tries===1?Promise.resolve({ok:false,status:503,json:async()=>({})}):ok());
  await settle();
  assert.match(app.canvas.textContent,/تعذّر تحميل خريطة المهارات/);
  assert.equal(app.cards().length,0);
  app.button('إعادة المحاولة').click(); await settle();
  assert.equal(tries,2);
  assert.equal(app.cards().length,3,'503 was not cached as an empty success');
  checks.push('503 produces an explicit error and retry reloads the catalog successfully');
}
{
  for(const response of [()=>Promise.reject(new Error('offline')),()=>Promise.resolve({ok:true,json:async()=>{throw Error('bad_json');}}),()=>Promise.resolve({ok:true,json:async()=>({questions:[]})})]){
    const app=fixture(response);await settle();
    assert.match(app.canvas.textContent,/تعذّر تحميل خريطة المهارات/);
    assert(app.button('إعادة المحاولة'));
  }
  checks.push('Offline, malformed JSON and empty catalog failures remain visible and retryable');
}
{
  const pending=deferred();const app=fixture(()=>pending.promise);
  app.role('teacher');
  const teacher=app.canvas.textContent;
  assert.match(teacher,/مثال توضيحي افتراضي/);
  pending.resolve({ok:true,json:async()=>catalog});await settle();
  assert.equal(app.canvas.textContent,teacher,'late student result must not replace teacher');
  assert.equal(app.location.hash,'#teacher');
  checks.push('A pending student response cannot overwrite the chosen teacher workspace');
}
{
  const pending=deferred();const app=fixture(()=>pending.promise);
  app.role('teacher');app.role('student');app.role('family');app.role('student');
  assert.equal(app.requests.length,1,'pending catalog requests must be shared');
  pending.resolve({ok:true,json:async()=>catalog});await settle();
  assert.equal(app.cards().length,3);
  assert.equal(app.location.hash,'#student');
  assert.equal(app.requests.length,1);
  checks.push('Rapid role changes share the pending request and only the latest student render commits');
}
{
  const pending=deferred();const app=fixture(()=>pending.promise);
  app.role('family');const family=app.canvas.textContent;
  pending.reject(new Error('offline'));await settle();
  assert.equal(app.canvas.textContent,family,'late student failure must not replace family');
  const direct=fixture(ok,'#school');await settle();
  assert.match(direct.canvas.textContent,/بطاقة نافس الرسمية/);
  assert.equal(direct.requests.length,0,'direct non-student role does not fetch a bank');
  direct.hash('#teacher');
  const button=direct.button('اعرض مثال حزمة تدخل (بيانات افتراضية)');assert(button);button.click();
  assert.match(direct.canvas.textContent,/لم يُنشأ تكليف أو ملف ولم تُرسل رسالة/);
  checks.push('Late failure preserves family; direct role hashes work; teacher example states that no artifact or communication was created');
}

const output=path.resolve(process.argv[2]||path.join(root,'../../audit-20261125/app-regression.json'));
const report={passed:true,evidenceType:'simulated-browser',executedAt:new Date().toISOString(),sourceSha256:createHash('sha256').update(source).digest('hex'),htmlSha256:createHash('sha256').update(html).digest('hex'),checks,limits:['No real-browser, hosted account or physical-device acceptance','Catalog fixture checks the client contract; server catalog completeness is checked separately']};
await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
