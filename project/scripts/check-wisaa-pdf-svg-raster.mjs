#!/usr/bin/env node
// A narrow regression for SVG images omitted by html2canvas's capability gate.
// Runs the real download entry point with synthetic DOM geometry, native local
// SVG/PNG decoding, and the bundled PDF writer. The page-capture adapter models
// the library's SVG-disabled branch; this is not a Chrome/CSS acceptance test.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {parse} from 'acorn';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {execFileSync} from 'node:child_process';

const project=path.resolve(import.meta.dirname,'..');
const dir=path.join(project,'cloudflare/published81/wisaa/visual-assets');
const out=path.resolve(process.argv.find(a=>a.startsWith('--out='))?.slice(6)||path.join(project,'../evidence/pdf-svg-raster'));
const before=process.argv.find(a=>a.startsWith('--before='))?.slice(9);
await fs.mkdir(out,{recursive:true});
const source=await fs.readFile(path.join(dir,'wisaa-create-pdf.js'),'utf8');
const vendor=await fs.readFile(path.join(dir,'vendor-html2canvas-wisaa.min.js'),'utf8');
const paperFixture=await fs.readFile(path.join(project,'scripts/check-wisaa-paper-v10.mjs'),'utf8');
const nodeDeclaration=parse(paperFixture,{ecmaVersion:'latest',sourceType:'module'}).body.find(n=>n.type==='ClassDeclaration'&&n.id.name==='Node');
assert.ok(nodeDeclaration,'The shared synthetic DOM harness must be available');
const nodeContext=vm.createContext({});
vm.runInContext(paperFixture.slice(nodeDeclaration.start,nodeDeclaration.end)+'; globalThis.DomNode=Node;',nodeContext);
const DomNode=nodeContext.DomNode;
const pdfContext=vm.createContext({Uint8Array,Uint16Array,Uint32Array,Int32Array,ArrayBuffer,Array,Date,setTimeout,clearTimeout});
vm.runInContext(await fs.readFile(path.join(project,'static-snapshot/assets/vendor/pdf-lib.min.js'),'utf8'),pdfContext);
const PDFLib=pdfContext.PDFLib;
const triangle='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 180"><path d="M150 15 L20 160 L280 160 Z" fill="none" stroke="#111" stroke-width="5"/></svg>';
const svgUri='data:image/svg+xml;base64,'+Buffer.from(triangle).toString('base64');
const checks=[];
async function check(id,name,run){try{const detail=await run();checks.push({id,name,status:detail?.notRun?'not_run':'pass',detail});console.log((detail?.notRun?'SKIP ':'PASS ')+id+' '+name);}catch(error){checks.push({id,name,status:'fail',error:error.stack||String(error)});console.error('FAIL '+id+' '+error.message);}}

function pixelReport(pdfFile){
  // Render the saved PDF itself, not the PNG submitted to embedPng. A white
  // page, unused embedded image, or wrong-page placement fails this check.
  const code=`import fitz,json,sys\nd=fitz.open(sys.argv[1])\nr=[]\nfor p in d:\n pix=p.get_pixmap(matrix=fitz.Matrix(1,1),alpha=False)\n b=pix.samples\n # This interior excludes the separately drawn page frame.\n ink=sum(1 for y in range(35,pix.height-35) for x in range(35,pix.width-35) if min(b[(y*pix.width+x)*pix.n:(y*pix.width+x)*pix.n+3])<220)\n r.append({'page':p.number+1,'interiorInkPixels':ink,'framePaths':len(p.get_drawings())})\nprint(json.dumps(r))`;
  return JSON.parse(execFileSync('python',['-c',code,pdfFile],{encoding:'utf8'}));
}

async function downloadFixture(runtime,{name,sourceUri=svgUri,boxWidth=220,boxHeight=132,failContext=false,failPngDecode=false}={}){
  const state={downloads:0,pdfBytes:null,frames:[],captures:[],rasterPngs:[]};
  class Node extends DomNode {
    constructor(tag,text=''){super(tag,text);this.naturalHeight=1;this.boxWidth=boxWidth;this.boxHeight=boxHeight;}
    set src(value){
      this._src=String(value);this.complete=false;
      const pending=failPngDecode&&this._src.startsWith('data:image/png;')?Promise.reject(new Error('Synthetic PNG decoder failure')):loadImage(this._src);
      this._decoded=pending.then(image=>{this._image=image;this.naturalWidth=image.width;this.naturalHeight=image.height;this.complete=true;return image;});
      this._decoded.catch(()=>{});
    }
    get src(){return this._src||'';}
    get currentSrc(){return this.src;}
    decode(){return this._decoded||Promise.resolve();}
    cloneNode(deep){
      const n=new Node(this.tagName,this._text);n.nodeType=this.nodeType;n.className=this.className;n.attrs={...this.attrs};Object.assign(n.style,this.style);n.fixedHeight=this.fixedHeight;n.boxWidth=this.boxWidth;n.boxHeight=this.boxHeight;
      for(const key of ['hidden','id','alt','title'])if(this[key]!==undefined)n[key]=this[key];
      if(this._src)n.src=this._src;
      if(deep)this.childNodes.forEach(child=>n.appendChild(child.cloneNode(true)));
      return n;
    }
    get height(){if(this.classList.contains('cp-pdf-sheet'))return 1123;return super.height;}
    getBoundingClientRect(){const b=super.getBoundingClientRect();return this.tagName==='IMG'?{...b,left:250,right:250+this.boxWidth,top:b.top+100,bottom:b.top+100+this.boxHeight,width:this.boxWidth,height:this.boxHeight}:b;}
  }
  function canvas(width=1,height=1,conversion=false){
    const c=createCanvas(width,height),getContext=c.getContext.bind(c),context=getContext('2d');
    c.getContext=kind=>{
      assert.equal(kind,'2d');if(conversion&&failContext)return null;
      return new Proxy(context,{get(target,key){if(key==='drawImage')return (image,...args)=>target.drawImage(image._image||image,...args);const value=target[key];return typeof value==='function'?value.bind(target):value;},set(target,key,value){target[key]=value;return true;}});
    };
    const encode=c.toDataURL.bind(c);
    c.toDataURL=type=>{const uri=encode(type);if(conversion)state.rasterPngs.push({width:c.width,height:c.height,uri});return uri;};
    c.toBlob=(callback,type)=>callback(new Blob([c.toBuffer(type)],{type}));
    return c;
  }
  const root=new Node('main'),button=new Node('button'),status=new Node('p'),paper=new Node('section');
  paper.className='cp-paper cp-paper--saudi cp-paper--border';paper.setAttribute('data-exam-font','naskh');
  const first=new Node('div','First synthetic page');first.className='cp-q';first.fixedHeight=400;first.setAttribute('data-qid','first');
  const second=new Node('div','Triangle question');second.className='cp-q';second.fixedHeight=400;second.setAttribute('data-qid','triangle');
  const image=new Node('img');image.src=sourceUri;image.style.width=boxWidth+'px';image.style.height='auto';image.style.objectFit='contain';image.setAttribute('data-required-image','1');image.alt='شكل هندسي';image.fixedHeight=boxHeight;
  await image.decode();second.append(image);paper.append(first,second);root.append(paper);
  const document={createElement(tag){if(tag==='canvas')return canvas(1,1,true);const n=new Node(tag);if(tag==='a')n.click=()=>state.downloads++;return n;},getElementById:id=>({'cp-root':root,'cp-pdf':button,'cp-pdf-status':status}[id]||null),body:new Node('body'),head:new Node('head'),fonts:{ready:Promise.resolve()},title:'SVG image regression',readyState:'complete',addEventListener(){}};
  document.body.append(root,button,status);
  const window={PDFLib:{...PDFLib,PDFDocument:{create:async()=>{
    const doc=await PDFLib.PDFDocument.create(),addPage=doc.addPage.bind(doc),save=doc.save.bind(doc);
    doc.addPage=size=>{const page=addPage(Array.from(size)),draw=page.drawRectangle.bind(page),index=doc.getPageCount()-1;state.frames[index]=0;page.drawRectangle=value=>{state.frames[index]++;draw(value);};return page;};
    doc.save=async()=>{const bytes=await save();state.pdfBytes=bytes;return bytes;};return doc;
  }}},html2canvas:async(target,options)=>{
    const c=canvas(Math.ceil(794*options.scale),Math.ceil(1123*options.scale)),ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
    const pageBox=target.getBoundingClientRect();const images=target.querySelectorAll('img');
    const capture={questionIds:Array.from(target.querySelectorAll('.cp-q'),q=>q.getAttribute('data-qid')),images:[]};
    for(const img of images){
      const b=img.getBoundingClientRect();capture.images.push({source:img.src.slice(0,30),converted:img.getAttribute('data-pdf-rasterized-svg'),width:b.width,height:b.height,intrinsicWidth:img.naturalWidth,intrinsicHeight:img.naturalHeight});
      // Match the shipped library's capability-false path: SVG is skipped,
      // ordinary PNG is drawn. The exact vendor gate is tested separately.
      if(/^data:image\/svg\+xml/i.test(img.src))continue;
      await img.decode();const ratio=Math.min(b.width/img.naturalWidth,b.height/img.naturalHeight),w=img.naturalWidth*ratio,h=img.naturalHeight*ratio;
      ctx.drawImage(img, (b.left-pageBox.left+(b.width-w)/2)*options.scale,(b.top-pageBox.top+(b.height-h)/2)*options.scale,w*options.scale,h*options.scale);
    }
    state.captures.push(capture);return c;
  }};
  window.html2canvas.wisaaArabicRunFix='same-line-v1';
  class LocalURL extends URL{static createObjectURL(){return 'blob:local-svg-regression';}static revokeObjectURL(){}}
  const context=vm.createContext({window,document,URL:LocalURL,URLSearchParams,Blob,Uint8Array,ArrayBuffer,Array,Map,WeakMap,Set,location:{search:'',href:'https://local.example/print'},setTimeout(){return 1;},getComputedStyle(){return {getPropertyValue(){return '#111827';}};}});
  vm.runInContext(runtime,context,{filename:'wisaa-create-pdf.js'});await window.WisaaDirectPdf.download();
  assert.equal(image.src,sourceUri,'Only disposable export clones may change image format');assert.equal(image.style.height,'auto');
  assert.equal(button.disabled,false);assert.equal(document.body.querySelectorAll('.cp-pdf-workspace').length,0,'Export workspace must be cleaned up');
  if(state.pdfBytes){state.file=path.join(out,name+'.pdf');await fs.writeFile(state.file,state.pdfBytes);state.pdfPixels=pixelReport(state.file);}
  return {...state,status:status.textContent,svgCount:root.getAttribute('data-pdf-raster-svg-count')};
}

await check('SVG-GATE','The shipped synchronous SVG probe can reject a valid image while admitting PNG',()=>{
  const tree=parse(vendor,{ecmaVersion:'latest'}),variables=new Map();let getter;
  function walk(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id?.name)variables.set(node.id.name,node);if(node.type==='Property'&&node.kind==='get'&&node.key.name==='SUPPORT_SVG_DRAWING')getter=node.value;for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}
  walk(tree);assert.ok(getter);
  const test=vm.createContext({Xr:{},Image:class{set src(value){this.source=value;}},document:{createElement(){return {getContext(){return {drawImage(){throw new Error('SVG decode has not completed');}};}};}}});
  vm.runInContext("Object.defineProperty(Xr,'SUPPORT_SVG_DRAWING',{configurable:true,get:function()"+vendor.slice(getter.body.start,getter.body.end)+"});",test);
  for(const name of ['kn','Wn','Pn']){const declaration=variables.get(name);assert.ok(declaration,name);vm.runInContext('var '+vendor.slice(declaration.start,declaration.end)+';',test);}
  assert.equal(test.Pn(svgUri),false);assert.equal(test.Pn('data:image/png;base64,AA=='),true);
  assert.ok(vendor.includes('this.has(A)||(Yn(A)||Pn(A))'),'The actual cache uses this capability gate');
  return {svgAdmission:false,pngAdmission:true,scope:'Controlled asynchronous image-decoder state; not a Chrome feature measurement'};
});
await check('SVG-BEFORE','The previous download path produces a blank question image under the SVG-disabled capture branch',async()=>{
  if(!before)return {notRun:true,reason:'Pass --before=<captured wisaa-create-pdf.js> to replay the old path'};
  const result=await downloadFixture(await fs.readFile(before,'utf8'),{name:'before-svg-omission'});
  assert.equal(result.downloads,1);assert.equal(result.captures.length,2);assert.equal(result.pdfPixels[1].interiorInkPixels,0);
  return {pdf:result.file,pages:result.pdfPixels};
});
await check('SVG-PDF','The actual download path puts triangle pixels on page two of the saved PDF without changing question order or frame',async()=>{
  const result=await downloadFixture(source,{name:'after-svg-visible'});
  assert.equal(result.downloads,1);assert.equal(result.svgCount,'1');assert.deepEqual(result.captures.map(c=>c.questionIds),[['first'],['triangle']]);
  assert.equal(result.captures[1].images[0].converted,'1');assert.deepEqual(result.frames,[2,2]);
  assert.ok(result.pdfPixels[1].interiorInkPixels>500,'Saved PDF must contain the triangle, not only an embedded unused image');assert.equal(result.pdfPixels[0].interiorInkPixels,0);
  assert.ok(result.pdfPixels.every(page=>page.framePaths===2));
  return {pdf:result.file,pages:result.pdfPixels,box:result.captures[1].images[0]};
});
await check('SVG-ASPECT','A constrained image box keeps its authored size and the intrinsic SVG aspect ratio',async()=>{
  const result=await downloadFixture(source,{name:'after-svg-constrained',boxWidth:220,boxHeight:70});
  assert.equal(result.downloads,1);const image=result.captures[1].images[0];assert.equal(image.width,220);assert.equal(image.height,70);assert.ok(Math.abs(image.intrinsicWidth/image.intrinsicHeight-300/180)<.01);assert.ok(result.pdfPixels[1].interiorInkPixels>150);
  return {box:image,pages:result.pdfPixels};
});
await check('SVG-FAIL-CANVAS','A failed native raster context prevents saving or downloading a deficient PDF',async()=>{
  const result=await downloadFixture(source,{name:'must-not-exist-context',failContext:true});assert.equal(result.downloads,0);assert.equal(result.pdfBytes,null);assert.match(result.status,/لم يُنزّل ملف ناقص/);return {downloads:0,status:result.status};
});
await check('SVG-FAIL-DECODE','A failed PNG decode prevents the capture engine from silently omitting the prepared image',async()=>{
  const result=await downloadFixture(source,{name:'must-not-exist-decode',failPngDecode:true});assert.equal(result.downloads,0);assert.equal(result.pdfBytes,null);assert.match(result.status,/لم يُنزّل ملف ناقص/);return {downloads:0,status:result.status};
});
const receipt={scope:'Actual source download entry, synthetic DOM geometry, local native SVG/PNG codec and actual bundled PDF writer; saved PDF rasterized with PyMuPDF. Capture adapter intentionally models the vendor SVG-disabled branch. Browser/CSS and deployed acceptance remain separate.',sourceSha256:createHash('sha256').update(source).digest('hex'),vendorSha256:createHash('sha256').update(vendor).digest('hex'),workerSha256:createHash('sha256').update(await fs.readFile(path.join(project,'dist/public-draft/worker.js'))).digest('hex'),summary:{passed:checks.filter(c=>c.status==='pass').length,failed:checks.filter(c=>c.status==='fail').length,notRun:checks.filter(c=>c.status==='not_run').length},checks};
await fs.writeFile(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt.summary));if(receipt.summary.failed)process.exitCode=1;
