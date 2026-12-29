// Targeted content/measurement regression checks. They verify arithmetic,
// real bank availability and SSR/UI contracts, not visual layout or SME quality.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {registerHooks} from 'node:module';
import {fileURLToPath} from 'node:url';
import {parse} from 'acorn';
import {catalogCoverage, catalogScopeRequest, MODELS} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {renderBrowse, renderGrade, renderSubject, renderCatalogScopePanel} from '../cloudflare/published81/wisaa/catalog-pages.mjs';
import {renderLanding, SITE_FACTS} from '../cloudflare/published81/wisaa/site-landing.mjs';
import {renderWisaaSchoolPage, renderWisaaStudioPage} from '../cloudflare/published81/wisaa/wisaa-pages.mjs';
import {QUESTION_TYPES} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {DIRECT_GENERATION_TYPES, AUTHORING_EDITOR_TYPES} from '../cloudflare/published81/wisaa/question-plan.mjs';
import {AR_DIGITS, esc, svg, ASSET_VER} from '../cloudflare/published81/wisaa/wisaa-shell.mjs';
const project = path.resolve(import.meta.dirname, '..');
const sourceDir = path.join(project, 'cloudflare/published81/wisaa');
const outDir = path.resolve(project, '../evidence/audit-repair/content');
const files = Object.fromEntries(['visual-assets/wisaa-motion.js','site-landing.mjs','catalog-app.js','create-wizard.js'].map(f=>[f,fs.readFileSync(path.join(sourceDir,f),'utf8')]));
function parts(source) {
  const functions = new Map(), variables = new Map();
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'FunctionDeclaration' && node.id) functions.set(node.id.name, source.slice(node.start,node.end));
    if (node.type === 'VariableDeclarator' && node.id?.type === 'Identifier' && node.init) variables.set(node.id.name, source.slice(node.init.start,node.init.end));
    for (const value of Object.values(node)) if(Array.isArray(value)) value.forEach(walk); else if(value && typeof value === 'object') walk(value);
  }
  walk(parse(source,{ecmaVersion:'latest',sourceType:'module'}));
  return {functions,variables};
}
const motion=parts(files['visual-assets/wisaa-motion.js']),landing=parts(files['site-landing.mjs']),catalog=parts(files['catalog-app.js']),wizard=parts(files['create-wizard.js']);
const context=vm.createContext({SITE_FACTS,AR_DIGITS,esc,svg,N:n=>esc(AR_DIGITS(n))});
vm.runInContext([landing.functions.get('frac'),landing.functions.get('heroAndPlayground'),'globalThis.hero = heroAndPlayground();',motion.functions.get('summarizeAnalyticsDemo'),motion.functions.get('analyticsDistributionPath'),catalog.functions.get('catalogBankAvailabilityView')].join('\n'),context);
const demoScores=JSON.parse(context.hero.match(/data-an-scores="([^"]+)"/)[1]);
const results=[];
async function test(name,fn){try{await fn();results.push({name,passed:true});console.log('PASS '+name);}catch(e){results.push({name,passed:false,error:e.message});throw e;}}
const plain=v=>JSON.parse(JSON.stringify(v));
await test('Mean, mastery and absent denominator are distinct',()=>{
  const summary=context.summarizeAnalyticsDemo(demoScores,85);
  assert.equal(summary.present,24); assert.equal(summary.absent,2); assert.equal(summary.average,82);
  assert.equal(summary.mastered,15); assert.equal(summary.masteryPct,63); assert.equal(summary.practice,6); assert.equal(summary.support,3);
  assert.equal(summary.mastered+summary.practice+summary.support,summary.present);
});
await test('Zero is a real mark; null and malformed values are not marks',()=>{
  const summary=context.summarizeAnalyticsDemo([100,0,null,'50',NaN,undefined,-1,101],85);
  assert.equal(summary.present,2); assert.equal(summary.average,50); assert.equal(summary.masteryPct,50); assert.equal(summary.absent,1); assert.equal(summary.invalid,5);
  const empty=context.summarizeAnalyticsDemo([null,null],85); assert.equal(empty.average,null); assert.equal(empty.masteryPct,null); assert.equal(empty.absent,2);
});
await test('Moving the threshold cannot change scores, mean or the plotted distribution',()=>{
  const names=['anThreshLbl','anPctEl','anAverageEl','anDenominatorEl','anAbsentEl','anLine','anPath','anArea','anDot','anG1','anG2','anG3','anB1','anB2','anB3'];
  const nodes=Object.fromEntries(names.map(name=>[name,{textContent:'',style:{},attrs:{},setAttribute(k,v){this.attrs[k]=v;}}]));
  Object.assign(context,nodes,{anScores:demoScores,toAr:AR_DIGITS});
  vm.runInContext(motion.functions.get('paintAnalyticsSim'),context);
  context.paintAnalyticsSim(85); const first={path:nodes.anPath.attrs.d,area:nodes.anArea.attrs.d,dot:nodes.anDot.attrs.cy,mean:nodes.anAverageEl.textContent,line:nodes.anLine.attrs.y1};
  const rendered=context.hero.match(/<path d="([^"]+)"[^>]+data-an-path/)[1];assert.equal(first.path,rendered);
  for(const threshold of [70,95]){context.paintAnalyticsSim(threshold);assert.equal(nodes.anPath.attrs.d,first.path);assert.equal(nodes.anArea.attrs.d,first.area);assert.equal(nodes.anDot.attrs.cy,first.dot);assert.equal(nodes.anAverageEl.textContent,first.mean);assert.notEqual(nodes.anLine.attrs.y1,first.line);}
  assert.equal(nodes.anPctEl.textContent,'٨٪');assert.equal(nodes.anDenominatorEl.textContent,'٢ من ٢٤');
  assert.match(context.hero,/محاكاة حساب الإتقان/);assert.match(context.hero,/ليس تطورًا زمنيًا/);
});
await test('Current landing preserves V12 and avoids the old accuracy/growth promises',()=>{
  const html=renderLanding();assert.match(html,/data-wx-start/);assert.match(html,/نموذج توضيحي/);
  for(const claim of ['٩٩٪','٩٤٪','+١٢٪','كل مرحلة تُسلّم التالية تلقائيًا']){assert.ok(!html.includes(claim));assert.ok(!files['site-landing.mjs'].includes(claim));}
  assert.ok(html.includes('wisaa-motion.js?v='+ASSET_VER));
});
await test('School SSR has empty evidence states, not fabricated school attainment',()=>{
  const html=renderWisaaSchoolPage();const heat=html.match(/<div class="wschool-heat-grid"[^>]*>([\s\S]*?)<\/section>/)[1];
  assert.equal((heat.match(/data-source-state="empty"/g)||[]).length,8);assert.equal((heat.match(/لا قياس مرتبط/g)||[]).length,8);
  assert.ok(!heat.includes('role="progressbar"'));assert.ok(!heat.includes('٪'));
  for(const id of ['teachers','delta','reports','tamayoz'])assert.match(html,new RegExp('id="school-kpi-'+id+'">—<'));
  const meter=html.match(/<div[^>]+id="school-tamayoz-meter"[^>]*>/)[0];assert.ok(!meter.includes('aria-valuenow'));assert.match(meter,/aria-valuetext/);
  assert.match(html,/<button[^>]+id="school-tamayoz-export-btn"[^>]+disabled/);
});
await test('Question definitions, direct generation and typed editor capabilities agree',()=>{
  const core=vm.runInNewContext(wizard.variables.get('CORE')).map(x=>x[0]);
  assert.deepEqual(plain(core),[...AUTHORING_EDITOR_TYPES]);
  assert.deepEqual(QUESTION_TYPES.filter(t=>t.directGeneration).map(t=>t.id),QUESTION_TYPES.filter(t=>DIRECT_GENERATION_TYPES.includes(t.id)).map(t=>t.id));
  assert.equal(QUESTION_TYPES.filter(t=>t.typedEditor).length,AUTHORING_EDITOR_TYPES.length);
  assert.equal(SITE_FACTS.questionTypes,QUESTION_TYPES.length);assert.equal(SITE_FACTS.directGenerationTypes,DIRECT_GENERATION_TYPES.length);
  const html=renderWisaaStudioPage();assert.match(html,/id="question-capabilities"/);assert.match(html,/مرشح للتحويل؛ راجع الملف المستورد/);assert.ok(!html.includes('نوعًا) وتوافقها مع Forms'));
});
await test('Missing scope has no availability request or invented zero; edition is preserved',()=>{
  const incomplete=catalogScopeRequest({gradeId:'p5',subject:'science'});assert.equal(incomplete.request,null);assert.deepEqual(incomplete.missing,['semester','edition']);
  const missingPanel=renderCatalogScopePanel('p5','science',new URL('https://wisaa.test/'));assert.ok(!missingPanel.includes('data-bank-request'));assert.match(missingPanel,/لم يُحسب بعد/);
  const arabic=catalogScopeRequest({grade:'p5',subject:'science',semester:'١',edition:'١٤٤٨',count:40});assert.equal(arabic.request.edition,'1448');assert.equal(arabic.request.semester,1);assert.equal(arabic.request.count,30);assert.equal(arabic.requestedCount,40);
  const link=new URL(arabic.createHref,'https://wisaa.test');assert.equal(link.searchParams.get('edition'),'1448');assert.equal(link.searchParams.get('count'),'40');assert.equal(link.searchParams.get('semester'),'1');
  for(const bad of [{semester:3,edition:'1447'},{semester:1,edition:'1447<script>'}])assert.equal(catalogScopeRequest({grade:'p5',subject:'science',...bad}).request,null);
});
await test('Bank errors stay unknown and counts report full pool separately from deficit',()=>{
  for(const bad of [{},{availableCount:null},{availableCount:'20'},{availableCount:-1},{availableCount:NaN},{availableCount:20,ok:false}])assert.equal(context.catalogBankAvailabilityView(bad,20),null);
  assert.deepEqual(plain(context.catalogBankAvailabilityView({availableCount:20},8)),{availableCount:20,requestedCount:8,deficit:0,status:'available'});
  assert.deepEqual(plain(context.catalogBankAvailabilityView({availableCount:20},40)),{availableCount:20,requestedCount:40,deficit:20,status:'partial'});
  assert.equal(context.catalogBankAvailabilityView({availableCount:0},20).status,'unavailable');
});
await test('Catalog exposes coverage proof and actionable empty material pages',()=>{
  const coverage=catalogCoverage();assert.equal(coverage.modelCount,MODELS.length);assert.equal(coverage.completeCurriculumCoverage,false);
  const proven=coverage.rows.flatMap(r=>r.semesterCoverage.map(s=>({...s,grade:r.gradeId,subject:r.subject})));assert.equal(proven.reduce((n,r)=>n+r.questionCount,0),coverage.provenCurriculumQuestionCount);
  const html=renderBrowse();assert.match(html,/id="catalog-coverage"/);assert.match(html,/إثبات التصنيف لا يعني تحكيم مختص/);
  const noModel=coverage.rows.find(r=>r.gradeId&&!r.modelCount);assert.ok(noModel);
  const empty=renderSubject(noModel.gradeId,noModel.subject,new URL('https://wisaa.test/?semester=1&edition=1448'));
  assert.match(empty,/id="wc-scope-check"/);assert.match(empty,/href="\/wisaa\/sources"/);assert.ok(empty.includes('edition=1448'));
  const grade=renderGrade(noModel.gradeId);assert.ok(grade.includes('href="/wisaa/browse/grade/'+noModel.gradeId+'/'+noModel.subject+'"'));
  const injected=renderCatalogScopePanel('p5','science',new URL('https://wisaa.test/?edition=%22%3E%3Cscript%3E&u=%22%3E%3Cscript%3E'));assert.ok(!injected.includes('<script>'));
});
// Load only the assembler module for a focused integration check. This is not a
// full site build and does not start a server, write assets, or publish anything.
const rawHook=registerHooks({load(url,ctx,next){if(url.endsWith('?raw'))return {format:'module',source:'export default '+JSON.stringify(fs.readFileSync(fileURLToPath(url.slice(0,-4)),'utf8')),shortCircuit:true};return next(url,ctx);}});
const {assembleBankItems}=await import('../cloudflare/published81/wisaa/feature-blueprint.mjs');
rawHook.deregister();
const bankCases=[];
await test('Catalog request and wizard assembler share real semester/edition outcomes',()=>{
  for(const [gradeId,subject,semester,edition,requestedCount,expected] of [
    ['p5','science',1,'1447',20,20],['p5','science',2,'1447',40,20],['p5','english',1,'1447',8,20],['m3','math',2,'1447',20,20],['p5','science',1,'1448',20,0],['m1','science',1,'1447',20,0]
  ]){
    const state=catalogScopeRequest({gradeId,subject,semester,edition,count:requestedCount});assert.ok(state.request);
    const response=assembleBankItems(state.request);const view=context.catalogBankAvailabilityView(response,state.requestedCount);
    assert.equal(response.availableCount,expected);assert.equal(view.availableCount,expected);assert.equal(view.deficit,Math.max(0,requestedCount-expected));
    assert.equal(response.edition,edition);assert.equal(response.semester,semester);
    bankCases.push({scope:state.scope,requestedCount,availableCount:response.availableCount,deficit:view.deficit});
  }
});
await test('Catalog hydration requests the assembler and recovers from transport failure',async()=>{
  const state=catalogScopeRequest({grade:'p5',subject:'science',semester:1,edition:'1447',count:40});
  const panel={dataset:{requestedCount:'40'},attrs:{},setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];}};
  const summary={textContent:''},detail={textContent:''},retry={hidden:true,disabled:false},create={textContent:''};
  const calls=[];
  Object.assign(context,{panel,summary,detail,retry,create,request:state.request,AbortController,setTimeout,clearTimeout,nQ:n=>String(n)+' سؤالًا',fetch:async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return {ok:true,json:async()=>assembleBankItems(JSON.parse(options.body))};}});
  vm.runInContext(catalog.functions.get('checkCatalogScopeAvailability'),context);
  await context.checkCatalogScopeAvailability();
  assert.equal(calls.length,1);assert.equal(calls[0].url,'/api/wisaa/builder/assemble');assert.deepEqual(calls[0].body,state.request);
  assert.equal(panel.dataset.state,'partial');assert.match(summary.textContent,/20 سؤالًا/);assert.match(summary.textContent,/40 سؤالًا/);assert.equal(retry.hidden,true);assert.ok(!Object.hasOwn(panel.attrs,'aria-busy'));
  context.fetch=async()=>{throw new Error('offline');};await context.checkCatalogScopeAvailability();
  assert.equal(panel.dataset.state,'error');assert.match(summary.textContent,/لم يكتمل/);assert.match(detail.textContent,/العدد غير معلوم/);assert.equal(retry.hidden,false);assert.equal(retry.disabled,false);assert.ok(!Object.hasOwn(panel.attrs,'aria-busy'));
});
fs.mkdirSync(outDir,{recursive:true});
const coverage=catalogCoverage();
const evidence={date:'2026-12-25',scope:'isolated repair checkout; targeted tests only; no deployment',results,bankCases,catalog:{modelCount:coverage.modelCount,questionCount:coverage.questionCount,provenCurriculumQuestionCount:coverage.provenCurriculumQuestionCount,humanReviewedModelCount:coverage.humanReviewedModelCount,completeCurriculumCoverage:coverage.completeCurriculumCoverage,rows:coverage.rows},capabilities:{registered:QUESTION_TYPES.length,directGeneration:DIRECT_GENERATION_TYPES,structuredEditors:AUTHORING_EDITOR_TYPES},limitations:['No human subject-matter review was performed by this test.','No browser layout or native Word/PDF rendering is verified here.','Live school measurements require the parent-owned API/client hydration path.','Legacy marketing demo is not rendered by the current V12 landing; its regression is checked separately.']};
fs.writeFileSync(path.join(outDir,'content-repair-tests.json'),JSON.stringify(evidence,null,2)+'\n');
console.log(JSON.stringify({passed:results.filter(r=>r.passed).length,total:results.length,evidence:path.join(outDir,'content-repair-tests.json')}));
