// Deterministic DOM/renderer doubles for lifecycle and caching, not pixel proof.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import {portfolioBackgroundKey,withPortfolioPaintMode,renderPortfolioPage,portfolioWordCanvas,createPortfolioBaseForm} from '../cloudflare/published81/pdf-portfolio-raster.mjs';
const root=path.resolve(import.meta.dirname,'..'),output=path.resolve(process.argv[2]||'.sites-runtime/portfolio-raster.json');
const functions=[portfolioBackgroundKey,withPortfolioPaintMode,renderPortfolioPage];
const checks=[];
function fixture({section='mock',template='complete'}={}){
 const state={active:true,asset:'background-v1',sheets:[]};
 function element(attributes={}){
  const attrs=new Map(Object.entries(attributes));
  const node={getAttribute:name=>attrs.get(name)??null,setAttribute:(name,value)=>attrs.set(name,String(value)),removeAttribute:name=>attrs.delete(name),attributes:attrs};
  node.style={setProperty(name,value,priority=''){const css=node.getAttribute('style')||'';node.setAttribute('style',css.replace(new RegExp('(?:^|;)\\s*'+name+':[^;]*;?','g'),'')+';'+name+':'+value+(priority?' !important':'')+';');},getPropertyValue(name){const match=(node.getAttribute('style')||'').match(new RegExp('(?:^|;)\\s*'+name+':([^;]*)'));return match?match[1].replace(/\s*!important\s*$/,''):'';}};
  node.classList={add(name){const names=new Set((node.getAttribute('class')||'').split(/\s+/).filter(Boolean));names.add(name);node.setAttribute('class',[...names].join(' '));}};
  return node;
 }
 const doc={book:{dataset:{template,assetRevision:'fixture-r1'}},defaultView:{getComputedStyle(_node,pseudo){return {backgroundImage:pseudo?'url('+state.asset+'-'+pseudo+')':'none',backgroundColor:'rgb(255, 255, 255)',width:'794px',height:'1123px',content:pseudo?'""':'normal'};}},createElement(tag){assert.equal(tag,'style');const sheet={textContent:'',remove(){const index=state.sheets.indexOf(sheet);if(index>=0)state.sheets.splice(index,1);}};return sheet;},head:{append(sheet){state.sheets.push(sheet);}}};
 const page=element({class:'np-page np-sheet','style':'color: teal;'});page.ownerDocument=doc;page.dataset={section};page.children=[element({style:'color:red; visibility:visible;'}),element()];page.closest=()=>doc.book;page.getBoundingClientRect=()=>({width:794,height:1123});
 const snapshot=()=>JSON.stringify({root:[...page.attributes],children:page.children.map(child=>[...child.attributes]),sheets:state.sheets.length});
 const original=snapshot();
 return {state,page,doc,snapshot,original,current:()=>state.active};
}
function canvas({width=1588,height=2246,image='data:image/jpeg;base64,Ymc=',failEncode=false}={}){
 return {width,height,calls:[],toDataURL(type,quality){this.calls.push([type,quality]);if(failEncode)throw Error('encode_failed');return image;}};
}
const disposed=canvas=>canvas.width===1&&canvas.height===1;
function renderer(f,{onBackground,onForeground,background=canvas(),foreground=canvas()}={}){
 const modes=[];
 const operation=async mode=>{
  modes.push(mode);
  if(mode==='background'){assert(f.page.children.every(child=>child.style.getPropertyValue('visibility')==='hidden'));assert.equal(f.state.sheets.length,0);if(onBackground)await onBackground(background);return background;}
  assert.equal(mode,'foreground');assert.equal(f.page.style.getPropertyValue('background'),'transparent');assert(f.page.getAttribute('class').includes('nafs-portfolio-foreground-capture'));assert.equal(f.state.sheets.length,1);assert.match(f.state.sheets[0].textContent,/content:none!important/);if(onForeground)await onForeground(foreground);return foreground;
 };
 return {operation,modes,background,foreground};
}
{
 const f=fixture(),item={},r=renderer(f);assert.equal(await renderPortfolioPage(item,f.page,f.current,r.operation),r.foreground);assert.deepEqual(r.modes,['background','foreground']);assert(disposed(r.background));assert(!disposed(r.foreground));assert.deepEqual(r.background.calls,[['image/jpeg',.92]]);assert.equal(f.page._nafesPortfolioBackground,'data:image/jpeg;base64,Ymc=');assert.equal(item._nafesPortfolioBackgrounds.size,1);assert.equal(f.snapshot(),f.original);
 const next=fixture(),r2=renderer(next);assert.equal(portfolioBackgroundKey(f.page),portfolioBackgroundKey(next.page));await renderPortfolioPage(item,next.page,next.current,r2.operation);assert.deepEqual(r2.modes,['foreground']);assert.equal(next.page._nafesPortfolioBackground,f.page._nafesPortfolioBackground);assert.equal(next.snapshot(),next.original);
 const other=fixture({section:'answer'}),r3=renderer(other);await renderPortfolioPage(item,other.page,other.current,r3.operation);assert.deepEqual(r3.modes,['background','foreground']);assert.equal(item._nafesPortfolioBackgrounds.size,2);
 const fresh=fixture(),r4=renderer(fresh);await renderPortfolioPage({},fresh.page,fresh.current,r4.operation);assert.deepEqual(r4.modes,['background','foreground']);
 checks.push('Successful capture restores source attributes/styles, disposes the JPEG canvas, retains the PNG foreground canvas and attaches background only after success.','Same background renders once within an item; a different section and a new item render fresh backgrounds.');
}
for(const mode of ['background','foreground']){
 const f=fixture(),item={},r=renderer(f,{[mode==='background'?'onBackground':'onForeground']:()=>{throw Error('render_failed_'+mode);}});
 await assert.rejects(()=>renderPortfolioPage(item,f.page,f.current,r.operation),new RegExp('render_failed_'+mode));assert.equal(f.snapshot(),f.original);assert.equal(f.page._nafesPortfolioBackground,undefined);assert.equal(item._nafesPortfolioBackgrounds.size,0);if(mode==='foreground')assert(disposed(r.background));
 checks.push(mode+' renderer failure restores source and publishes neither a page marker nor a fresh cache entry.');
}
for(const mode of ['background','foreground']){
 const f=fixture(),item={},r=renderer(f,{[mode==='background'?'onBackground':'onForeground']:()=>{f.state.active=false;}});
 await assert.rejects(()=>renderPortfolioPage(item,f.page,f.current,r.operation),error=>error.code==='portfolio_cancelled');assert.equal(f.snapshot(),f.original);assert.equal(f.page._nafesPortfolioBackground,undefined);assert.equal(item._nafesPortfolioBackgrounds.size,0);assert(disposed(r.background));if(mode==='foreground')assert(disposed(r.foreground));
 checks.push(mode+' cancellation after renderer resolution disposes returned canvases, restores source and leaves no successful page marker.');
}
for(const options of [{failEncode:true},{image:'data:,'}]){
 const f=fixture(),item={},r=renderer(f,{background:canvas(options)});await assert.rejects(()=>renderPortfolioPage(item,f.page,f.current,r.operation));assert(disposed(r.background));assert.deepEqual(r.modes,['background']);assert.equal(f.snapshot(),f.original);assert.equal(f.page._nafesPortfolioBackground,undefined);assert.equal(item._nafesPortfolioBackgrounds.size,0);
}
checks.push('JPEG encoding failure or invalid data URL fails before foreground rendering and frees the background canvas.');
{
 const f=fixture(),item={},r=renderer(f,{foreground:canvas({width:1191,height:1685})});await assert.rejects(()=>renderPortfolioPage(item,f.page,f.current,r.operation),/قياس/);assert(disposed(r.background));assert(disposed(r.foreground));assert.equal(f.snapshot(),f.original);assert.equal(f.page._nafesPortfolioBackground,undefined);assert.equal(item._nafesPortfolioBackgrounds.size,0);
 checks.push('Background/foreground dimension mismatch fails without publishing mixed-resolution layers.');
}
{
 const f=fixture(),item={},r=renderer(f,{onForeground:()=>{f.state.asset='changed-during-render';}});await assert.rejects(()=>renderPortfolioPage(item,f.page,f.current,r.operation),/تنسيق/);assert(disposed(r.background));assert(disposed(r.foreground));assert.equal(f.snapshot(),f.original);assert.equal(f.page._nafesPortfolioBackground,undefined);assert.equal(item._nafesPortfolioBackgrounds.size,0);
 checks.push('A changed computed background key invalidates the result even if the outer current predicate stayed true.');
}
{
 const f=fixture();f.page._nafesPortfolioBackground='stale';let calls=0;await assert.rejects(()=>renderPortfolioPage({},f.page,()=>{throw Error('lost_state');},()=>{calls++;}),error=>error.code==='portfolio_cancelled');assert.equal(calls,0);assert.equal(f.page._nafesPortfolioBackground,undefined);assert.equal(f.snapshot(),f.original);
 await assert.rejects(()=>withPortfolioPaintMode(f.page,'invalid',f.current,()=>{}));assert.equal(f.snapshot(),f.original);
 checks.push('An invalid/throwing current predicate prevents all rendering; invalid paint modes cannot mutate the source.');
}
{
 const embedded=vm.runInNewContext(functions.map(fn=>fn.toString()).join('\n')+'\n({renderPortfolioPage});',{Map});const f=fixture(),r=renderer(f);await embedded.renderPortfolioPage({},f.page,f.current,r.operation);assert.equal(f.snapshot(),f.original);assert.equal(f.page._nafesPortfolioBackground,'data:image/jpeg;base64,Ymc=');
 checks.push('All three actual helper declarations run after toString injection with no module imports or private module state.');
}
{
 const calls=[],words=[];
 function fontDocument(label,bearing){
  const context={fillStyle:'#163152',fillText(text){calls.push([label,'paint',text]);},
   getTransform:()=>({a:2,b:0,c:0,d:2,e:.25,f:.5}),
   measureText(){calls.push([label,'measure']);return {actualBoundingBoxLeft:bearing,actualBoundingBoxRight:1,actualBoundingBoxAscent:5,actualBoundingBoxDescent:2};}};
  const document={createElement(tag){assert.equal(tag,'canvas');return {ownerDocument:document,getContext(type){assert.equal(type,'2d');return context;}};}};
  return document;
 }
 const document=fontDocument('application',8),ownerDocument=fontDocument('prepared template',3);
 const reference=document.createElement('canvas').getContext('2d').measureText('نص');
 const different=ownerDocument.createElement('canvas').getContext('2d').measureText('نص');
 assert.notEqual(reference.actualBoundingBoxLeft,different.actualBoundingBoxLeft);
 calls.length=0;
 const capture=vm.runInNewContext('('+portfolioWordCanvas.toString()+')',{document});
 const canvas=capture({ownerDocument},words),context=canvas.getContext('2d');
 assert.equal(canvas.ownerDocument,document);
 context.fillText('نص',12.25,10.75);
 assert.deepEqual(calls,[['application','measure']]);
 assert.equal(words.length,1);assert.equal(words[0].left,Math.floor(2*12.25+.25-2*reference.actualBoundingBoxLeft)-1);
 assert([words[0].left,words[0].top,words[0].width,words[0].height].every(Number.isInteger));
 assert.equal(words[0].ink,'#163152');
 context.fillStyle={gradient:true};context.fillText('تدرج',7,12);
 assert.deepEqual(calls[1],['application','paint','تدرج']);assert.equal(words.length,1);
 canvas._nafesReleaseWordCapture();context.fillText('بعد التحرير',0,0);
 assert.equal(words.length,1);assert.equal(canvas._nafesReleaseWordCapture,undefined);
 assert.deepEqual(calls[2],['application','paint','بعد التحرير']);
 checks.push('Auxiliary capture uses the same document and font metrics as the pinned reference renderer. Solid ink is measured and deferred, other paint and the released renderer draw normally.');
}
{
 const streams=[],tracked=[],cache=new Map();
 const lib={PDFName:{of:value=>value},pushGraphicsState:()=>['save'],popGraphicsState:()=>['restore'],
  concatTransformationMatrix:(...coords)=>['matrix',...coords],drawObject:name=>['draw',name],PDFContentStream:{of:(dict,ops)=>({dict,ops})}};
 const context={obj:input=>Object.keys(input).length?input:new Map(),flateStream:(bytes,attrs)=>({bytes,attrs}),
  register:stream=>{streams.push(stream);return streams.length;}};
 const draw=vm.runInNewContext('('+createPortfolioBaseForm.toString()+')',{PDFLib:lib,crypto:crypto.webcrypto,Uint8Array});
 const read=(y,rows)=>{const rgba=new Uint8Array(2*rows*4);if(y!==128)rgba.set([40,130,90,127,58,74,24,255]);return rgba;};
 const capture=()=>draw({context},2,385,read,cache,()=>{},ref=>tracked.push(ref));
 const form=await capture();
 assert.deepEqual(tracked,[1,2,3,4]);assert.equal(cache.size,2);
 assert.deepEqual([...form.dict.Resources.XObject],[['Band0',2],['Band256',2],['Band384',4]]);
 assert.deepEqual(Array.from(streams[0].bytes.slice(0,3)),[127,255,0]);
 assert.deepEqual(Array.from(streams[1].bytes.slice(0,7)),[40,130,90,58,74,24,0]);
 assert.equal(streams[1].attrs.SMask,1);assert.equal(streams[3].attrs.Height,1);
 assert.deepEqual(Array.from(form.dict.BBox),[0,0,2,385]);assert.deepEqual(Array.from(form.dict.Matrix),[.5,0,0,1/385,0,0]);
 const positions=Array.from(form.ops.filter(op=>op[0]==='matrix'),op=>Array.from(op));
 assert.deepEqual(positions,[['matrix',2,0,0,128,0,257],['matrix',2,0,0,128,0,1],['matrix',2,0,0,1,0,0]]);
 const again=await capture();assert.deepEqual([...again.dict.Resources.XObject],[...form.dict.Resources.XObject]);assert.equal(streams.length,4);
 await assert.rejects(()=>draw({context},2,385,read,cache,()=>{throw Error('cancelled');},()=>{}),/cancelled/);assert.equal(streams.length,4);
 checks.push('Decorative base forms preserve original RGB and partial alpha, skip fully transparent strips, reuse identical source strips across pages, place short bottom strips at the exact scale and honor cancellation.');
}
const source=await fs.readFile(path.join(root,'cloudflare/published81/pdf-portfolio-raster.mjs'),'utf8');
const report={passed:true,recordedAt:new Date().toISOString(),evidenceType:'deterministic-dom-and-renderer-doubles',sourceSha256:crypto.createHash('sha256').update(source).digest('hex'),checks,limits:['These are lifecycle/caching checks, not real canvas pixel or PDF rendering acceptance.','The actual three-page study and independent Poppler comparison are separate evidence.','No hosted identity, physical print or full 245-page size is established.']};
await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
