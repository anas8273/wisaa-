#!/usr/bin/env node
// Focused OOXML regression: prompt/choice grouping without section-wide keeps.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {buildExamSheetDocx,buildExamKeyDocx,extractDocxXmlEntries,normalizeSaudiPrintOpts} from '../cloudflare/published81/wisaa/docx-export.mjs';

const output=path.resolve(process.argv[2]||path.join(import.meta.dirname,'../../evidence/implementation-v13/question-groups'));
await fs.mkdir(output,{recursive:true});
const plain=xml=>String(xml).replace(/<[^>]+>/g,'').replace(/&amp;/g,'&');
function elements(xml,tag){
  const result=[],stack=[];
  const re=new RegExp('<'+tag+'(?=[\\s>])[^>]*>|</'+tag+'>','g');
  for(const match of xml.matchAll(re)){
    if(match[0].startsWith('</')){const entry=stack.pop();result.push({...entry,end:match.index+match[0].length,xml:xml.slice(entry.start,match.index+match[0].length)});}
    else stack.push({start:match.index,depth:stack.length});
  }
  return result.sort((a,b)=>a.start-b.start||a.depth-b.depth);
}
const opts={header:'saudi',headerLayout:'school',scoreTableMode:'none',font:'naskh',digits:'en',questionLayout:'table',color:'bw',showExplain:false};
const types=['mcq','multi_select','missing_letter','harakat_practice'];
const questions=types.map((type,i)=>({id:'group-'+i,type,stem:'سؤال المجموعة '+String.fromCharCode(65+i),options:['خيار أول '+i,'خيار ثان '+i,'خيار ثالث '+i,'خيار رابع '+i],answerKey:'خيار أول '+i,correctIndex:0,points:2}));
const make=(qs,extra={},key=false)=>{
  const bytes=(key?buildExamKeyDocx:buildExamSheetDocx)({title:'فحص استقلال السؤال وخياراته',forms:[{label:'أ',questions:qs}],opts:normalizeSaudiPrintOpts({...opts,...extra})});
  return {bytes,xml:extractDocxXmlEntries(bytes)['word/document.xml']};
};
const checks=[];
function check(id,name,fn){try{fn();checks.push({id,name,status:'pass'});console.log('PASS '+id+' '+name);}catch(error){checks.push({id,name,status:'fail',error:String(error.stack||error)});console.error('FAIL '+id+' '+error.message);}}

check('GROUP-V13-01','Each short choice type stays in its own non-splittable container in both layouts',()=>{
  const before=JSON.stringify(questions);
  for(const questionLayout of ['table','open']){
    const {xml}=make(questions,{questionLayout});
    const tables=elements(xml,'w:tbl').filter(t=>t.depth===0);
    for(const [index,q] of questions.entries()){
      const matches=tables.filter(t=>plain(t.xml).includes(q.stem)&&q.options.every(o=>plain(t.xml).includes(o)));
      assert.equal(matches.length,1,q.type+': own question container');
      const group=matches[0],rows=elements(group.xml,'w:tr').filter(r=>r.depth===0);
      assert.equal(rows.length,1,q.type+': one bounded row');
      assert.match(rows[0].xml,/<w:cantSplit\/>/);
      assert.ok(questions.filter(other=>other!==q).every(other=>!plain(group.xml).includes(other.stem)),'A group cannot capture adjacent questions');
      assert.match(xml.slice(group.end),/^<w:p>/,'A real paragraph separates adjacent containers');
      if(index<questions.length-1){
        const separator=elements(xml.slice(group.end),'w:p')[0];
        assert.ok(!separator.xml.includes('<w:keepNext/>'),'Non-final groups must not bind the next question');
      }
    }
  }
  assert.equal(JSON.stringify(questions),before);
});

check('GROUP-V13-02','Long option sets can flow by row while preserving every answer',()=>{
  const q={id:'long-options',type:'mcq',stem:'سؤال ذو بدائل طويلة',options:Array.from({length:6},(_,i)=>'البديل '+String.fromCharCode(65+i)+' '+('وصف توضيحي طويل '.repeat(18))),correctIndex:0,points:1};
  const {xml}=make([q]);
  const group=elements(xml,'w:tbl').find(t=>t.depth===0&&plain(t.xml).includes(q.stem));
  const rows=elements(group.xml,'w:tr').filter(r=>r.depth===0);
  assert.ok(rows.length>1,'Long choices cannot be held as one oversized row');
  assert.equal(rows.length,q.options.length);
  assert.ok(plain(rows[0].xml).includes(q.stem)&&plain(rows[0].xml).includes(q.options[0]));
  for(const [i,option] of q.options.entries())assert.equal(plain(rows[i].xml).split(option).length-1,1,'No duplicated or missing choice');
});

check('GROUP-V13-03','Reading child questions receive their own prompt/choice container',()=>{
  const child={...questions[0],id:'reading-child',stem:'سؤال فرعي مستقل'};
  const reading={id:'reading-parent',type:'reading_comprehension',stem:'اقرأ النص',passage:'نص قراءة تجريبي قصير.',points:2,subQuestions:[child]};
  const {xml}=make([reading]);
  const group=elements(xml,'w:tbl').find(t=>t.depth===0&&plain(t.xml).includes(child.stem)&&child.options.every(o=>plain(t.xml).includes(o)));
  assert.ok(group);assert.equal(elements(group.xml,'w:tr').filter(r=>r.depth===0).length,1);
});

check('GROUP-V13-04','Composite answer-key marks use correct Arabic dual without changing their value',()=>{
  const reading={id:'reading',type:'reading_comprehension',stem:'اقرأ ثم أجب',passage:'تضم المكتبة 120 كتابًا.',points:4,subQuestions:[{id:'a',type:'short_answer',stem:'كم عدد الباقي؟',answerKey:'40',points:2},{id:'b',type:'short_answer',stem:'ما الفرق؟',answerKey:'10',points:2}]};
  const {xml}=make([reading],{},true),text=plain(xml);
  assert.ok(text.includes('40 (درجتان)')&&text.includes('10 (درجتان)'));
  assert.ok(!text.includes('2 درجة'));
});

const fixture=make(questions);
await fs.writeFile(path.join(output,'Question-Groups.docx'),fixture.bytes);
await fs.writeFile(path.join(output,'result.json'),JSON.stringify({checks,passed:checks.filter(c=>c.status==='pass').length,failed:checks.filter(c=>c.status==='fail').length},null,2));
if(checks.some(c=>c.status==='fail'))process.exitCode=1;
