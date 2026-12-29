#!/usr/bin/env node
// Focused source-DOM and OOXML regression checks. No browser or deployment.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {buildExamSheetDocx, extractDocxXmlEntries, normalizeSaudiPrintOpts, normalizeExamText} from '../cloudflare/published81/wisaa/docx-export.mjs';

const project=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv[2] || path.join(project,'../evidence/implementation-v13/reading-display'));
await fs.mkdir(output,{recursive:true});
const source=await fs.readFile(path.join(project,'cloudflare/published81/wisaa/create-paper.js'),'utf8');
const printPageSource=await fs.readFile(path.join(project,'cloudflare/published81/wisaa/feature-create.mjs'),'utf8');
const harness=await fs.readFile(path.join(project,'scripts/check-wisaa-paper-v10.mjs'),'utf8');
const start=harness.indexOf('class Node {'),end=harness.indexOf('function environment(');
assert.ok(start>=0 && end>start,'Existing source-DOM fixture is available');
const nodeContext=vm.createContext({});
vm.runInContext(harness.slice(start,end)+';globalThis.FixtureNode=Node;',nodeContext);
const Node=nodeContext.FixtureNode;
const document={createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),createTextNode:t=>new Node('#text',String(t)),createDocumentFragment:()=>new Node('#fragment'),getElementById:()=>null,fonts:{ready:Promise.resolve()},body:new Node('body'),head:new Node('head'),title:'Reading display fixture',readyState:'complete',addEventListener(){}};
const window={};
vm.runInContext(source,vm.createContext({window,document,URL,URLSearchParams,TextEncoder,Uint8Array,Map,WeakMap,setTimeout,location:{search:'',href:'https://local.example/create'}}));
const paper=window.WisaaPaper;
const passage='تضم مكتبة الفصل١٢٠ كتابًا. منها٤٥ كتابًا في العلوم، و٣٥ كتابًا في اللغة العربية.\nالصيغ س٢ وH₂O وH2O وx2 و٣٫٥ و3.5 تبقى كما هي.';
const questions=[{id:'v13b-reading',type:'reading_comprehension',stem:'اقرأ النص ثم أجب عن السؤالين.',passage,points:5,pointsExplicit:true,subQuestions:[
  {id:'v13b-reading-a',type:'mcq',stem:'اقرأ الجملة٣ واختر الوحدة٢.',options:['الوحدة٢','الوحدة٣'],correctIndex:0,answerKey:'الوحدة٢',points:2},
  {id:'v13b-reading-b',type:'short_answer',stem:'فسّر اختيار العدد٧٥ في الإجابة.',answerKey:'نص إجابة للمعلم',points:3},
]}];
const opts=normalizeSaudiPrintOpts({header:'saudi',headerLayout:'school',scoreTableMode:'review',coverMode:'separate',questionLayout:'table',font:'naskh',digits:'auto',color:'bw',subject:'الرياضيات',grade:'السادس الابتدائي',ministry:false,total:5});
const sheet={title:'فحص نص القراءة والدرجة',modelId:'wsdoc_v13b_reading_display',formLabel:'أ',items:questions};
const inputBefore=JSON.stringify({sheet,opts});
const html=paper.render(sheet,opts);
const wordBytes=buildExamSheetDocx({title:sheet.title,modelId:sheet.modelId,forms:[{label:'أ',questions}],opts});
const xml=extractDocxXmlEntries(wordBytes)['word/document.xml'];
const plain=value=>String(value).replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>');
const checks=[];
function check(id,name,fn){try{fn();checks.push({id,name,status:'pass'});console.log('PASS '+id+' '+name);}catch(error){checks.push({id,name,status:'fail',error:String(error.stack||error)});console.error('FAIL '+id+' '+error.message);}}

check('READING-V13-01','Reading paragraphs and child stems/options display prose-number spaces in HTML and Word',()=>{
  const htmlPassage=html.querySelector('.cp-passage').textContent;
  const wordText=plain(xml);
  for(const expected of ['الفصل ١٢٠','منها ٤٥','و٣٥']){
    assert.ok(htmlPassage.includes(expected),'HTML passage: '+expected);
    assert.ok(wordText.includes(expected),'Word passage: '+expected);
  }
  for(const expected of ['الجملة ٣','الوحدة ٢','العدد ٧٥']){
    assert.ok(html.textContent.includes(expected),'HTML child: '+expected);
    assert.ok(wordText.includes(expected),'Word child: '+expected);
  }
  assert.ok(!htmlPassage.includes('الفصل١٢٠') && !htmlPassage.includes('منها٤٥'));
});

check('READING-V13-02','Shared passage renderer also normalizes nested HTML passage text',()=>{
  const nested=JSON.parse(JSON.stringify(sheet));
  nested.items[0].subQuestions[0].passage='نص الفقرة١٢ وفيها٤ أمثلة.';
  const before=JSON.stringify(nested);
  const rendered=paper.render(nested,opts);
  const passages=Array.from(rendered.querySelectorAll('.cp-passage')).map(p=>p.textContent);
  assert.ok(passages.some(p=>p.includes('الفقرة ١٢') && p.includes('وفيها ٤')));
  assert.equal(JSON.stringify(nested),before);
});

check('READING-V13-03','Scientific notation and original question data remain unchanged',()=>{
  for(const value of ['س٢','H₂O','H2O','x2','٣٫٥','3.5','س^2 + x^2','2H₂ + O₂ → 2H₂O']){
    assert.equal(paper.normalizeExamText(value),value,'HTML normalizer: '+value);
    assert.equal(normalizeExamText(value),value,'Word normalizer: '+value);
    if(passage.includes(value))assert.ok(html.querySelector('.cp-passage').textContent.includes(value),'Rendered passage: '+value);
  }
  assert.equal(JSON.stringify({sheet,opts}),inputBefore,'Rendering cannot rewrite stored input');
});

check('READING-V13-04','Review numeric field uses an LTR paragraph and preserves earned/maximum order',()=>{
  const paragraphs=[...xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].map(m=>m[0]);
  const numeric=paragraphs.filter(p=>/\u200e________________\u00a0\/\u00a0\u200e[5٥]\u200e/.test(plain(p)));
  assert.equal(numeric.length,1);
  assert.match(numeric[0],/<w:bidi w:val="0"\/>/);
  assert.ok(xml.includes('الدرجة النهائية رقمًا') && xml.includes('الدرجة النهائية كتابةً'));
  const merged=xml.split('</w:tbl>').map(table=>(table.match(/<w:vMerge w:val="restart"\/>/g)||[]).length).filter(Boolean);
  assert.deepEqual(merged,[2,2],'Two merged columns in the school masthead and two in the review mirror');
});

check('READING-V14-05','An English child question inside an Arabic passage has its own LTR option layout',()=>{
  const mixed=JSON.parse(JSON.stringify(sheet));
  mixed.items[0].subQuestions[0]={id:'en-child',type:'mcq',stem:'Which unit measures length?',options:['metre','litre'],answerKey:'metre',correctIndex:0,points:2};
  const before=JSON.stringify(mixed),rendered=paper.render(mixed,{...opts,font:'sans'});
  // Arabic questions inherit the actual print document's direction; only an
  // English question overrides it. Model that ancestor instead of requiring a
  // redundant dir attribute on every Arabic question.
  const printRoute=printPageSource.indexOf("if (path === '/wisaa/create/print')");
  assert.ok(printRoute>=0);
  const rootTag=printPageSource.slice(printRoute).match(/<html\b[^>]*>/)?.[0];
  assert.match(rootTag||'',/\bdir="rtl"/);
  const host=new Node('html');host.setAttribute('dir','rtl');host.appendChild(rendered);
  const inheritedDirection=node=>{for(let n=node;n;n=n.parentNode){const dir=n.getAttribute('dir');if(dir==='rtl'||dir==='ltr')return dir;}return null;};
  assert.equal(rendered.getAttribute('data-is-ltr'),'0');
  assert.equal(inheritedDirection(rendered.querySelector('.cp-q')),'rtl');
  const children=rendered.querySelectorAll('.cp-subq');
  assert.equal(children[0].getAttribute('dir'),'ltr');
  assert.equal(children[1].getAttribute('dir'),'rtl');
  assert.equal(children[0].querySelector('.cp-opt-l').textContent,'A');
  assert.ok(children[0].querySelectorAll('.cp-opt-t').every(n=>n.getAttribute('dir')==='ltr'));
  assert.equal(inheritedDirection(children[0]),'ltr');
  assert.equal(inheritedDirection(children[1]),'rtl');
  assert.equal(JSON.stringify(mixed),before);
});

check('READING-V14-06','Only an English header translates the numeric Hijri suffix without mutating the year',()=>{
  const cases=[
    ['1448 هـ','1448 AH'],['1448ه','1448 AH'],['١٤٤٨هـ','1448 AH'],
    ['۱۴۴۸ هـ','۱۴۴۸ AH'],['1448/1449 هـ','1448/1449 AH'],
    ['1448 ه\u200c\u200dـ','1448 AH'],['1448/1449','1448/1449'],
    ['1448 AH','1448 AH'],['1448 هـ إضافي','1448 هـ إضافي'],['مرحلة','مرحلة'],
  ];
  for(const [year,english] of cases)for(const language of ['ar','en']){
    const input={...opts,headerLayout:'school',headerLanguage:language,year,digits:'en',term:'',round:'',period:'',curriculumEdition:'',showFormBadge:false};
    const before=JSON.stringify({sheet,input}),rendered=paper.render(sheet,input);
    const rows=rendered.querySelector('.cp-reference-masthead').querySelectorAll('tr');
    const label=language==='en'?'Academic year':'العام الدراسي';
    const yearRow=rows.filter(row=>row.querySelector('th').textContent===label);
    assert.equal(yearRow.length,1);
    const value=yearRow[0].querySelector('.cp-reference-value');
    assert.equal(value.textContent,language==='en'?english:paper.digits(year,'en'));
    assert.equal(value.getAttribute('dir'),'auto');
    assert.equal(rendered.querySelector('.cp-sh-context'),null,'No duplicated year below the grid');
    assert.equal(JSON.stringify({sheet,input}),before,'Header rendering must not rewrite stored year: '+year);
  }
});

check('READING-V14-07','Every header keeps context values in separate directional spans with separators outside them',()=>{
  const layouts=['school','compact','administrative','yamal','yamal_alt','academic','bilingual','worksheet','collection'];
  for(const headerLayout of layouts)for(const coverMode of ['inline','separate']){
    const input={...opts,headerLayout,coverMode,headerLanguage:'en',digits:'en',year:'1448/1449 هـ',term:'الفصل الدراسي الأول',curriculumEdition:'1447',round:'الدور الأول',period:'الأولى',showFormBadge:true};
    const before=JSON.stringify({sheet,input}),rendered=paper.render(sheet,input);
    const context=rendered.querySelector('.cp-sh-context'),bi=headerLayout==='bilingual';
    const expected=[bi?'الفصل / Term: First Term':'First Term',bi?'العام الدراسي / Academic year 1448/1449 AH':'Academic year 1448/1449 AH',bi?'مرجع المنهج / Curriculum reference: 1447':'Curriculum reference: 1447',bi?'الدور / Session: First Session':'First Session',bi?'الفترة / Period 1st':'Period 1st','(Form A)'];
    if (['school','administrative'].includes(headerLayout)) {
      const grid=rendered.querySelector('.cp-reference-masthead');
      for(const [key,value] of [['Term','First Term'],['Academic year','1448/1449 AH']]){
        const field=grid.querySelectorAll('tr').find(row=>row.querySelector('th').textContent===key).querySelector('.cp-reference-value');
        assert.equal(field.textContent,value);
        assert.equal(field.getAttribute('dir'),'auto');
      }
      expected.splice(0,2); // Term and year are now independent table cells.
    }
    const parts=context.children.filter(n=>!n.classList.contains('cp-sh-context-separator'));
    const separators=context.children.filter(n=>n.classList.contains('cp-sh-context-separator'));
    assert.deepEqual(Array.from(parts,n=>n.textContent),expected,headerLayout+' '+coverMode);
    assert.equal(context.children.length,expected.length*2-1);
    assert.equal(separators.length,expected.length-1);
    parts.forEach((part,index)=>{assert.equal(part.tagName,'SPAN');assert.equal(part.getAttribute('dir'),'auto');assert.equal(context.children[index*2],part);});
    separators.forEach((separator,index)=>{assert.equal(separator.textContent,'·');assert.equal(separator.getAttribute('aria-hidden'),'true');assert.equal(context.children[index*2+1],separator);});
    assert.equal(JSON.stringify({sheet,input}),before);
  }
});

await fs.writeFile(path.join(output,'V13b-Reading-Display.docx'),wordBytes);
await fs.writeFile(path.join(output,'result.json'),JSON.stringify({checks,passed:checks.filter(c=>c.status==='pass').length,failed:checks.filter(c=>c.status==='fail').length},null,2));
if(checks.some(c=>c.status==='fail'))process.exitCode=1;
