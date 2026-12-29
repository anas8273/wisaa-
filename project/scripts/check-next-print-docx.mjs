#!/usr/bin/env node
// Run after building local assets. No listener, account, network or printer.
// The old probes and their negative results are kept exactly as recorded.
// This independent check reads complete OOXML paragraphs and rendered pages.
import assert from 'node:assert/strict';
import {spawnSync,execFileSync} from 'node:child_process';
import {createHash, webcrypto} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {registerHooks} from 'node:module';
import vm from 'node:vm';
import path from 'node:path';
import {parse} from 'acorn';
import {createCanvas} from '@napi-rs/canvas';
import {createLocalPrintAssetsBinding} from './wisaa-local-print-assets.mjs';
import {extractDocxXmlEntries} from '../cloudflare/published81/wisaa/docx-export.mjs';
import * as QUESTION_PLAN from '../cloudflare/published81/wisaa/question-plan.mjs';
import {examPrintFontStatus} from '../cloudflare/published81/wisaa/exam-print-assets.mjs';
import {readJson,WisaaError} from '../cloudflare/published81/wisaa/wisaa-http.mjs';

if (!process.argv[2]) throw Error('Supply a local evidence directory');
const dir=path.resolve(process.argv[2]);
const docx=path.join(dir,'docx'), writer=path.join(dir,'writer');
for (const p of [docx,writer]) mkdirSync(p,{recursive:true});
const read=p=>readFileSync(p,'utf8');
const source=file=>read(path.join(import.meta.dirname,'../cloudflare/published81/wisaa',file));
const sha=b=>createHash('sha256').update(b).digest('hex');
const record=(file,data)=>writeFileSync(path.join(dir,file),JSON.stringify(data,null,2)+'\n');
const old=spawnSync(process.execPath,[path.join(import.meta.dirname,'check-r126-print-docx.mjs'),docx],{encoding:'utf8'});
writeFileSync(path.join(dir,'unmodified-89.log'),old.stdout+old.stderr);
assert.ok([0,1].includes(old.status),old.stderr);
const {results,written,failed}=JSON.parse(read(path.join(docx,'docx-report.json')));
assert.equal(results.length,89);
assert.equal(old.status,failed?1:0);
const probes=Object.fromEntries(results.map(r=>[r.id,r]));
for(const {id,sha256} of written) assert.equal(sha(readFileSync(path.join(docx,id+'.docx'))),sha256);
const withoutConsent=results.filter(r=>/^P04-(majalla|naskh|sans|traditional|arial)-/.test(r.id));
assert.equal(withoutConsent.length,20);
for(const r of withoutConsent) {
  assert.equal(r.code,'invalid_print_questions',r.id);
  assert.deepEqual(r.details.criticalErrors.map(q=>q.codes),[['language_mismatch']]);
}
for(const r of results) {
  if(withoutConsent.includes(r)) continue;
  if(r.id.includes('majalla')) {assert.equal(r.code,'missing_exam_font');continue;}
  if(!r.ok) {
    assert.match(r.id,/^P04-mixed-reviewed-naskh-/);
    assert.equal(r.code,'ERR_ASSERTION');
    assert.ok(r.error.includes("doc.includes('Which substance')"));
  }
  if(r.id.startsWith('P03-'))assert.ok(r.fullSchool&&r.genderLabel);
}
registerHooks({load(url,c,next){
  return url.endsWith('?raw')?{format:'module',source:'export default '+JSON.stringify(read(new URL(url))),shortCircuit:true}:next(url,c);
}});
const {handleApi}=await import('../cloudflare/published81/wisaa/feature-create.mjs');
const host='https://wisaa.test',env={ASSETS:{fetch:createLocalPrintAssetsBinding(host)}};
const status=await examPrintFontStatus(new Request(host),env);
assert.equal(status.portableDefault,'naskh');
assert.ok(!status.fonts.find(f=>f.key==='majalla').available);
const forms=async (items,modelId,keyStyle='separate',extras={})=>{
  const isKey=keyStyle!=='none';
  const opts={header:'saudi',school:'مدرسة التجارب',font:'arial',language:'ar',subject:'الرياضيات',grade:'الخامس الابتدائي',
    total:items.length, digits:'en', keyStyle,showExplain:true,...extras};
  const req=new Request(host+'/api/wisaa/create/'+(isKey?'key':'sheet')+'.docx',{method:'POST',headers:{Origin:host,'Content-Type':'application/json'},
    body:JSON.stringify({sheets:[{items}],title:'اختبار المراجعة',teacherApproved:true,includeKey:isKey,modelId,opts})});
  const bytes=await handleApi(req,env,{}, {readJson,WisaaError,binaryRes:b=>b});
  const xml=extractDocxXmlEntries(bytes),body=xml['word/document.xml'];
  const text=[...body.matchAll(/<w:t\b[^>]*>(.*?)<\/w:t>/gs)].map(m=>m[1]).join('\n');
  return {bytes,sha256:sha(bytes),text,metadata:xml['docProps/core.xml']};
};
const freshFiles=[];
function save(name,result) {
  writeFileSync(path.join(docx,name+'.docx'),result.bytes);
  freshFiles.push({id:name,sha256:result.sha256});
}
const wizard=source('create-wizard.js');
const ast=parse(wizard,{ecmaVersion:'latest',sourceType:'script'});
const requested=new Set(('fresh restoredPrintSettings newDocumentId documentModelId assessmentScopeSnapshot computeContentVersionId '+
  'draftCommitFingerprint captureDraftState draftOperationCurrent fnv1aHex authoredFormsReviewSnapshot round2 copyQuestionData '+
  'reviewContextTokens reviewInvalidationMessage questionReviewCurrent requestWord commitSingleQuestionReplacement '+
  'onContentMutated ensureOptionIdentity normStemForDup').split(' '));
const declarations=[];
function collect(node) {
  if(!node||typeof node!=='object')return;
  if(node.type==='FunctionDeclaration' && requested.delete(node.id.name))declarations.push(wizard.slice(node.start,node.end));
  for(const v of Object.values(node)) if(Array.isArray(v))v.forEach(collect);else collect(v);
}
collect(ast);
assert.deepEqual([...requested],[]);
const ctx=vm.createContext({QUESTION_PLAN,window:{},document:{},URL,TextEncoder,Uint8Array,ar:String,crypto:webcrypto,
  gradeId:()=>'grade_5',examLanguage:()=>'ar',examDifficultyMix:()=>null,includedItems:()=>ctx.S.items,
  rerender(){},mixedBankDraftAR5:()=>false,curriculumCheckNeeded:()=>false,questionMediaIssues:()=>[],
  CHECKS:['reviewed'],draftOperationSequence:0,draftOwner:'fixture',setTimeout,clearTimeout,AbortController,
  portablePrintFont:status.portableDefault,$:()=>null});
vm.runInContext(source('create-paper.js'),ctx);ctx.P=ctx.window.WisaaPaper;
vm.runInContext(declarations.join('\n'),ctx);
let restored=0;
for(const r of results.filter(r=>r.id.startsWith('P03-')||r.id.startsWith('P04-mixed-reviewed-'))){
  const a=r.id.split('-');
  const settings=a[0]==='P03'?{headerLayout:a[1],studentGender:a[2]}:{font:a[3],textSize:a[4],orientation:a[5]};
  const after=ctx.restoredPrintSettings(JSON.parse(JSON.stringify(settings)));
  for(const [k,v] of Object.entries(settings))assert.equal(after[k],v);
  restored++;
}
assert.equal(restored,38);
assert.equal(ctx.restoredPrintSettings({font:'majalla',automaticFont:true}).font,'naskh');
const math={id:'arithmetic_1',type:'numeric',stem:'ما ناتج 6 + 4؟',answerKey:'10',points:1};
ctx.S=ctx.fresh();Object.assign(ctx.S,{items:[math],title:'اختبار المراجعة',subject:'math'});ctx.S.print.total=1;
const approve=()=>{ctx.S.reviewContentVersion=ctx.computeContentVersionId(true);ctx.S.checks={0:true};assert.ok(ctx.questionReviewCurrent());};
approve();
const oldId=ctx.documentModelId();
let deliver;
ctx.api=()=>new Promise(resolve=>{deliver=resolve;});
const pending=ctx.requestWord('/api/wisaa/create/key.docx',{});
const obsolete=await forms(ctx.S.items,oldId);
assert.match(obsolete.text,/\b10\b/);
ctx.commitSingleQuestionReplacement(0,math,{...math,stem:'ما ناتج 15 + 25؟'},'تعديل',true);
assert.equal(ctx.questionReviewCurrent(),false);
assert.equal(ctx.S.items[0].answerKey,undefined);
deliver({ok:true,blob:obsolete.bytes});
await assert.rejects(pending,/لم يُنزّل الإصدار القديم/);
const changed=ctx.S.items[0];ctx.commitSingleQuestionReplacement(0,changed,{...changed,answerKey:'40'},'تعديل',false);
approve();const currentId=ctx.documentModelId();assert.notEqual(currentId,oldId);
assert.ok(obsolete.metadata.includes(oldId));
for(const style of ['separate','inplace','none']) {
  ctx.api=()=>forms(ctx.S.items,currentId,style);
  const result=await ctx.requestWord('/api/wisaa/create/'+(style==='none'?'sheet':'key')+'.docx',{});
  assert.ok(result.metadata.includes(currentId));
  assert.ok(!result.metadata.includes(oldId));
  assert.doesNotMatch(result.text,/\b10\b/);
  if(style==='none')assert.doesNotMatch(result.text,/\b40\b/);
  else assert.match(result.text,/\b40\b/);
  save('W01-'+style,result);
}
const a='مُحَمَّد',b='مُحَمَّد';assert.notEqual(a,b);assert.equal(a.normalize('NFC'),b.normalize('NFC'));
const first={id:'arabic_1',type:'mcq',stem:'مَاذَا شَرِبَ '+a+'؟',options:['العصير','الماء','الحليب','الشاي'],answerKey:'الماء',correctIndex:1,points:1};
ctx.S.items=[ctx.ensureOptionIdentity({...first},0)];
const changedStem=first.stem.replace(a,b);
assert.equal(ctx.normStemForDup(first.stem),ctx.normStemForDup(changedStem));
const q=ctx.S.items[0];
ctx.commitSingleQuestionReplacement(0,q,{...q,stem:changedStem,options:[...q.options].reverse(),correctIndex:2},'تعديل',false);
const reopened=JSON.parse(JSON.stringify(ctx.S)).items;
assert.equal(reopened.length,1);assert.equal(reopened[0].id,q.id);
assert.equal(reopened[0].correctOptionId,'opt_2');
assert.deepEqual([...ctx.P.keyIndexes(reopened[0])],[2]);
for(const style of ['none','separate']) {
  const result=await forms(reopened,ctx.documentModelId(),style,{subject:'لغتي'});
  if(style==='none')assert.ok(result.text.normalize('NFC').includes(first.stem.normalize('NFC')));
  else {assert.ok(result.text.includes('الماء'));assert.ok(result.text.includes('ج'));}
  save('W02-'+style,result);
}
const canvas=createCanvas(260,520);canvas.getContext('2d').fillRect(5,5,250,510);
const interrupted=[];
for (const kind of ['png','jpeg']) {
  const raw=canvas.toBuffer('image/'+kind);
  for(const cut of [0,32]) {
    const src='data:image/'+kind+';base64,'+raw.subarray(0,raw.length-cut).toString('base64');
    const item={...q,media:{type:'image',src,alt:'اختبار انقطاع الصورة'}};
    const run=()=>forms([item],currentId,'none',{subject:'لغتي'});
    if(!cut) await run();
    else {await assert.rejects(run,e=>e.status===422&&e.code==='print_image_unavailable');interrupted.push(kind);}
  }
}
const receipt={legacy:{probes:results.length,failed,files:written.length},unreviewed:withoutConsent.length,unavailable:results.filter(r=>r.code==='missing_exam_font').length,
  portable:status.portableDefault,restoredSettings:restored,interrupted,oldId,currentId,oldSha256:obsolete.sha256,oldDownload:'blocked',identity:{id:q.id,variants:[first.stem,changedStem],correctOptionId:reopened[0].correctOptionId,position:3},freshFiles};
record('docx-check.json',receipt);
console.log(JSON.stringify(receipt));

// UI-independent capture geometry. The vendor draws into the CSS content
// box, so test the content box rather than simply testing object-fit.
const pdfSource=source('visual-assets/wisaa-create-pdf.js');
const pdfTest=vm.createContext({});
for(const name of ['containRasterImage','checkPageBounds','overflows']) {
  const start=pdfSource.indexOf('function '+name+'(');
  assert.ok(start>0);
  vm.runInContext(pdfSource.slice(start,pdfSource.indexOf('\n  }',start)+4),pdfTest);
}
const box={width:325,height:181,left:10,right:335,top:10,bottom:191};
for(const ratio of [.5,2]) {
  const image={style:{objectFit:'contain'},naturalWidth:600*ratio,naturalHeight:600,getAttribute:()=> '1'};
  pdfTest.containRasterImage(image,box);
  const [y,x]=image.style.padding.split(' ').map(parseFloat);
  assert.ok(Math.abs((box.width-2*x)/(box.height-2*y)-ratio)<1e-6);
}
const content={clientWidth:500,clientHeight:700,scrollWidth:500,scrollHeight:700,getBoundingClientRect:()=>({top:0,bottom:700,left:0,right:500}),querySelectorAll:()=>[{getBoundingClientRect:()=>box}]};
pdfTest.checkPageBounds([{content}]);
box.right=505;assert.throws(()=>pdfTest.checkPageBounds([{content}]),/صور/);
box.right=335;content.scrollWidth=510;assert.throws(()=>pdfTest.checkPageBounds([{content}]),/عرض/);
record('pdf-geometry.json',{validatedRatios:[.5,2],clippedImage:'blocked',horizontalOverflow:'blocked',scope:'production functions on synthetic boxes'});

// Optional independent rendering. Requires local LibreOffice and PyMuPDF.
// Raster outputs from Writer do not certify desktop Word or browser print.
const names=[...written,...freshFiles].map(r=>r.id);
const render=process.argv.includes('--writer');
if(render){
  const docs=names.filter(n=>!n.includes('ar-control')&&!n.startsWith('P05')).map(n=>path.join(docx,n+'.docx'));
  const converted=execFileSync('soffice',['--headless','--convert-to','pdf','--outdir',writer,...docs],{encoding:'utf8',env:{...process.env,TMPDIR:dir}});
  writeFileSync(path.join(dir,'writer-conversion.log'),converted.split(dir+'/').join(''));
}
const inspection=String.raw`
from pathlib import Path
import hashlib,sys,zipfile,json,xml.etree.ElementTree as ET
here=Path(sys.argv[1]);render=sys.argv[2]=='true'
if render: import fitz
report=json.loads((here/'docx/docx-report.json').read_text())
tag='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
english='Which substance is a liquid at room temperature?'
arabic='مَا الْمَادَّةُ السَّائِلَةُ فِي دَرَجَةِ حَرَارَةِ الْغُرْفَةِ؟'
out=[]
for name in json.loads(sys.argv[3]):
 entry={'file':name}
 with zipfile.ZipFile(here/'docx'/(name+'.docx')) as z:
  assert not z.testzip()
  allxml={n:ET.fromstring(z.read(n)) for n in z.namelist() if n.endswith(('.xml','.rels'))}
  doc=allxml['word/document.xml']
  paragraphs=[(''.join(x.text or '' for x in p.iter(tag+'t')),p) for p in doc.iter(tag+'p')]
  entry['xmlParts']=len(allxml)
  if 'mixed-reviewed' in name:
   font,size,orientation=name.split('-')[-3:]
   en,=[p for t,p in paragraphs if english in t]
   ar,=[p for t,p in paragraphs if arabic in t]
   assert en.find('.//'+tag+'bidi').get(tag+'val')=='0'
   assert ar.find('.//'+tag+'bidi').get(tag+'val') is None
   expected='32' if size=='large' else {'naskh':'26','sans':'25'}.get(font,'23')
   assert all(p.find('.//'+tag+'szCs').get(tag+'val')==expected for p in [ar,en])
   page=doc.find('.//'+tag+'pgSz')
   margins=doc.find('.//'+tag+'pgMar')
   assert [margins.get(tag+k) for k in ['top','right','bottom','left']]==['680','680','850','680']
   assert (page.get(tag+'w')=='16838')==(orientation=='landscape')
   embedded=sum(n.startswith('word/fonts/') for n in z.namelist())
   assert embedded==(4 if font in ['sans','naskh'] else 0)
   entry.update(englishComplete=True,bidi=True,pt=int(expected)/2,embedded=embedded,orientation=orientation)
  if name.startswith('P02-'):
   marker=b'PRIVATE_KEY_MARKER_1'
   hits=[k for k in z.namelist() if marker in z.read(k)]
   assert bool(hits)==name.endswith('key')
   entry.update(docxMarkers=hits)
  if name.startswith('P07-'):
   expected=next(p['expected'] for p in report['results'] if p['id']==name)
   rel={x.attrib['Id']:x.attrib['Target'] for x in allxml['word/_rels/document.xml.rels']}
   figs=list(doc.iter(tag+'drawing'));assert len(figs)==5
   for figure,item in zip(figs,expected):
    alt=figure.find('.//{*}docPr').get('descr')
    r=figure.find('.//{*}blip').get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed')
    assert alt==item['alt'] and hashlib.sha256(z.read('word/'+rel[r])).hexdigest()==item['hash']
   entry['drawingRelationships']=len(figs)
 if render and 'ar-control' not in name and not name.startswith('P05'):
  f=here/'writer'/(name+'.pdf');d=fitz.open(f)
  entry.update(pdfSHA256=hashlib.sha256(f.read_bytes()).hexdigest(),pages=len(d))
  text='\n'.join(p.get_text() for p in d)
  if name.startswith('P02-'):
   streams=[i for i in range(1,d.xref_length()) if marker in (d.xref_stream(i) or b'') or marker.decode() in d.xref_object(i)]
   assert (marker.decode() in text)==name.endswith('key')
   if name.endswith('sheet'): assert not streams
   assert not d.get_ocgs() and not d.embfile_count()
   entry.update(pdfTextMarkers=text.count(marker.decode()),pdfStreamHits=streams,layers=len(d.get_ocgs()),attachments=d.embfile_count())
  if 'mixed-reviewed' in name:
   assert english in text and all((p.rect.width>p.rect.height)==('landscape' in name) for p in d)
  if name.startswith('P03-'):
   assert len(d)==1
   assert len(d[0].get_image_info())==int('yamal' in name)
  if name.startswith('P07-'):
   cards=[]
   for p in d:
    photos=p.get_image_info()
    words=p.get_text('words')
    heads=[w[1] for w in words if 'الملونة' in w[4]]
    ends=[w[1] for w in words if 'خمسة' in w[4]]
    assert len(photos)==len(heads)==len(ends),(name,p.number,heads,ends)
    pix=p.get_pixmap(matrix=fitz.Matrix(2,2))
    for i,img in enumerate(photos):
     x,y,r,b=img['bbox']
     assert 12<x<r<p.rect.width-12 and heads[i]<y<b<ends[i]<p.rect.height-12
     assert abs((r-x)/(b-y)-img['width']/img['height'])<.01
     corners=[pix.pixel(int(u*2),int(v*2)) for u,v in [(x+2,y+2),(r-2,y+2),(x+2,b-2),(r-2,b-2)]]
     assert all(max(abs(a-b) for a,b in zip(actual,expected))<60 for actual,expected in zip(corners,[(255,0,0),(0,0,255),(0,128,0),(255,165,0)])),corners
     cards.append({'page':p.number+1,'box':[round(z,2) for z in img['bbox']],'corners':corners})
    p.get_pixmap(matrix=fitz.Matrix(.95,.95)).save(here/'writer'/(name+'-'+str(p.number+1)+'.png'))
   assert len(cards)==5
   entry['cards']=cards
  d.close()
 out.append(entry)
print(json.dumps(out))
`;
const checks=JSON.parse(execFileSync('python3',['-c',inspection,dir,String(render),JSON.stringify(names)],{encoding:'utf8'}));
assert.equal(checks.filter(c=>c.englishComplete).length,16);
record('inspection.json',{engine:render?execFileSync('soffice',['--version'],{encoding:'utf8'}).trim():null,checks});
console.log({packages:checks.length,reviewed:checks.filter(c=>c.englishComplete).length,writer:checks.filter(c=>c.pages).length});
