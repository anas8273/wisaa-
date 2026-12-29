#!/usr/bin/env node
// Regressions from the downloaded V13c Word files: quick-strip data loss and
// an eight-section cover whose totals/signers leaked onto an otherwise empty page.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {buildExamSheetDocx,buildExamKeyDocx,extractDocxXmlEntries,normalizeSaudiPrintOpts} from '../cloudflare/published81/wisaa/docx-export.mjs';
const out=path.resolve(process.argv[2]||path.join(import.meta.dirname,'../../evidence/implementation-v13/key-cover-regression'));
await fs.mkdir(out,{recursive:true});
const plain=xml=>String(xml).replace(/<[^>]+>/g,'').replace(/&amp;/g,'&');
const ar=n=>String(n).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
function elements(xml,tag){const result=[],stack=[],re=new RegExp('<'+tag+'(?=[\\s>])[^>]*>|</'+tag+'>','g');for(const m of xml.matchAll(re)){if(m[0].startsWith('</')){const e=stack.pop();result.push({...e,end:m.index+m[0].length,xml:xml.slice(e.start,m.index+m[0].length)});}else stack.push({start:m.index,depth:stack.length});}return result.sort((a,b)=>a.start-b.start||a.depth-b.depth);}
const base={header:'saudi',headerLayout:'school',font:'naskh',digits:'ar',color:'bw',scoreTableMode:'administrative',coverMode:'separate',showExplain:false,questionLayout:'table'};
const make=(questions,opts={},key=false)=>{const bytes=(key?buildExamKeyDocx:buildExamSheetDocx)({title:'فحص الكسور والغلاف',forms:[{label:'أ',questions}],opts:normalizeSaudiPrintOpts({...base,...opts})});return{bytes,xml:extractDocxXmlEntries(bytes)['word/document.xml']};};
const quickQuestions=Array.from({length:20},(_,i)=>({id:'quick-'+i,type:'short_answer',stem:'السؤال التدريبي '+ar(i+1),answerKey:[12,15].includes(i)?'1/2':String(i+1),acceptedAnswers:i===12?['1/2','0.5']:[],points:2}));
const types=[['mcq',6,2],['true_false',3,1],['fill_blank',3,1],['short_answer',3,2],['numeric',2,2],['matching',1,4],['essay',1,4],['reading_comprehension',1,4]];
const coverQuestions=types.flatMap(([type,count,points],s)=>Array.from({length:count},(_,i)=>({id:'cover-'+s+'-'+i,type,stem:'فقرة أصلية لمراجعة التنسيق '+ar(s+1)+'-'+ar(i+1),points,answerKey:type==='true_false'?true:'الإجابة',...(type==='mcq'?{options:['الخيار الأول','الخيار الثاني','الخيار الثالث','الخيار الرابع'],correctIndex:0}:{}),...(type==='matching'?{items:[{id:'a',text:'النصف'},{id:'b',text:'الربع'}],targets:[{id:'x',text:'خمسون'},{id:'y',text:'خمسة وعشرون'}],answerKey:{a:'x',b:'y'}}:{}),...(type==='reading_comprehension'?{passage:'نص قراءة قصير.',subQuestions:[{id:'r1',type:'short_answer',stem:'ما الفكرة؟',answerKey:'إجابة أولى',points:2},{id:'r2',type:'short_answer',stem:'فسّرها.',answerKey:'إجابة ثانية',points:2}]}:{})})));
const checks=[];
function check(id,name,fn){try{fn();checks.push({id,name,status:'pass'});console.log('PASS '+id+' '+name);}catch(e){checks.push({id,name,status:'fail',error:String(e.stack||e)});console.error('FAIL '+id+' '+e.message);}}

// Read native fractions structurally: stripping OOXML tags alone would turn
// 1/2 into 12 and could hide the original numerator/denominator regression.
function keyCellText(xml){
  let value=xml;
  for(const fraction of elements(xml,'m:f').filter(f=>f.depth===0).reverse()){
    const num=elements(fraction.xml,'m:num'),den=elements(fraction.xml,'m:den');
    assert.equal(num.length,1);assert.equal(den.length,1);
    value=value.slice(0,fraction.start)+plain(num[0].xml)+'/'+plain(den[0].xml)+value.slice(fraction.end);
  }
  return plain(value).replace(/\u00a0/g,' ').trim();
}
function assertReferenceKey(xml,{english,detailed}){
  const digit=english?String:ar;
  const half=english?['Q.','Key','Answer','Marks']:['س','الرمز','الإجابة','الدرجة'];
  const headers=detailed?(english?['Q.','Key','Correct Answer','Marks','Explanation']:['السؤال','الرمز','نص الإجابة الصحيحة','الدرجة','الشرح / التعليل']):[...half,...half];
  const candidates=elements(xml,'w:tbl').filter(t=>t.depth===0).map(table=>({table,rows:elements(table.xml,'w:tr').filter(r=>r.depth===0).map(row=>elements(row.xml,'w:tc').filter(c=>c.depth===0))}));
  const keys=candidates.filter(({rows})=>JSON.stringify(rows[0]?.map(c=>keyCellText(c.xml)))===JSON.stringify(headers));
  assert.equal(keys.length,1,'One complete '+(detailed?'detailed':'paired-column')+' key table');
  const {table,rows}=keys[0];assert.match(table.xml,/<w:tblHeader\/>/,'Key headers repeat on continuation pages');
  assert.equal(rows.length,detailed?21:11,'All twenty answers occupy the expected rows');
  const body=rows.slice(1);for(const cells of body)assert.equal(cells.length,headers.length);
  const entries=detailed?body.map(cells=>cells.slice(0,4)):[...body.map(cells=>cells.slice(0,4)),...body.map(cells=>cells.slice(4,8))];
  assert.deepEqual(entries.map(cells=>keyCellText(cells[0].xml)),Array.from({length:20},(_,i)=>digit(i+1)),'Every question number occurs exactly once, in authored column order');
  for(const [index,cells] of entries.entries()){
    const number=index+1,answer=[13,16].includes(number)?digit(1)+'/'+digit(2):digit(number);
    const expected=number===13?answer+(english?' (Also: 0.5)':' (أو: ٠٫٥)'):answer;
    assert.equal(keyCellText(cells[1].xml),english?'Ans':'إجابة','Unchanged key code for question '+number);
    assert.equal(keyCellText(cells[2].xml),expected,'Complete answer and accepted alternatives for question '+number);
    assert.equal(keyCellText(cells[3].xml),digit(2),'Unchanged marks for question '+number);
    const fractions=elements(cells[2].xml,'m:f');
    assert.deepEqual(fractions.map(f=>[plain(elements(f.xml,'m:num')[0].xml),plain(elements(f.xml,'m:den')[0].xml)]),[13,16].includes(number)?[[digit(1),digit(2)]]:[],'Native fraction numerator and denominator for question '+number);
  }
  for(const cells of body)for(const cell of cells)for(const tag of ['sz','szCs']){
    const sizes=[...cell.xml.matchAll(new RegExp('<w:'+tag+' w:val="(\\d+)"','g'))].map(m=>m[1]);
    assert.ok(sizes.length,'Explicit readable key type size');assert.deepEqual([...new Set(sizes)],['24'],'Naskh reference key retains 12pt type in both layouts');
  }
  if(detailed){
    const prefix=english?'Q':'س',strip=elements(xml,'w:p').find(p=>plain(p.xml).includes(prefix+digit(1)+':')&&plain(p.xml).includes(prefix+digit(20)+':'));
    assert.ok(strip,'Detailed key retains its plain-text quick strip');
    const text=plain(strip.xml);
    for(let i=1;i<=20;i++)assert.equal(text.split(prefix+digit(i)+':').length-1,1,'Strip question '+i+' must occur once');
    for(const number of [13,16])assert.ok(text.includes(prefix+digit(number)+':\u00a0'+digit(1)+'/'+digit(2)),'Strip preserves fraction and question identifier '+number);
    assert.ok(text.includes(english?'0.5':'٠٫٥'),'Alternative decimal answer remains visible in the strip');
    assert.ok(!/<m:oMath/.test(strip.xml),'Quick strip uses plain editable text; full table retains native math');
  }
}

check('KEY-COVER-V13-01','Arabic compact and detailed keys preserve every question number, code, fraction and alternative',()=>{
  const before=JSON.stringify(quickQuestions);
  for(const detailed of [false,true])assertReferenceKey(make(quickQuestions,{showExplain:detailed},true).xml,{english:false,detailed});
  assert.equal(JSON.stringify(quickQuestions),before);
});

check('KEY-COVER-V13-02','English compact and detailed keys preserve every identifier, answer code, fraction and alternative',()=>{
  const qs=quickQuestions.map((q,i)=>({...q,stem:'Question '+(i+1)+': write the answer.'})),before=JSON.stringify(qs);
  for(const detailed of [false,true])assertReferenceKey(make(qs,{digits:'en',headerLanguage:'en',showExplain:detailed},true).xml,{english:true,detailed});
  assert.equal(JSON.stringify(qs),before);
});

check('KEY-COVER-V13-03','Separate administrative cover controls every cell paragraph while preserving readable size and handwriting rows',()=>{
  const {xml}=make(coverQuestions);
  assert.ok(!plain(xml).includes('مرآة رصد الدرجات'),'A separate first cover has descriptive column headers, without a redundant mirror title');
  const mirror=elements(xml,'w:tbl').find(t=>t.depth===0&&plain(t.xml).includes('القسم والدرجة المخصصة'));
  assert.ok(mirror);
  const rows=elements(mirror.xml,'w:tr').filter(r=>r.depth===0);
  assert.equal(rows.length,10,'Eight sections, total and header');
  assert.equal((mirror.xml.match(/w:trHeight w:val="510"/g)||[]).length,9);
  for(const p of elements(mirror.xml,'w:p')){
    const spacing=p.xml.match(/<w:spacing[^>]*>/)?.[0]||'';
    assert.match(spacing,/w:line="240"/);assert.match(spacing,/w:before="0"/);assert.match(spacing,/w:after="0"/);
    assert.match(p.xml,/<w:sz w:val="23"\/>/,'Naskh stays 11.5pt, including blank writing cells');
  }
  const signers=elements(xml,'w:tbl').find(t=>t.depth===0&&['جمعه','راجعه','دققه'].every(role=>plain(t.xml).includes(role)));
  assert.ok(signers);
  assert.equal(elements(signers.xml,'w:tr').filter(r=>r.depth===0).length,3);
  for(const p of elements(signers.xml,'w:p')){
    const spacing=p.xml.match(/<w:spacing[^>]*>/)?.[0]||'';
    assert.match(spacing,/w:line="240"/);assert.match(spacing,/w:before="0"/);assert.match(spacing,/w:after="0"/);
    assert.match(p.xml,/<w:sz w:val="20"\/>/,'Sign-off text keeps its existing 10pt size');
  }
});

check('KEY-COVER-V13-04','Inline mirrors retain their prior paragraph spacing',()=>{
  const {xml}=make(coverQuestions,{coverMode:'inline'});
  assert.ok(plain(xml).includes('مرآة رصد الدرجات'),'Inline mirror keeps its heading');
  const mirror=elements(xml,'w:tbl').find(t=>t.depth===0&&plain(t.xml).includes('القسم والدرجة المخصصة'));
  assert.ok(mirror);
  for(const p of elements(mirror.xml,'w:p')){
    const spacing=p.xml.match(/<w:spacing[^>]*>/)?.[0]||'';
    assert.match(spacing,/w:before="20"/);assert.match(spacing,/w:after="20"/);assert.ok(!/w:line=/.test(spacing));
  }
});
check('KEY-COVER-V13-05','Long separate cover mirrors keep their explicit continuation heading',()=>{
  const {xml}=make(quickQuestions,{scoreTableMode:'questions'});
  const headings=elements(xml,'w:p').filter(p=>plain(p.xml).includes('مرآة رصد الدرجات'));
  assert.ok(headings.length>=1);
  for(const heading of headings){
    assert.ok(plain(heading.xml).includes('متابعة'));
    assert.match(heading.xml,/<w:pageBreakBefore\/>/);
  }
});
for(const [language,id]of [['ar','06'],['en','07']])check('KEY-COVER-V13-'+id,(language==='ar'?'Arabic':'English')+' compact key preserves twenty answers, forty marks and native fractions without a quick strip',()=>{
  const qs=quickQuestions.map((q,i)=>({...q,...(language==='en'?{stem:'Question '+(i+1)+': write the answer.'}:{})}));
  const before=JSON.stringify(qs),{xml}=make(qs,{digits:language,headerLanguage:language,explain:false},true);
  const num=n=>language==='ar'?ar(n):String(n),prefix=language==='ar'?'س':'Q';
  const strip=elements(xml,'w:p').find(p=>plain(p.xml).includes(prefix+num(1)+':')&&plain(p.xml).includes(prefix+num(20)+':'));
  assert.ok(!strip,'Compact mode uses its answer columns instead of the full-mode strip');
  const tables=elements(xml,'w:tbl').filter(t=>t.depth===0&&t.xml.includes('<w:tblHeader/>'));
  assert.equal(tables.length,1,'Twenty short answers form one two-column key');
  const grid=/<w:tblGrid>[\s\S]*?<\/w:tblGrid>/.exec(tables[0].xml)?.[0]||'';
  assert.equal((grid.match(/<w:gridCol\b/g)||[]).length,8,'Each half retains number, code, answer and marks');
  const normalize=s=>String(s).replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/٫/g,'.').trim();
  const records=[];
  for(const row of elements(tables[0].xml,'w:tr').filter(r=>r.depth===0&&!r.xml.includes('<w:tblHeader/>'))){
    const cells=elements(row.xml,'w:tc').filter(c=>c.depth===0);assert.equal(cells.length,8);
    for(const offset of [0,4])records.push({number:Number(normalize(plain(cells[offset].xml))),code:plain(cells[offset+1].xml),answer:cells[offset+2].xml,marks:Number(normalize(plain(cells[offset+3].xml)))});
  }
  records.sort((a,b)=>a.number-b.number);
  assert.deepEqual(records.map(r=>r.number),Array.from({length:20},(_,i)=>i+1));
  assert.equal(records.reduce((sum,r)=>sum+r.marks,0),40);
  for(const record of records){
    assert.equal(record.marks,2);
    assert.equal(record.code,language==='ar'?'إجابة':'Ans');
    if([13,16].includes(record.number)){
      const fraction=elements(record.answer,'m:f');assert.equal(fraction.length,1);
      assert.equal(normalize(plain(elements(fraction[0].xml,'m:num')[0].xml)),'1');
      assert.equal(normalize(plain(elements(fraction[0].xml,'m:den')[0].xml)),'2');
    } else assert.equal(normalize(plain(record.answer)),String(record.number));
  }
  assert.ok(normalize(plain(records[12].answer)).includes('0.5'),'The accepted decimal alternative is retained');
  assert.equal(JSON.stringify(qs),before);
});
await fs.writeFile(path.join(out,'Quick-Strip-Regression.docx'),make(quickQuestions,{explain:true},true).bytes);
await fs.writeFile(path.join(out,'Compact-Key-Arabic.docx'),make(quickQuestions,{explain:false},true).bytes);
await fs.writeFile(path.join(out,'Compact-Key-English.docx'),make(quickQuestions.map((q,i)=>({...q,stem:'Question '+(i+1)+': write the answer.'})),{digits:'en',headerLanguage:'en',explain:false},true).bytes);
await fs.writeFile(path.join(out,'Cover-Regression.docx'),make(coverQuestions).bytes);
await fs.writeFile(path.join(out,'result.json'),JSON.stringify({checks,passed:checks.filter(c=>c.status==='pass').length,failed:checks.filter(c=>c.status==='fail').length},null,2));
if(checks.some(c=>c.status==='fail'))process.exitCode=1;
