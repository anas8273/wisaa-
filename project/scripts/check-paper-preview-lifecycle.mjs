import assert from 'node:assert/strict';
import vm from 'node:vm';
import {writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {mountPaperControls,refreshPaperControls,paperPreviewSignature,invalidatePaperPreview,paperDisplayTitle} from '../cloudflare/published81/paper-layouts.mjs';

// Executes the actual mounted event handlers with a controlled asynchronous
// exporter. A stale successful result and a stale failure must both be ignored.
const target={textContent:'',_nafsPreviewToken:{old:true},replaceChildren(){this.textContent='';}},button={disabled:false},purpose={value:'test'},note={textContent:''},ink={checked:false};
const inputs=['classic','sidebar','mono'].map(value=>({value,checked:value==='sidebar'}));
let mounted=null,clearCount=0,pending=[],statuses=[];
const storage=new Map(),localStorage={getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)};
const makePanel=()=>({setAttribute(){},addEventListener(name,fn){this[name]=fn;},querySelector(selector){return selector.includes(':checked')?inputs.find(i=>i.checked):({'#easy-paper-preview-output':target,'#easy-paper-layout-preview':button,'#easy-paper-purpose':purpose,'#easy-paper-format-note':note,'#easy-paper-ink':ink})[selector];},querySelectorAll(){return inputs;}});
const preview={querySelector(){return null;},append(panel){mounted=panel;}};
const document={head:{append(){}},querySelector(selector){return selector==='#easy-preview'?preview:selector==='#easy-paper-settings'?mounted:null;},createElement(tag){return tag==='section'?makePanel():{};}};
let context;
const exporter={clear(){clearCount++;},async previewInto(options,output){const result=await new Promise((resolve,reject)=>pending.push({options,resolve,reject}));if(!options.current())return null;output.textContent='pages:'+options.title;return result;}};
context=vm.createContext({document,window:{NafsExport:exporter},localStorage,draft:{requestId:'math-1',ids:['m1'],title:'اختبار رياضيات',customTitle:'',grade:'g3',subject:'math',paperLayout:'sidebar',paperPurpose:'test'},exporting:false,remember(){},status(...args){statuses.push(args);},paper:()=>'<p>'+context.draft.title+'</p>'});
vm.runInContext([paperDisplayTitle,paperPreviewSignature,invalidatePaperPreview,mountPaperControls,refreshPaperControls].map(f=>f.toString()).join('\n'),context);
context.refreshPaperControls();
assert(note.textContent.includes('التظليل'));
assert.equal(ink.checked,false);
const regularSignature=context.paperPreviewSignature();
target.textContent='standard preview';ink.checked=true;mounted.change({target:ink});
assert.match(statuses.at(-1)[0],/تغيّر خيار توفير الحبر/);
assert.equal(target.textContent,'');assert.equal(context.draft.paperLayout,'sidebar');
assert.equal(storage.get('nafs-paper-low-ink-v1'),'1');assert.notEqual(context.paperPreviewSignature(),regularSignature);
context.exporting=true;ink.checked=false;mounted.change({target:ink});
assert.equal(ink.checked,true);assert.equal(storage.get('nafs-paper-low-ink-v1'),'1');
context.exporting=false;mounted=null;context.refreshPaperControls();assert.equal(ink.checked,true);
ink.checked=false;mounted.change({target:ink});assert.equal(context.paperPreviewSignature(),regularSignature);
target.textContent='nine old math pages';const firstGeneration=mounted._paperPreviewState.generation;
context.draft={...context.draft,requestId:'reading-2',ids:['r1','r2'],title:'اختبار قراءة',grade:'g6',subject:'reading'};
context.refreshPaperControls();assert.equal(target.textContent,'');assert(mounted._paperPreviewState.generation>firstGeneration);assert.equal(target._nafsPreviewToken,null);
target.textContent='pages before settings';context.invalidatePaperPreview(true);assert.equal(target.textContent,'');

const oldSuccess=button.onclick(),first=pending.shift();assert.equal(first.options.current(),true);
first.options.onProgress({stage:'pagination',completed:0,total:0});assert(target.textContent.includes('توزيع الأسئلة'));
first.options.onProgress({stage:'render',completed:1,total:3});assert(target.textContent.includes('صفحة ٢ من ٣'));
context.draft={...context.draft,requestId:'reading-3',ids:['r3']};context.refreshPaperControls();assert.equal(first.options.current(),false);
target.textContent='new current document';first.options.onProgress({stage:'render',completed:2,total:9});assert.equal(target.textContent,'new current document');first.resolve({pages:9});await oldSuccess;
assert.equal(target.textContent,'new current document');assert(!statuses.some(([s])=>s.startsWith('المعاينة جاهزة')));assert.equal(context.exporting,false);assert.equal(button.disabled,false);

const oldFailure=button.onclick(),second=pending.shift();context.draft={...context.draft,paperPurpose:'worksheet'};context.refreshPaperControls();target.textContent='new worksheet';second.reject(Error('old render failed'));await oldFailure;
assert.equal(target.textContent,'new worksheet');assert(!statuses.some(([s])=>s==='old render failed'));

const fresh=button.onclick(),third=pending.shift();assert.equal(third.options.title,'ورقة عمل في القراءة — السادس الابتدائي');third.resolve({pages:3});await fresh;assert.equal(target.textContent,'pages:ورقة عمل في القراءة — السادس الابتدائي');assert(statuses.some(([s])=>s.startsWith('المعاينة جاهزة')));
const detached=button.onclick(),fourth=pending.shift();target.isConnected=false;assert.equal(fourth.options.current(),false);target.textContent='detached';fourth.options.onProgress({stage:'render',completed:0,total:3});assert.equal(target.textContent,'detached');fourth.resolve({pages:3});await detached;target.isConnected=true;assert.equal(context.exporting,false);

inputs.forEach(input=>input.checked=input.value==='classic');purpose.value='practice';mounted.change();
assert.equal(context.draft.paperLayout,'classic');assert.equal(context.draft.paperPurpose,'practice');assert.equal(target.textContent,'');assert(!note.textContent.includes('التظليل'));assert(note.textContent.includes('ورقة الطالب بلا إجابات'));
assert.equal(context.paperDisplayTitle(context.draft),'تدريبات في القراءة — السادس الابتدائي');
assert.equal(context.paperDisplayTitle({...context.draft,title:'عنوان المعلم',customTitle:'عنوان المعلم'}),'عنوان المعلم');
const before=mounted._paperPreviewState.generation;target.textContent='same questions old model';context.draft={...context.draft,requestId:'different-model-same-ids'};context.refreshPaperControls();assert.equal(target.textContent,'');assert(mounted._paperPreviewState.generation>before);assert(clearCount>=8);
const report={passed:true,checks:['new subject/model clears old visible pages','settings entry invalidates even unchanged document','late successful preview cannot mount or announce old pages','late failed preview cannot clear current pages or announce obsolete errors','fresh preview uses current purpose title and unlocks controls','layout and purpose updates clear pages and update conditional note','custom teacher title preserved','new model id invalidates identical question content','preview displays current preparation phase and page counts','stale or detached preview cannot write progress or mount pages','low ink preference invalidates the preview and survives remount; changing it during export rolls back without saving'],limits:['Controlled DOM and exporter promises exercise real handlers; actual browser raster geometry is verified separately.']};
const output=resolve(process.argv[2]||'docs/paper-preview-lifecycle-checks.json');await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,checks:report.checks.length,output}));
