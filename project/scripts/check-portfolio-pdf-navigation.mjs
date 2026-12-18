import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {parse} from 'acorn';
import {appendPortfolioNavigation} from '../cloudflare/published81/pdf-portfolio-navigation.mjs';
import {schoolPortfolioRoutes} from '../cloudflare/published81/portfolio-api.mjs';
import referenceLinks from '../cloudflare/published81/portfolio-reference-links.json' with {type:'json'};
import {isPortfolioStaticPath,PORTFOLIO_STATIC_FILES} from '../cloudflare/published81/portfolio-static-assets.mjs';

const root=path.resolve(import.meta.dirname,'..'),source=path.join(root,'cloudflare/published81');
const previousPdfLib=globalThis.PDFLib;
// Execute the exact shipped UMD library in this realm, so its Array/Uint8Array
// guards exercise real export inputs rather than cross-realm VM substitutes.
vm.runInThisContext(await fs.readFile(path.join(root,'static-snapshot/assets/vendor/pdf-lib.min.js'),'utf8'),{filename:'nafes-pdf-lib-fixture.js'});
const PDFLib=globalThis.PDFLib;

function rect(left,top,right,bottom){return {left,top,right,bottom,width:right-left,height:bottom-top};}
function link(href,boxes,fallback=false){
 const node={href,getAttribute:name=>name==='href'?href:null,getBoundingClientRect:()=>boxes[0]};
 if(!fallback)node.getClientRects=()=>boxes;return node;
}
function leaf(index,{id='',ids=[],anchors=[],school=true}={}){
 const top=70+index*1140,left=120;
 return {id,ids,anchors,input:{id:'retained-input-'+index,value:'unchanged'},classList:{contains:name=>school&&name==='nafs-portfolio-pdf-page'},
  getBoundingClientRect:()=>rect(left,top,left+794,top+1123),
  querySelectorAll(selector){
   if(selector==='[id]')return ids.map(id=>({id})).concat(this.input);
   if(selector==='a[href^="#"]')return this.anchors.filter(a=>a.href.startsWith('#'));
   throw Error('Unexpected DOM access: '+selector);
  }};
}
async function freshPdf(count=3){const pdf=await PDFLib.PDFDocument.create();for(let i=0;i<count;i++)pdf.addPage([595.28,841.89]);return pdf;}
function annotations(pdf,page){const list=page.node.Annots();return list?Array.from({length:list.size()},(_,i)=>pdf.context.lookup(list.get(i))):[];}
function sourceFunction(text,name){
 const ast=parse(text,{sourceType:'module',ecmaVersion:'latest'});
 const node=ast.body.find(n=>n.type==='ExportNamedDeclaration'&&n.declaration?.type==='FunctionDeclaration'&&n.declaration.id.name===name)?.declaration;
 assert(node,'Missing exported function '+name);return text.slice(node.start,node.end);
}
class Element {
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.value='';this._text='';}
 set textContent(value){this._text=String(value);this.children=[];}
 get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}
 set innerHTML(_value){throw Error('Archive references must not parse HTML');}
 append(...nodes){this.children.push(...nodes);}
}
const document={createElement:tag=>new Element(tag)};
const checks=[];
try{
 const pdf=await freshPdf(),pdfPages=pdf.getPages();
 const external=pdf.context.obj({Type:PDFLib.PDFName.of('Annot'),Subtype:PDFLib.PDFName.of('Link'),Rect:[1,1,20,20],A:pdf.context.obj({S:PDFLib.PDFName.of('URI'),URI:PDFLib.PDFString.of('https://etec.gov.sa/ar/programs/nafs')})});
 pdfPages[0].node.addAnnot(pdf.context.register(external));
 const pages=[leaf(0,{id:'cover'}),leaf(1,{ids:['هدف','ambiguous']}),leaf(2,{ids:['chapter','ambiguous']})];
 const box=pages[0].getBoundingClientRect(),last=pages[2].getBoundingClientRect();
 pages[0].anchors=[
  link('#chapter',[rect(box.left-20,box.top-20,box.right+30,box.bottom+30)]),
  link('#'+encodeURIComponent('هدف'),[rect(box.left+10,box.top+20,box.left+100,box.top+35),rect(box.left+10,box.top+40,box.left+130,box.top+55)]),
  link('#missing',[rect(130,80,160,100)]),link('#%zz',[rect(130,80,160,100)]),link('#ambiguous',[rect(130,80,160,100)]),
  link('#chapter',[rect(NaN,80,160,100)]),link('#chapter',[rect(box.right+50,80,box.right+70,100)]),
  link('https://example.test/untouched',[rect(130,80,160,100)]),link('#',[rect(130,80,160,100)]),
  link('#chapter',[rect(box.left+20,box.top+60,box.left+160,box.top+90)],true),
 ];
 pages[2].anchors=[link('#cover',[rect(last.left+10,last.top+10,last.left+100,last.top+30)])];
 const before=JSON.stringify(pages);
 const result=appendPortfolioNavigation(pdf,pages);
 assert.deepEqual(result,{applied:true,added:5,unresolved:3,invalidRects:2});
 assert.equal(JSON.stringify(pages),before,'DOM inputs were mutated');
 assert.equal(annotations(pdf,pdfPages[0]).length,5);assert.equal(annotations(pdf,pdfPages[2]).length,1);
 const restored=await PDFLib.PDFDocument.load(await pdf.save()),restoredPages=restored.getPages();
 const first=annotations(restored,restoredPages[0]),back=annotations(restored,restoredPages[2]);
 assert.equal(first[0].get(PDFLib.PDFName.of('A')).get(PDFLib.PDFName.of('URI')).decodeText(),'https://etec.gov.sa/ar/programs/nafs');
 const internal=first.slice(1).concat(back);
 assert.equal(internal.length,5);
 for(const annotation of internal){
  assert.equal(annotation.get(PDFLib.PDFName.of('A')),undefined);
  const destination=annotation.get(PDFLib.PDFName.of('Dest'));
  assert.equal(destination.get(1).toString(),'/Fit');
  assert(restoredPages.some(p=>p.ref.toString()===destination.get(0).toString()));
  const box=annotation.get(PDFLib.PDFName.of('Rect')).asArray().map(n=>n.asNumber());
  assert(box.every(Number.isFinite));assert(box[0]>=0&&box[1]>=0&&box[2]<=595.28+1e-7&&box[3]<=841.89+1e-7);assert(box[2]>box[0]&&box[3]>box[1]);
 }
 assert.equal(first[1].get(PDFLib.PDFName.of('Dest')).get(0).toString(),restoredPages[2].ref.toString());
 assert.equal(first[2].get(PDFLib.PDFName.of('Dest')).get(0).toString(),restoredPages[1].ref.toString());
 assert.equal(back[0].get(PDFLib.PDFName.of('Dest')).get(0).toString(),restoredPages[0].ref.toString());
 const clipped=first[1].get(PDFLib.PDFName.of('Rect')).asArray().map(n=>n.asNumber());
 assert.deepEqual(clipped,[0,0,595.28,841.89]);
 checks.push('Real PDFLib serialization retained five internal Dest/Fit links across three pages, clipping and wrapped rectangles; external URI and DOM inputs unchanged');

 const untouched=await freshPdf();
 assert.equal(appendPortfolioNavigation(untouched,[leaf(0),leaf(1,{school:false}),leaf(2)]).applied,false);
 assert.equal(untouched.getPages().reduce((n,p)=>n+annotations(untouched,p).length,0),0);
 assert.throws(()=>appendPortfolioNavigation(awaitlessPdf(),pages),/لم تكتمل/);
 function awaitlessPdf(){return {getPages:()=>[]};}
 checks.push('Generic/mixed pages are untouched; incomplete output pages rejected before mutation');

 const sectionKeys=new Set(['overview','goals','groups','skills','guides','preparation','mock','answer','worksheets','procedure','remediation','enrichment','evidence','conclusion']);
 assert.equal(referenceLinks.links.length,13);assert.equal(referenceLinks.sourceVisibility,'access_not_verified');
 assert.equal(new Set(referenceLinks.links.map(l=>l.id)).size,13);
 for(const resource of referenceLinks.links){
  const url=new URL(resource.href);assert.equal(url.hostname,'drive.google.com');assert.equal(url.protocol,'https:');assert(!url.search&&!url.hash&&!url.username&&!url.password&&!url.port);
  assert(resource.sections.length&&resource.sections.every(s=>sectionKeys.has(s)));assert(resource.grades.every(g=>['g3','g6','g9'].includes(g)));
  assert(!Object.keys(resource).some(k=>/token|permissions|download|auth/i.test(k)));
 }
 assert(!isPortfolioStaticPath('/portfolio-reference-links.json'));
 assert(!PORTFOLIO_STATIC_FILES.includes('portfolio-reference-links.json'));
 let responses=0,authorized=false;
 const routes=schoolPortfolioRoutes({requireAccess:async(_db,_account,_school,role)=>{assert.equal(role,'director');if(!authorized)throw Error('forbidden');return {sql:'1',values:[]};},response:value=>{responses++;return value;},fail:()=>{throw Error('Unexpected fail');}});
 const args=[null,{},null,'school',null,new URL('https://local.test/api/school/portfolio?view=reference-materials')];
 await assert.rejects(routes['GET portfolio'](...args),/forbidden/);assert.equal(responses,0);
 authorized=true;const payload=await routes['GET portfolio'](...args);assert.equal(payload.sourceLinks.length,13);assert.equal(responses,1);
 checks.push('Thirteen canonical archive links remain protected by director access and excluded from static routing');

 const builder=await fs.readFile(path.join(source,'portfolio-builder.js'),'utf8');
 const select=vm.runInNewContext('('+sourceFunction(builder,'selectPortfolioSourceLinks')+')');
 assert.equal(select(referenceLinks.links,{grade:'g3',keys:['mock']}).length,1);
 assert.equal(select(referenceLinks.links,{grade:'g6',keys:['mock']})[0].id,'1pK5f7pI51hzBrOveBtua2NBS6fruaA3Q');
 assert.equal(select(referenceLinks.links,{grade:'g9',keys:['mock']})[0].id,'1NorNQyKUeeAWsP0SZ6HMIIFwrzb8tB5E');
 assert.equal(select(referenceLinks.links,{keys:['mock']}).length,3);
 assert.equal(select(referenceLinks.links,{keys:['procedure']}).length,3);
 assert.equal(select(referenceLinks.links,{keys:[...sectionKeys],learner:true}).length,0);
 assert.equal(select(referenceLinks.links,{grade:'g4',keys:['mock']}).length,0);
 checks.push('Grade/selected-section filtering preserves only the matching mock folder and no learner archive links');

 const publication=await fs.readFile(path.join(source,'portfolio-publication.js'),'utf8');
 const append=vm.runInNewContext('('+sourceFunction(publication,'appendArchiveReferences')+')',{URL,Number});
 const learner=new Element('section');append(document,learner,'mock',{teacher:false,scope:{grade:'g3'},sourceLinks:referenceLinks.links});assert.equal(learner.children.length,0);
 const teacher=new Element('section');append(document,teacher,'mock',{teacher:true,scope:{grade:'g3'},sourceLinks:referenceLinks.links});
 assert(teacher.textContent.includes('مراجع أرشيفية'));assert(teacher.textContent.includes('غير متحققة'));assert(teacher.textContent.includes('الثالث الابتدائي'));assert(!teacher.textContent.includes('السادس الابتدائي'));
 const answer=new Element('section');append(document,answer,'answer',{teacher:true,scope:{grade:'g3'},sourceLinks:referenceLinks.links});assert(answer.textContent.includes('1445 هـ'));
 const unsafe=new Element('section');append(document,unsafe,'mock',{teacher:true,scope:{grade:'g3'},sourceLinks:[{...referenceLinks.links[5],href:'javascript:alert(1)'}]});assert.equal(unsafe.children.length,0);
 checks.push('Archive section is teacher-only, permissions are explicit, 1445 source is dated, and invalid URI is rejected');
 console.log(JSON.stringify({passed:true,kind:'Isolated real PDFLib save/reopen and DOM geometry/source fixtures; no browser download or public-sharing claim',internalLinks:5,protectedResources:13,checks},null,2));
}catch(error){console.error(error.stack);process.exitCode=1;}
finally{if(previousPdfLib===undefined)delete globalThis.PDFLib;else globalThis.PDFLib=previousPdfLib;}
