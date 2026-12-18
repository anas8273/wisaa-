// Run against a built private checkout. No network, real accounts or learner records are used.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {Miniflare} from 'miniflare';

// Browser acceptance can use a separately installed Playwright and the local Chrome channel.
const playwrightModule=process.env.NAFES_PLAYWRIGHT_MODULE;
const {chromium}=await import(playwrightModule?pathToFileURL(path.resolve(playwrightModule)).href:'playwright-core');

const [mode, projectArg, output, referenceFile] = process.argv.slice(2);
if (!['reference','candidate','student-probe'].includes(mode) || !projectArg || !output || (mode==='candidate' && !referenceFile))
 throw Error('Usage: node check-ux-delta.mjs reference|candidate|student-probe BUILT_PROJECT OUTPUT_JSON [REFERENCE_JSON]');
const project=path.resolve(projectArg), origin='https://nafes-ux.test', hash=value=>createHash('sha256').update(value).digest('hex');
const worker=await fs.readFile(path.join(project,'.sites-runtime/public81-draft-build/canonical-worker.js'),'utf8');
const assets=path.join(project,'dist/client/__review81_static__');
const mime={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.png':'image/png','.webp':'image/webp','.ico':'image/x-icon'};
const mf=new Miniflare({host:'127.0.0.1',modules:true,script:worker,compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},
 d1Databases:{DB:'ux-disposable'},bindings:{CLASSROOM_ENABLED:'1',CLASSROOM_ORIGIN:origin,CLASSROOM_PLANS_ENABLED:'1',CLASSROOM_SCHOOL_ENABLED:'1',CLASSROOM_TEACHER_BANK_ENABLED:'1'},
 outboundService:()=>new Response('',{status:503}),serviceBindings:{ASSETS:async(req)=>{
  let name=new URL(req.url).pathname.replace(/^\/__review81_static__\//,'/');
  if(name.endsWith('/'))name+='index.html';
  if(!path.extname(name))name+='.html';
  const file=path.resolve(assets,'.'+name);
  if(!file.startsWith(assets+path.sep))return new Response('',{status:404});
  try{return new Response(await fs.readFile(file),{headers:{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}});}
  catch{return new Response('',{status:404});}
 }}});
const mathIds=['test-g3-math-23','test-g3-math-24'];
const schoolId='a'.repeat(32);
const reportFilter={grade:'g3',subject:'math',days:'90'};
const report={minimumSubmissions:5,limited:false,skills:[],cohorts:[
 {cohort:'abcdef',grade:'g3',subject:'math',submitted:null,items:[]},
 {cohort:'fedcba',grade:'g3',subject:'math',submitted:5,items:[]},
 {cohort:'bbccdd',grade:'g3',subject:'math',submitted:5,items:[{position:1,skill:'الجمع',opportunities:5,correct:0,assisted:0,unanswered:0}]},
]};
const empty={minimumSubmissions:5,limited:false,skills:[],cohorts:[]};
async function seedContentSchema(){
 const db=await mf.getD1Database('DB'),dir=path.join(project,'cloudflare/published81');
 const schema=JSON.parse(await fs.readFile(path.join(dir,'schema-metadata.json'),'utf8')).result[0].results;
 for(const type of ['table','index','trigger']){
  for(const row of schema.filter(r=>r.type===type&&r.sql&&!/^(?:sqlite_|_cf_)/.test(r.name)))await db.prepare(row.sql).run();
 }
 const sql=await fs.readFile(path.join(dir,'public82-content.sql'),'utf8');
 for(const statement of sql.split('--> statement-breakpoint').filter(s=>s.trim()))await db.prepare(statement).run();
}
const json=(route,data)=>route.fulfill({json:data});
const expectedSource=['cloudflare/published81/reviewed-distractors.mjs','cloudflare/published81/teacher-bank-client.js','cloudflare/published81/school-readiness-client.js'];
const sourceSha256=Object.fromEntries(await Promise.all(expectedSource.map(async file=>[file,hash(await fs.readFile(path.join(project,file)))])));
let browser;
async function session(role,intercept,initialState) {
 const ctx=await browser.newContext({locale:'ar-SA',reducedMotion:'reduce',viewport:{width:1152,height:820},serviceWorkers:'block'});
 await ctx.addInitScript(state=>{
  if(state) localStorage.setItem('nafs-learning-v2:guest',JSON.stringify(state));
  window.uxTask={started:0,clicks:0,keys:0,pointerClicks:0};
  window.uxFocusTrace=[];
  const label=target=>target.matches?.('.review-option-notes > summary')?'summary':target.matches?.('[data-retry-option-review]')?'retry':target.dataset?.do||target.id||target.tagName;
  for(const kind of ['focusin','focusout','click'])addEventListener(kind,event=>{
   if(window.uxTask.started && window.uxFocusTrace.length<24)window.uxFocusTrace.push([kind,label(event.target),label(document.activeElement)]);
  },true);
  addEventListener('click',event=>{if(event.isTrusted&&window.uxTask.started){window.uxTask.clicks++;if(event.detail>0)window.uxTask.pointerClicks++;}},true);
  addEventListener('keydown',event=>{if(event.isTrusted&&window.uxTask.started)window.uxTask.keys++;},true);
 },initialState||null);
 await ctx.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==origin)return route.abort();
  if(await intercept(route,url,req))return;
  const bytes=req.postDataBuffer();
  const res=await mf.dispatchFetch(url.href,{method:req.method(),headers:await req.allHeaders(),redirect:'manual',...(bytes?{body:bytes}:{})});
  const headers=Object.fromEntries(res.headers);
  for(const key of ['content-length','content-encoding','transfer-encoding'])delete headers[key];
  const body=Buffer.from(await res.arrayBuffer());
  if(mode==='student-probe'&&url.pathname==='/easy-learning.js'){
   const js=body.toString('utf8');
   console.log('Browser lesson module',JSON.stringify({sha256:hash(body),keepsRetryWhileLoading:js.includes("details.append(button)"),explainsMissing:js.includes("شرح الخيارات غير متاح لهذا السؤال")}));
  }
  await route.fulfill({status:res.status,headers,body});
 });
 const page=await ctx.newPage();
 page.setDefaultTimeout(20000);
 const log=[];
 page.on('pageerror',error=>log.push(error.name));
 return {page,async done(){await ctx.close();assert.deepEqual(log,[],role+' page exception');}};
}
async function begin(page){await page.evaluate(()=>{window.uxTask={started:performance.now(),keys:0,clicks:0,pointerClicks:0};});}
async function end(page){return page.evaluate(()=>{const m=window.uxTask,wallMs=Math.round(performance.now()-m.started);m.started=0;return {wallMs,keyboardPresses:m.keys,activations:m.clicks,pointerClicks:m.pointerClicks};});}
async function ax(page,selector){
 const cdp=await page.context().newCDPSession(page);
 try{
  const {root}=await cdp.send('DOM.getDocument');
  const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector});
  assert(nodeId,'AX target '+selector);
  const {node}=await cdp.send('DOM.describeNode',{nodeId});
  const {nodes}=await cdp.send('Accessibility.getFullAXTree');
  const target=nodes.find(n=>n.backendDOMNodeId===node.backendNodeId);
  assert(target,'Missing AX branch '+selector);
  const byId=new Map(nodes.map(n=>[n.nodeId,n]));
  const texts=[],roles=[];
  function walk(n){
   if(!n)return;
   const role=n.role?.value;
   if(!n.ignored){if(role==='StaticText')texts.push(n.name.value);else if(role&&role!=='InlineTextBox')roles.push(role);}
   for(const id of n.childIds||[])walk(byId.get(id));
  }
  walk(target);
  return {role:target.role.value,roles:[...new Set(roles)],text:texts.join(' ').replace(/\s+/g,' ').trim()};
 }finally{await cdp.detach();}
}
const focusMatches=(page,selector)=>page.evaluate(sel=>document.activeElement?.matches(sel)===true,selector);
const statusText=async(page,selector)=>{const view=await ax(page,selector);assert.equal(view.role,'status');return view.text;};
async function student(){
 let fetches=0,permanent=0;
 const state={version:2,grade:'g3',subject:'math',week:1,answers:{},sessions:[],
  active:{grade:'g3',subject:'math',mode:'practice',ids:mathIds,index:0,responses:{},hints:{},orders:Object.fromEntries(mathIds.map(id=>[id,[0,1,2,3]])),started:1700000000000,finished:false}};
 const {page,done}=await session('student',async(route,url)=>{
  if(url.pathname==='/question-option-review/'+mathIds[0]+'.json' && ++fetches===1){await route.fulfill({status:503,body:''});return true;}
  if(url.pathname==='/question-option-review/'+mathIds[1]+'.json'){permanent++;await route.fulfill({status:404,body:''});return true;}
 },state);
 try{
  await page.goto(origin+'/#practice');
  const review=page.locator('.review-option-notes'),summary=review.locator('summary');
  async function answer(){
   const form=page.locator('#answerForm');
   await form.getByRole('radio').first().press('Space');
   await form.locator('[type=submit]').press('Enter');
   await review.waitFor();
  }
  await answer();
  assert.equal(await review.getAttribute('data-review-question'),mathIds[0]);
  await summary.focus();await begin(page);
  await page.keyboard.press('Enter');
  const retry=review.locator('[data-retry-option-review]');
  await retry.waitFor();const failed=await ax(page,'.review-option-notes');
  await page.keyboard.press('Tab');
  assert(await focusMatches(page,'[data-retry-option-review]'));
  await page.keyboard.press('Enter');
  await review.locator('li').nth(3).waitFor();
  const focusReturned=await focusMatches(page,'.review-option-notes > summary');
  const reading=await ax(page,'.review-option-notes'), optionCount=await review.locator('li').count();
  assert.equal(optionCount,4);
  const focusTrace=await page.evaluate(()=>window.uxFocusTrace);
  let recoveryKeys=0;
  while(!await focusMatches(page,'.review-option-notes > summary') && recoveryKeys<5){
   await page.keyboard.press('Shift+Tab');recoveryKeys++;
  }
  const couldClose=await focusMatches(page,'.review-option-notes > summary');
  if(couldClose)await page.keyboard.press('Enter');
  const metrics=await end(page);
  if(couldClose)assert.equal(await review.evaluate(el=>el.open),false);
  await page.locator('[data-do=next]').press('Enter');
  await answer();
  assert.equal(await review.getAttribute('data-review-question'),mathIds[1]);
  await summary.press('Enter');
  await page.waitForFunction(()=>{const b=document.querySelector('[data-review-body]');return !b||b.dataset.ready==='1';});
  const unavailableShown=await review.count()>0;
  const unavailable=unavailableShown?await ax(page,'.review-option-notes'):null;
  assert.equal(fetches,2);assert.equal(permanent,1);
  return {task:'استعادة شرح خيارات تمرين رياضيات للصف الثالث ثم إغلاقه بلوحة المفاتيح',metrics,
   retryCount:1,focusReturned,recoveryKeys,closedWithKeyboard:couldClose,
   optionCount,axContainsExplanationList:reading.roles.includes('list'),axError:failed.text,focusTrace,
   permanentMissingState:unavailable?.text||null,permanentMissingKeepsSummary:unavailableShown&&await focusMatches(page,'.review-option-notes > summary')};
 }catch(error){console.error('Student route:',new URL(page.url()).pathname,await page.title(),await page.locator('h1,h2,#learningArea button').allTextContents().then(x=>x.slice(0,13)));throw error;}
 finally{await done();}
}
async function readEquation(page,equation,selector,expectedDir){
 await page.locator('[name=equation]').fill(equation);
 const visual=await page.locator(selector).last().evaluate(el=>{
  const tw=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),parts=[];
  while(tw.nextNode()){const text=tw.currentNode;for(const match of text.textContent.matchAll(/[\d٠-٩]+|[^\s]/gu)){
   const r=document.createRange();r.setStart(text,match.index);r.setEnd(text,match.index+match[0].length);
   const b=r.getBoundingClientRect();parts.push({word:match[0],x:b.x+b.width/2});
  }}
  return {dir:getComputedStyle(el).direction,words:parts.map(p=>p.word),locations:parts.map(p=>p.x)};
 });
 assert.equal(visual.dir,expectedDir);
 const monotonic=visual.locations.every((x,i,a)=>!i||(expectedDir==='rtl'?x<a[i-1]:x>a[i-1]));
 const tree=await ax(page,'#bank-prompt-preview');
 const compact=s=>s.replace(/[\s\u200e\u200f]/gu,'');
 assert(monotonic);assert(compact(tree.text).endsWith(compact(equation)));
 return {tokens:visual.words,direction:visual.dir,positionsInExpectedOrder:monotonic,axLogicalOrder:true};
}
async function teacher(){
 const bank='/api/classroom/teacher-bank',items=[];
 let attempts=0,failList=false,listInterrupted=false,listReads=0;
 const {page,done}=await session('teacher',async(route,url,req)=>{
  if(url.pathname===bank+'/context'){await json(route,{csrf:'local-only',active:true,figures:[]});return true;}
  if(url.pathname!==bank)return;
  if(req.method()==='POST'){
   attempts++;
   if(attempts===1){await route.abort('internetdisconnected');return true;}
   items.push({...req.postDataJSON(),revision:1,archived:false});failList=true;
   await route.fulfill({status:201,json:{item:items[0]}});return true;
  }
  listReads++;
  if(failList){failList=false;listInterrupted=true;await route.abort('internetdisconnected');return true;}
  const visible=items.filter(item=>item.grade===url.searchParams.get('grade')&&item.subject===url.searchParams.get('subject')&&Number(item.archived)===Number(url.searchParams.get('archived')));
  await json(route,{items:visible,hasMore:false});return true;
 });
 try{
  await page.goto(origin+'/teacher-bank');
  const form=page.locator('#bank-editor'),submit=form.locator('[type=submit]');
  await page.getByText('لا توجد أسئلة في هذه القائمة.').waitFor();
  const emptyState=await ax(page,'#bank-items');
  const data={question:'جد قيمة العدد في المعادلة.',option1:'اثنان',option2:'ستة',option3:'ثمانية',option4:'تسعة',explanation:'نطرح اثنين من ثمانية.',skill:'المعادلات',group:'الجبر'};
  for(const [name,value] of Object.entries(data))await form.locator('[name='+name+']').fill(value);
  await form.locator('[name=correct]').selectOption('1');
  const numeric=await readEquation(page,'١٢ − ٣ = ٩','#bank-prompt-preview .nafs-math','ltr');
  const variable=await readEquation(page,'س + ٢ = ٨','#bank-prompt-preview .nafs-math','rtl');
  await submit.focus();await begin(page);await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.querySelector('#bank-status').textContent.trim() && !document.querySelector('#bank-editor button[type=submit]').disabled);
  const networkFailure=await statusText(page,'#bank-status');
  const draftRetained=await form.locator('[name=question]').inputValue()===data.question;
  assert(draftRetained&&await focusMatches(page,'#bank-editor [type=submit]'));
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.querySelector('#bank-editor [name=question]').value===''&&!document.querySelector('#bank-editor button[type=submit]').disabled);
  const afterCommit=await statusText(page,'#bank-status');
  const nextDraft='مسودة التمرين التالي';
  await form.locator('[name=question]').fill(nextDraft);
  await page.keyboard.press('Shift+Tab');
  assert(await focusMatches(page,'#bank-filter button[type=submit]'));
  await page.keyboard.press('Enter');await page.locator('[data-edit-bank-item]').waitFor();
  const metrics=await end(page),nextDraftRetained=await form.locator('[name=question]').inputValue()===nextDraft;
  assert.equal(attempts,2);assert.equal(items.length,1);assert(listInterrupted);
  let draftSwitch;
  if(mode==='candidate'){
   const filters=page.locator('#bank-filter'),apply=filters.getByRole('button',{name:'عرض الأسئلة'}),prompts=[];
   let decision='dismiss';
   const answerDialog=async dialog=>{
    prompts.push(dialog.message());assert.equal(dialog.type(),'confirm');
    if(decision==='accept')await dialog.accept();else await dialog.dismiss();
   };
   page.on('dialog',answerDialog);
   async function selectPath(grade,subject){
    await filters.locator('[name=grade]').selectOption(grade);await filters.locator('[name=subject]').selectOption(subject);
    await apply.press('Enter');
   }
   const readsBeforeCancel=listReads;
   await selectPath('g6','science');
   assert.equal(prompts.length,1);assert.equal(listReads,readsBeforeCancel);
   assert.equal(await filters.locator('[name=grade]').inputValue(),'g3');assert.equal(await filters.locator('[name=subject]').inputValue(),'math');
   assert.equal(await form.locator('[name=question]').inputValue(),nextDraft);
   assert(await focusMatches(page,'#bank-editor [name=question]'));
   decision='accept';await selectPath('g6','science');await page.getByText('لا توجد أسئلة في هذه القائمة.').waitFor();
   assert.equal(prompts.length,2);assert.equal(await form.locator('[name=question]').inputValue(),'');
   assert.match(await page.locator('#bank-editor-path').innerText(),/السادس الابتدائي.*العلوم/u);
   await selectPath('g3','math');await page.locator('[data-edit-bank-item]').waitFor();
   await page.locator('[data-edit-bank-item]').press('Enter');
   assert.equal(await form.locator('[name=question]').inputValue(),data.question);
   await selectPath('g6','science');await page.getByText('لا توجد أسئلة في هذه القائمة.').waitFor();
   assert.equal(prompts.length,2,'Neither an empty form nor a just-opened unchanged saved question should prompt');
   await selectPath('g3','math');await page.locator('[data-edit-bank-item]').waitFor();
   page.off('dialog',answerDialog);
   draftSwitch={cancelRetainedDraftAndOriginalFilters:true,cancelRequestedNewList:false,confirmLoadedNewScope:true,
    emptyAndUnchangedSavedQuestionSwitchedWithoutPrompt:true,confirmationText:prompts[0]};
  }
  return {task:'حفظ سؤال بمعادلة واستعادة قائمته بعد انقطاعين مع الاحتفاظ بمسودة السؤال التالي',metrics,
   attempts,fixtureCommits:items.length,draftRetained,afterCommit,nextDraftRetained,networkFailure,
   emptyState:emptyState.text,equations:{numeric,variable},draftSwitch,visibleSavedItems:await page.locator('[data-edit-bank-item]').count()};
 }finally{await done();}
}
async function director(){
 let attempts=0;
 const {page,done}=await session('director',async(route,url)=>{
  const base='/api/classroom/school';
  if(url.pathname===base){await json(route,{csrf:'local-only',schools:[{id:schoolId,name:'مدرسة تجريبية',role:'director',active:false,legacyReadable:true}],invitations:[]});return true;}
  if(!url.pathname.startsWith(base+'/'))return;
  if(url.pathname.endsWith('/report')){
   if([...Object.entries(reportFilter)].every(([key,value])=>url.searchParams.get(key)===value)){
    attempts++;
    if(attempts===1){await route.abort('internetdisconnected');return true;}
    await json(route,report);
   }else await json(route,empty);
   return true;
  }
  if(url.pathname.includes('/reassessments')){await json(route,{pairs:[],hasMore:false});return true;}
 });
 try{
  await page.goto(origin+'/school-readiness');
  const form=page.locator('[data-react-school-filters]'),status=form.locator('..').getByRole('status');
  const emptyText='لا توجد اختبارات مشتركة تطابق الصف والمادة.';
  await page.getByText(emptyText).waitFor();await form.waitFor();
  await form.locator('[name=grade]').focus();await begin(page);
  for(const key of ['Home','ArrowDown','Tab','Home','ArrowDown','Tab','Tab'])await page.keyboard.press(key);
  assert(await focusMatches(page,'[data-react-school-filters] button[type=submit]'));
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.querySelector('[data-react-school-filters]')?.parentElement.querySelector('.school-error')?.textContent);
  const failure=await status.innerText(),retained=await page.getByText(emptyText).isVisible();
  assert(retained&&await focusMatches(page,'[data-react-school-filters] button[type=submit]'));
  await page.keyboard.press('Enter');
  const region=page.getByRole('region',{name:'المقارنة الصفية'});
  await region.waitFor();
  const metrics=await end(page),cells=await region.getByRole('row').evaluateAll(rows=>rows.slice(1).map(row=>Array.from(row.querySelectorAll('td'),el=>el.lastElementChild.textContent)));
  const tree=await ax(page,'[role=region][aria-label="المقارنة الصفية"]');
  assert.equal(attempts,2);assert.equal(cells.length,3);assert(tree.roles.includes('table')&&tree.roles.includes('columnheader'));
  assert(/[٠0].*[٪%]/u.test(cells[2][4]));assert(!/[٪%]/u.test(cells[0][4]+cells[1][4]));
  return {task:'تطبيق مرشحي الصف الثالث والرياضيات واستعادة التقرير بعد الانقطاع وقراءة المقامات',metrics,attempts,
   failure,previousReportRetained:retained,emptyState:emptyText,focusRetained:await focusMatches(page,'[data-react-school-filters] button[type=submit]'),
   axRoles:tree.roles,axTable:tree.text,smallGroup:cells[0].slice(2),noOpportunities:cells[1].slice(2),zeroCorrect:cells[2].slice(2)};
 }catch(error){console.error('Director route:',new URL(page.url()).pathname,await page.title(),await page.locator('h1,h2,#schoolStatus').allTextContents());throw error;}
 finally{await done();}
}
try{
 await seedContentSchema();
 browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--disable-extensions']});
 const current={canonicalWorkerSha256:hash(worker),sourceSha256,chromium:browser.version()};
 for(const [role,run] of Object.entries(mode==='student-probe'?{student}:{student,teacher,director})){
  console.log(mode+' '+role);
  current[role]=await run();
  const observed=current[role];
  console.log(JSON.stringify({role,metrics:observed.metrics,focusReturned:observed.focusReturned,focusTrace:observed.focusTrace,
   nextDraftRetained:observed.nextDraftRetained,afterCommit:observed.afterCommit,filterFailure:observed.failure}));
 }
 let result=current;
 if(mode==='candidate'){
  const reference=JSON.parse(await fs.readFile(referenceFile,'utf8'));
  assert(!reference.student.focusReturned && !reference.teacher.nextDraftRetained);
  assert(current.student.focusReturned && current.student.closedWithKeyboard && current.student.axContainsExplanationList);
  assert(current.student.permanentMissingKeepsSummary && current.student.permanentMissingState.includes('غير متاح'));
  assert(current.teacher.nextDraftRetained && current.teacher.afterCommit.includes('حُفظ السؤال') && current.teacher.networkFailure.includes('الاتصال'));
  assert(current.director.failure.includes('المرشحات السابقة') && current.director.focusRetained);
  assert(current.director.smallGroup[2].includes('محجوبة')&&current.director.noOpportunities[1].includes('فرص'));
  result={recordedAt:new Date().toISOString(),sourceTestSha256:hash(await fs.readFile(import.meta.filename)),scope:'Local headless Chromium, CDP Accessibility.getFullAXTree and trusted keyboard events. Canonical built pages and learner content. Teacher-bank and school-account/report APIs use synthetic in-memory responses with controlled transport failures. No external requests are forwarded.',
   comparison:'One paired observation per task from the same prepared state and starting focus. wallMs includes browser automation and local scheduling. Activations include keyboard-generated clicks. Preparation of the synthetic lesson and authored fields is outside the timed interval. Not a human speed or usability benchmark.',
   timedBoundaries:{student:['Open the checked answer’s option explanations','Read all four options and close the disclosure with the keyboard, or record that focus could not be recovered'],
    teacher:['First press on the prepared question’s Save button','Saved item appears after the list refresh; inspect the next draft'],
    director:['Grade filter has focus in the director’s read-only reporting view','The filtered comparison table appears after retry']},
   inputs:{studentQuestions:mathIds,directorFilters:reportFilter,teacherEquations:['١٢ − ٣ = ٩','س + ٢ = ٨']},reference,current,
   remaining:['Moderated matched-user tasks and timing','Physical devices and Arabic assistive-technology speech','Authenticated hosted school, provider and educational review']};
 }
 await fs.writeFile(output,JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify({mode,canonical:current.canonicalWorkerSha256,student:current.student.metrics,teacher:current.teacher?.metrics,director:current.director?.metrics}));
}finally{await browser?.close();await mf.dispose();}
