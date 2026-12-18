import {createHash} from 'node:crypto';
import {parse} from 'acorn';
import {PAPER_LAYOUT_STYLE,renderPaperLayout,mountPaperControls,refreshPaperControls,paperPreviewSignature,invalidatePaperPreview,paperDisplayTitle} from './paper-layouts.mjs';

const sha=s=>createHash('sha256').update(s).digest('hex');
const propertyName=node=>node?.key?.name??node?.key?.value;
function walk(node,fn){if(!node||typeof node!=='object')return;if(typeof node.type==='string')fn(node);for(const v of Object.values(node)){if(Array.isArray(v))v.forEach(n=>walk(n,fn));else if(v&&typeof v==='object')walk(v,fn);}}

// Composes after patchPublic81Pdf. Recovery modules remain byte-identical.
export function patchPublic81Easy(source){
  const ast=parse(source,{ecmaVersion:'latest',sourceType:'module'}),assets=[];
  walk(ast,node=>{if(node.type==='Property'&&propertyName(node)==='/easy-client.js')assets.push(node);});
  if(assets.length!==1)throw Error('paper_layout_easy_asset_changed');
  const bodies=assets[0].value.properties.filter(p=>propertyName(p)==='body'&&typeof p.value.value==='string');
  if(bodies.length!==1)throw Error('paper_layout_easy_body_changed');
  const literal=bodies[0].value,original=literal.value,tree=parse(original,{ecmaVersion:'latest'}),functions=[];
  walk(tree,node=>{if(node.type==='FunctionDeclaration'&&node.id?.name==='paper')functions.push(node);});
  if(functions.length!==1)throw Error('paper_layout_paper_not_unique');
  const node=functions[0],oldPaper=original.slice(node.start,node.end);
  if(sha(oldPaper)!=='bec39370ea47e69cf7c9b645b5b42c199ef4b648f348da94565fc8d97f4bce7d')throw Error('paper_layout_original_paper_changed');
  const inserted='const PAPER_LAYOUT_STYLE='+JSON.stringify(PAPER_LAYOUT_STYLE)+';\n'+paperDisplayTitle.toString()+'\n'+renderPaperLayout.toString()+'\n'+paperPreviewSignature.toString()+'\n'+invalidatePaperPreview.toString()+'\n'+mountPaperControls.toString()+'\n'+refreshPaperControls.toString()+'\n'+oldPaper.replace('function paper(','function interactivePaper(')+`\nfunction paper(answer=false){return renderPaperLayout({draft,questions:selected,passages,answer,lowInk:document.querySelector('#easy-paper-settings')?._paperLowInk===true,formatText:math,renderVisual:q=>window.NafsQuestionVisuals?.render(q)||''});}`;
  let patched=original.slice(0,node.start)+inserted+original.slice(node.end);
  const replace=(a,b,count=1)=>{if(patched.split(a).length!==count+1)throw Error('paper_layout_client_boundary_changed: '+a);patched=patched.split(a).join(b);};
  replace('root.innerHTML=paper(false);','root.innerHTML=interactivePaper(false);');
  replace('function updatePreview(){\n if(!draft)return;','function updatePreview(){\n if(!draft)return;refreshPaperControls();');
  replace("const form=$('#easy-form');if(!form)return;","const form=$('#easy-form');if(!form)return;mountPaperControls();");
  replace("$('#easy-edit').onclick=()=>{if(exporting)return;step(1);","$('#easy-edit').onclick=()=>{if(exporting)return;invalidatePaperPreview(true);step(1);");
  replace("requestId:randomId()};remember();updatePreview();","paperLayout:document.querySelector('input[name=\"paper-layout\"]:checked')?.value||'sidebar',paperPurpose:document.querySelector('#easy-paper-purpose')?.value||'test',requestId:randomId()};remember();updatePreview();");
  replace('JSON.stringify([draft.requestId,draft.ids,draft.title,draft.school,draft.teacher])','paperPreviewSignature()',2);
  replace("title:draft.title+(answer?' — نموذج الإجابة':''),filename:(answer?'نموذج إجابة — ':'')+draft.title", "title:paperDisplayTitle(draft)+(answer?' — نموذج الإجابة':''),filename:(answer?'نموذج إجابة — ':'')+paperDisplayTitle(draft)");
  replace("version:'deferred-outcome-v1',choose,paper,","version:'paper-layouts-v1',choose,paper,interactivePaper,");
  parse(patched,{ecmaVersion:'latest'});
  const code=source.slice(0,literal.start)+JSON.stringify(patched)+source.slice(literal.end);
  parse(code,{ecmaVersion:'latest',sourceType:'module'});
  return {code,manifest:{id:'public81-paper-layouts-v1',assetPath:'/easy-client.js',inputSha256:sha(original),outputSha256:sha(patched),layouts:['classic','sidebar','mono'],sharedPrintAndPdfMarkup:true,studentBubblesBlank:true,teacherKeySeparate:true,originalModulesModified:false}};
}
