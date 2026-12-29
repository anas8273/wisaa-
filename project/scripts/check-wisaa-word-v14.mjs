#!/usr/bin/env node
// Word V14: first-page identity, compact continuation titles and simple page
// fields. This checks OOXML; rendered acceptance is saved separately.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {buildExamSheetDocx,buildExamKeyDocx,buildCollectionBundleDocx,buildDocxPackage,docxParagraph,runXml,extractDocxXmlEntries,normalizeSaudiPrintOpts} from '../cloudflare/published81/wisaa/docx-export.mjs';
import {readZipStoredSync} from '../cloudflare/published81/wisaa/zip.mjs';

const output=path.resolve(process.argv[2]||path.join(import.meta.dirname,'../../evidence/implementation-v14/word/regression'));
await fs.mkdir(output,{recursive:true});
const project=path.resolve(import.meta.dirname,'..'),visual=path.join(project,'cloudflare/published81/wisaa/visual-assets');
const pair=async(root,stem)=>({regular:await fs.readFile(path.join(root,stem+'400.ttf')),bold:await fs.readFile(path.join(root,stem+'700.ttf'))});
const assets={yamalMarkBytes:await fs.readFile(path.join(visual,'yamal-mark.png')),fontAssets:{
  'Noto Sans Arabic':await pair(path.join(project,'static-snapshot/assets/fonts'),'noto-arabic-'),
  'Noto Naskh Arabic':await pair(path.join(visual,'fonts'),'noto-naskh-arabic-'),
  'Noto Sans':await pair(path.join(visual,'fonts'),'noto-sans-latin-'),
},requireEmbeddedFonts:true};
const logo=await fs.readFile(path.join(visual,'ministry-education-logo.png'));
const text=xml=>[...String(xml).matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map(m=>m[1].replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>')).join('');
const count=(s,value)=>String(s).split(value).length-1;
const parts=(xml,tag)=>{const result=[],stack=[],re=new RegExp('<'+tag+'(?=[\\s>])[^>]*>|</'+tag+'>','g');for(const m of xml.matchAll(re)){if(m[0].startsWith('</')){const x=stack.pop();result.push({...x,xml:xml.slice(x.start,m.index+m[0].length)});}else stack.push({start:m.index,depth:stack.length});}return result.sort((a,b)=>a.start-b.start||a.depth-b.depth);};
const title='اختبار مراجعة التنسيق النهائي',studentName='طالب مراجعة مميز';
const types=[['mcq',6,2],['true_false',3,1],['fill_blank',3,1],['short_answer',3,2],['numeric',2,2],['matching',1,4],['essay',1,4],['reading_comprehension',1,4]];
let serial=0;
const questions=types.flatMap(([type,n,points])=>Array.from({length:n},(_,i)=>{
  const index=++serial;
  return {id:'word-v14-'+index,type,stem:'فقرة تدريب أصلية '+index,points,pointsExplicit:true,answerKey:[13,16].includes(index)?'1/2':String(index),
    ...(type==='mcq'?{options:['الخيار الأول','الخيار الثاني','الخيار الثالث','الخيار الرابع'],correctIndex:i%4,answerKey:['الخيار الأول','الخيار الثاني','الخيار الثالث','الخيار الرابع'][i%4]}:{}),
    ...(type==='true_false'?{answerKey:i%2===0}:{}),
    ...(index===17?{unit:'متر',answerKey:'0.8'}:{}),
    ...(type==='matching'?{items:[{id:'a',text:'النصف'},{id:'b',text:'الربع'}],targets:[{id:'y',text:'خمسة وعشرون'},{id:'x',text:'خمسون'}],answerKey:{a:'x',b:'y'}}:{}),
    ...(type==='essay'?{answerKey:null,modelAnswer:'نص الإجابة النموذجية الكاملة.',rubric:[{name:'التعليل',max:4}]}:{}),
    ...(type==='reading_comprehension'?{passage:'تضم مكتبة الفصل١٢٠ كتابًا. منها٤٥ في العلوم.',subQuestions:[{id:'r1',type:'short_answer',stem:'اذكر العدد.',answerKey:'٤٠',points:2},{id:'r2',type:'short_answer',stem:'اذكر الفرق.',answerKey:'١٠',points:2}]}:{})};
}));
const base={header:'saudi',headerLayout:'school',scoreTableMode:'review',coverMode:'inline',questionLayout:'table',font:'sans',digits:'ar',color:'bw',ministry:false,subject:'الرياضيات',grade:'السادس الابتدائي',school:'مدرسة المراجعة',names:[studentName],explain:false,total:40};
const build=(more={},forms=[{label:'أ',questions}],key=false,trusted=assets)=>{
  const opts={...normalizeSaudiPrintOpts({...base,...more}),names:more.names??base.names};
  const bytes=(key?buildExamKeyDocx:buildExamSheetDocx)({title,modelId:'exam_word_v14_first_page_policy',forms,opts,...trusted});
  return {bytes,entries:extractDocxXmlEntries(bytes),opts};
};
const checks=[];
function check(id,name,fn){try{fn();checks.push({id,name,status:'pass'});console.log('PASS '+id+' '+name);}catch(error){checks.push({id,name,status:'fail',error:String(error.stack||error)});console.error('FAIL '+id+' '+error.message);}}
function assertSimpleRunning(entries,{teacher=false,collection=false}={}){
  assert.ok(entries['word/header1.xml'] && entries['word/header2.xml']);
  assert.ok(entries['word/footer1.xml']);
  for(const [name,xml] of Object.entries(entries)){
    if(/^word\/header/.test(name)){
      const visible=text(xml);
      assert.ok(!visible.includes(studentName)&&!visible.includes('exam_')&&!visible.includes('رقم الجلوس'),name+' excludes personal fields and technical IDs');
      if (name==='word/header2.xml' || collection) {
        if (teacher) assert.equal(visible,'للمعلّم فقط — نموذج الإجابة');
        else assert.equal(visible,'',name+' leaves the first page masthead alone');
      } else {
        assert.ok(visible.startsWith('تابع: '+title));
        assert.equal(count(visible,title),1);
        assert.equal(visible.includes('للمعلّم فقط'),teacher);
        assert.match(xml,/\bPAGE\b/);
        assert.ok(visible.includes('الصفحة'));
      }
    }
    if(/^word\/footer/.test(name)){
      assert.equal(text(xml),'1 / —',name+' contains only current/total field placeholders');
      assert.match(xml,/\bPAGE\b/);assert.match(xml,/NUMPAGES|PAGEREF WisaaFormEnd/);
      assert.match(xml,/<w:bidi w:val="0"\/>/);
      assert.ok(!xml.includes(studentName)&&!xml.includes(title)&&!xml.includes('exam_word_v14'));
    }
  }
}

check('WORD-V14-01','All nine cliches show student identity once with a short continuation title and no repeated student data',()=>{
  for(const headerLayout of ['school','administrative','compact','academic','bilingual','yamal','yamal_alt','worksheet','collection']){
    const {entries}=build({headerLayout}),visible=text(entries['word/document.xml']);
    assert.equal(count(visible,title),1,headerLayout+' title');
    assert.equal(count(visible,studentName),1,headerLayout+' student name');
    assert.equal(count(visible,'رقم الجلوس'),1,headerLayout+' seat number');
    assertSimpleRunning(entries);
  }
});

check('WORD-V14-02','Separate cover owns the only title/student fields and starts questions with an empty page-break paragraph',()=>{
  const {entries}=build({coverMode:'separate',scoreTableMode:'administrative'}),xml=entries['word/document.xml'],visible=text(xml);
  assert.equal(count(visible,title),1);assert.equal(count(visible,studentName),1);assert.equal(count(visible,'رقم الجلوس'),1);
  const breaks=parts(xml,'w:p').filter(p=>p.xml.includes('<w:pageBreakBefore/>'));
  assert.equal(breaks.length,1);assert.equal(text(breaks[0].xml),'');
  assert.match(breaks[0].xml,/<w:keepNext\/>/);assert.match(breaks[0].xml,/w:line="20" w:lineRule="exact"/);
  for(const role of ['جمعه','راجعه','دققه'])assert.ok(visible.includes(role));
  assertSimpleRunning(entries);
});

check('WORD-V14-03','Multiple named forms retain internal bookmarks/page totals without repeating names in running parts',()=>{
  const names=['طالب النسخة الأولى','طالب النسخة الثانية'];
  const {entries}=build({names,coverMode:'separate',scoreTableMode:'administrative'},[{label:'أ',questions},{label:'ب',questions}]);
  const xml=entries['word/document.xml'],visible=text(xml);
  for(const name of names)assert.equal(count(visible,name),1);
  assert.equal(count(visible,title),2);
  assert.equal((xml.match(/<w:pgNumType w:start="1"\/>/g)||[]).length,2);
  assertSimpleRunning(entries);
  for(let i=0;i<2;i++){
    assert.ok(xml.includes('w:name="WisaaFormEnd'+(i+1)+'"'));
    assert.ok(entries[i?'word/footer-s1.xml':'word/footer1.xml'].includes('PAGEREF WisaaFormEnd'+(i+1)));
    for(const [part,content]of Object.entries(entries))if(/^word\/(header|footer)/.test(part))for(const name of names)assert.ok(!text(content).includes(name));
  }
  assert.ok(text(entries['word/header1.xml']).includes('النموذج أ'));
  assert.ok(text(entries['word/header-s1.xml']).includes('النموذج ب'));
  assert.ok(entries['docProps/core.xml'].includes('exam_word_v14_first_page_policy'));
});

check('WORD-V14-04','Section banners stay local; compact and full keys preserve every answer, mark, fraction and correction detail',()=>{
  const {entries}=build(),xml=entries['word/document.xml'];
  const banners=parts(xml,'w:tbl').filter(t=>t.depth===0&&/^القسم (?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن)/.test(text(t.xml)));
  assert.equal(banners.length,8);
  for(const banner of banners)assert.ok(!banner.xml.includes('<w:tblHeader/>'));
  const expectedAnswers=['الخيار الأول','الخيار الثاني','الخيار الثالث','الخيار الرابع','الخيار الأول','الخيار الثاني','صواب','خطأ','صواب','10','11','12',null,'14','15',null,'0.8 متر','النصف ← خمسون، الربع ← خمسة وعشرون','نص الإجابة النموذجية الكاملة. — التعليل (4)','أ) 40 (درجتان) · ب) 10 (درجتان)'];
  const expectedCodes=['أ','ب','ج','د','أ','ب','✓','✗','✓','إجابة','إجابة','إجابة','إجابة','إجابة','إجابة','إجابة','إجابة','مزاوجة','مقالي','فهم'];
  const digits=value=>String(value).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x0660)).replace(/٫/g,'.');
  const fixture=[{label:'أ',questions:questions.map((q,i)=>({...q,explanation:'تفصيل التصحيح '+(i+1)}))}],before=JSON.stringify(fixture);
  for(const explain of [false,true]){
    const key=build({explain},fixture,true).entries,keyXml=key['word/document.xml'];
    const tables=parts(keyXml,'w:tbl').filter(t=>t.depth===0&&t.xml.includes('<w:tblHeader/>'));
    const grids=tables.map(t=>(/<w:tblGrid>[\s\S]*?<\/w:tblGrid>/.exec(t.xml)?.[0].match(/<w:gridCol\b/g)||[]).length);
    if(explain)assert.ok(grids.every(n=>n===5),'explanations use full-width rows');
    else {assert.ok(grids.includes(8),'short answers use two independent four-cell columns');assert.ok(grids.includes(4),'long answers keep full-width rows');}
    const records=[];
    for(const table of tables)for(const row of parts(table.xml,'w:tr').filter(r=>r.depth===0&&!r.xml.includes('<w:tblHeader/>'))){
      const cells=parts(row.xml,'w:tc').filter(c=>c.depth===0),width=explain?5:4;
      assert.equal(cells.length%width,0);
      for(let offset=0;offset<cells.length;offset+=width){
        if(!text(cells[offset].xml))continue;
        records.push({number:Number(digits(text(cells[offset].xml))),code:text(cells[offset+1].xml),answer:cells[offset+2].xml,marks:Number(digits(text(cells[offset+3].xml))),explanation:explain?digits(text(cells[offset+4].xml)):null});
      }
    }
    records.sort((a,b)=>a.number-b.number);
    assert.deepEqual(records.map(r=>r.number),questions.map((_,i)=>i+1),'every question occurs exactly once');
    assert.equal(records.reduce((sum,r)=>sum+r.marks,0),40);
    for(const [i,record] of records.entries()){
      assert.equal(record.code,expectedCodes[i]);assert.equal(record.marks,questions[i].points);
      if(expectedAnswers[i]!==null)assert.equal(digits(text(record.answer)),expectedAnswers[i],'answer '+record.number+' remains complete');
      else {
        const fraction=parts(record.answer,'m:f');assert.equal(fraction.length,1,'fraction stays editable for answer '+record.number);
        for(const [tag,value] of [['m:num','١'],['m:den','٢']])assert.equal([...parts(fraction[0].xml,tag)[0].xml.matchAll(/<m:t(?:\s[^>]*)?>([^<]*)<\/m:t>/g)].map(m=>m[1]).join(''),value);
      }
      if(explain)assert.equal(record.explanation,'تفصيل التصحيح '+record.number);
    }
    const strip=parts(keyXml,'w:p').find(p=>text(p.xml).includes('س١:')&&text(p.xml).includes('س٢٠:'));
    if(explain){assert.ok(strip);assert.ok(text(strip.xml).includes('س١٣:\u00a0١/٢'));assert.ok(text(strip.xml).includes('س١٦:\u00a0١/٢'));}
    else assert.equal(strip,undefined,'compact key omits the redundant quick strip');
    assert.equal(count(text(records[19].answer),'درجتان'),2);
    assertSimpleRunning(key,{teacher:true});
  }
  assert.equal(JSON.stringify(fixture),before,'key layout leaves question and correction data unchanged');
});

check('WORD-V14-05','Sans uses 12.5/12pt body/options and 13pt section titles while older fonts retain their sizes',()=>{
  const one=[{label:'أ',questions:[{id:'font',type:'mcq',stem:'عينة حجم المتن',options:['نص خيار فريد','خيار آخر'],correctIndex:0,points:2}]}];
  for(const [font,family,stemSize,optionSize]of [['sans','Noto Sans Arabic',25,24],['arial','Arial',23,22],['naskh','Noto Naskh Arabic',26,25]]){
    const {entries,opts}=build({font,total:2,scoreTableMode:'none'},one);
    assert.equal(opts.font,font);assert.ok(entries['word/styles.xml'].includes(family));
    if(font==='sans'||font==='naskh')assert.ok(entries['word/styles.xml'].includes('w:ascii="Noto Sans" w:eastAsia="Noto Sans" w:hAnsi="Noto Sans" w:cs="'+family+'"'));
    const ps=parts(entries['word/document.xml'],'w:p');
    assert.ok(ps.find(p=>text(p.xml).includes('عينة حجم المتن')).xml.includes('<w:sz w:val="'+stemSize+'"/>'));
    assert.ok(ps.find(p=>text(p.xml).includes('نص خيار فريد')).xml.includes('<w:sz w:val="'+optionSize+'"/>'));
    if(font==='sans'){
      const heading=ps.find(p=>text(p.xml).startsWith('القسم الأول'));
      assert.ok(heading.xml.includes('<w:sz w:val="26"/>')&&heading.xml.includes('<w:b/>'));
      for(const fragment of ['عينة حجم المتن','نص خيار فريد'])assert.ok(!ps.find(p=>text(p.xml).includes(fragment)).xml.includes('<w:b/>'),'Sans body and options remain regular');
    }
  }
});

check('WORD-V14-06','Non-exam document packaging retains its existing optional header and footer notes',()=>{
  const entries=extractDocxXmlEntries(buildDocxPackage(docxParagraph('متن تقرير مستقل'),{title:'تقرير',headerText:'عنوان تقرير مستقل',footerNote:'ملاحظة التقرير'}));
  assert.equal(text(entries['word/header1.xml']),'عنوان تقرير مستقل');
  assert.ok(text(entries['word/footer1.xml']).includes('ملاحظة التقرير'));
});

check('WORD-V14-07','Editable Noto font parts retain both scripts/weights and correct package relationships without changing source buffers',()=>{
  const original=Object.fromEntries(Object.entries(assets.fontAssets).flatMap(([family,pair])=>Object.entries(pair).map(([style,bytes])=>[family+style,Buffer.from(bytes)])));
  for(const selected of ['sans','naskh']){
    const {bytes,entries}=build({font:selected}),files=new Map(readZipStoredSync(bytes));
    const wanted=selected==='sans'?'Noto Sans Arabic':'Noto Naskh Arabic',table=entries['word/fontTable.xml'],relations=entries['word/_rels/fontTable.xml.rels'];
    assert.ok(table.includes('w:name="'+wanted+'"')&&table.includes('w:name="Noto Sans"'));
    assert.equal((table.match(/<w:font /g)||[]).length,2);
    assert.equal([...files.keys()].filter(name=>name.endsWith('.odttf')).length,4);
    assert.match(entries['word/_rels/document.xml.rels'],/relationships\/fontTable" Target="fontTable.xml"/);
    assert.ok(entries['[Content_Types].xml'].includes('application/vnd.openxmlformats-officedocument.obfuscatedFont'));
    assert.ok(entries['word/settings.xml'].includes('<w:embedTrueTypeFonts/><w:embedSystemFonts/><w:saveSubsetFonts w:val="false"/>'));
    for(const font of table.matchAll(/<w:font w:name="([^"]+)"[^>]*>([\s\S]*?)<\/w:font>/g))for(const face of font[2].matchAll(/<w:embed(Regular|Bold) r:id="([^"]+)" w:fontKey="\{([^}]+)\}" w:subsetted="false"\/>/g)){
      const target=new RegExp('Id="'+face[2]+'"[^>]+Target="([^"]+)"').exec(relations)?.[1];assert.ok(target);
      const content=files.get('word/'+target),source=assets.fontAssets[font[1]][face[1].toLowerCase()];assert.equal(content.length,source.length);
      const key=face[3].replace(/-/g,'').match(/../g).map(hex=>parseInt(hex,16)).reverse(),restored=Uint8Array.from(content);
      for(let i=0;i<32;i++)restored[i]^=key[i%16];
      assert.deepEqual(restored,Uint8Array.from(source),'ODTTF retains the full licensed font for editing');
      assert.notDeepEqual(content.slice(0,32),source.slice(0,32));
    }
    assert.deepEqual(bytes,build({font:selected}).bytes,'Identical input retains deterministic packaging');
  }
  for(const [family,pair]of Object.entries(assets.fontAssets))for(const [style,bytes]of Object.entries(pair))assert.deepEqual(bytes,original[family+style]);
  assert.ok(!build({},undefined,false,{}).entries['word/fontTable.xml'],'Legacy name-only fixture remains valid');
});

check('WORD-V14-08','Required font assets fail clearly when missing, mismatched or restricted',()=>{
  const single={...assets.fontAssets,'Noto Sans Arabic':{regular:assets.fontAssets['Noto Sans Arabic'].regular}};
  assert.throws(()=>build({},undefined,false,{requireEmbeddedFonts:true}),{code:'docx_font_asset_missing'});
  assert.throws(()=>build({},undefined,false,{...assets,fontAssets:single}),{code:'docx_font_asset_missing'});
  assert.throws(()=>build({},undefined,false,{...assets,fontAssets:{...assets.fontAssets,'Noto Sans Arabic':assets.fontAssets['Noto Naskh Arabic']}}),{code:'docx_font_asset_invalid'});
  const altered=Uint8Array.from(assets.fontAssets['Noto Sans Arabic'].regular),v=new DataView(altered.buffer);
  for(let i=0;i<v.getUint16(4);i++){const at=12+i*16;if(String.fromCharCode(...altered.slice(at,at+4))==='OS/2')v.setUint16(v.getUint32(at+8)+8,2);}
  assert.throws(()=>build({},undefined,false,{...assets,fontAssets:{...assets.fontAssets,'Noto Sans Arabic':{...assets.fontAssets['Noto Sans Arabic'],regular:altered}}}),{code:'docx_font_embedding_restricted'});
});

check('WORD-V14-09','Yamal uses the original mark alone in its centre and a separate organization logo with explicit asset errors',()=>{
  for(const headerLayout of ['yamal','yamal_alt']){
    const {bytes,entries}=build({headerLayout,logoDataUrl:'data:image/png;base64,'+logo.toString('base64'),ministry:true,gov1:'المملكة العربية السعودية',gov2:'وزارة التعليم'}),xml=entries['word/document.xml'];
    const header=parts(xml,'w:tbl').find(t=>t.depth===0&&t.xml.includes('name="yamal-mark"'));assert.ok(header);
    const cells=parts(header.xml,'w:tc').filter(c=>c.depth===0);assert.equal(cells.length,3);
    assert.ok(cells[0].xml.includes('name="school-logo"'));assert.ok(text(cells[0].xml).includes('المملكة العربية السعوديةوزارة التعليم'));
    assert.ok(cells[1].xml.includes('name="yamal-mark"'));assert.equal(text(cells[1].xml),'');
    assert.ok(!cells[1].xml.includes('name="school-logo"'));assert.match(cells[1].xml,/<wp:extent cx="1512000" cy="377614"\/>/);
    assert.equal(count(text(xml),'اسم الطالب'),1);assert.equal(count(text(xml),'رقم الجلوس'),1);
    const files=new Map(readZipStoredSync(bytes));assert.ok([...files.values()].some(data=>data.length===assets.yamalMarkBytes.length&&data.every((value,i)=>value===assets.yamalMarkBytes[i])));
  }
  assert.throws(()=>build({headerLayout:'yamal'},undefined,false,{...assets,yamalMarkBytes:null}),{code:'docx_yamal_asset_missing'});
  assert.throws(()=>build({headerLayout:'yamal_alt'},undefined,false,{...assets,yamalMarkBytes:new Uint8Array(33)}),{code:'docx_yamal_asset_invalid'});
});

check('WORD-V14-10','All review mirror cells use explicit readable leading and retain six 9mm writing rows',()=>{
  const xml=build().entries['word/document.xml'],mirror=parts(xml,'w:tbl').find(t=>t.depth===0&&text(t.xml).startsWith('المصحح'));
  assert.ok(mirror);const rows=parts(mirror.xml,'w:tr').filter(t=>t.depth===0);assert.equal(rows.length,6);
  for(const row of rows)assert.ok(row.xml.includes('<w:trHeight w:val="510" w:hRule="atLeast"/>'));
  for(const p of parts(mirror.xml,'w:p'))assert.match(p.xml,/w:line="340" w:lineRule="exact"/);
});

check('WORD-V14-11','Collections merge selected Arabic/Latin font pairs once and keep numeric footers and resource links',()=>{
  const resources=['sans','naskh'].map((font,i)=>({title:'مورد أصلي '+i,questions:questions.slice(0,2),points:4,sourceVersion:2,url:'https://example.com/learn/'+i,print:{...base,font,headerLayout:i?'school':'yamal'},printAssets:assets}));
  const bytes=buildCollectionBundleDocx({title:'حزمة التدقيق',resources}),files=new Map(readZipStoredSync(bytes)),entries=extractDocxXmlEntries(bytes);
  assert.equal([...files.keys()].filter(name=>name.endsWith('.odttf')).length,6);
  for(const family of ['Noto Sans Arabic','Noto Naskh Arabic','Noto Sans'])assert.equal(count(entries['word/fontTable.xml'],'w:name="'+family+'"'),1);
  for(let i=0;i<2;i++)assert.ok(entries['word/document.xml'].includes('https://example.com/learn/'+i));
  assertSimpleRunning(entries,{collection:true});
});

check('WORD-V14-12','Standalone student and teacher resources retain embedded fonts, original Yamal image and their own source link',()=>{
  const url='https://example.com/learn/standalone-v14';
  const resource={title:'مورد مستقل — التحقق من الأصول',questions:questions.slice(0,2),points:4,sourceVersion:3,url,print:{...base,font:'sans',headerLayout:'yamal',names:[]},printAssets:assets};
  for(const mode of ['student','key']){
    const bytes=buildCollectionBundleDocx({title:'حزمة غير ظاهرة',resources:[resource],resourceOnly:true,mode});
    const files=new Map(readZipStoredSync(bytes)),entries=extractDocxXmlEntries(bytes),visible=text(entries['word/document.xml']);
    assert.equal([...files.keys()].filter(name=>name.endsWith('.odttf')).length,4);
    assert.equal(count(entries['word/fontTable.xml'],'w:name="Noto Sans Arabic"'),1);
    assert.equal(count(entries['word/fontTable.xml'],'w:name="Noto Sans"'),1);
    assert.ok(!entries['word/fontTable.xml'].includes('Noto Naskh Arabic'));
    assert.ok([...files.entries()].some(([name,data])=>name.startsWith('word/media/')&&data.length===assets.yamalMarkBytes.length&&data.every((value,i)=>value===assets.yamalMarkBytes[i])));
    assert.ok(entries['word/document.xml'].includes(url));assert.ok(visible.includes('إصدار المصدر: 3'));
    assert.ok(visible.includes('صفحات المورد'));assert.ok(!visible.includes('صفحات الحزمة'));
    assert.ok(!visible.includes('فهرس الموارد'));assert.ok(!visible.includes('طريقة استخدام الحزمة'));assert.ok(!visible.includes('حزمة غير ظاهرة'));
    for(const [name,xml]of Object.entries(entries))if(/^word\/footer/.test(name))assert.equal(text(xml),'1 / —');
    if(mode==='student')for(const q of resource.questions)assert.ok(visible.includes(q.stem.replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d])));
    else assert.ok(visible.includes('مفتاح الإجابة')||visible.includes('نموذج الإجابة'));
  }
});

check('WORD-V14-13','Preferred family is explicitly licensed Sakkal and Sans minimum leading permits fractions and dense Arabic diacritics',()=>{
  for(const input of [{},{font:'default'},{font:'unknown'}])assert.equal(normalizeSaudiPrintOpts(input).font,'majalla');
  for(const font of ['arial','traditional','majalla','naskh'])assert.equal(normalizeSaudiPrintOpts({font}).font,font);
  const qs=[{id:'lead-fraction',type:'mcq',stem:'حوّل الكسر 1/2 إلى عدد عشري.',options:['1/2','0.5','1.5','2'],correctIndex:1,points:2},{id:'lead-marks',type:'short_answer',stem:'اِقْرَأْ كَلِمَةَ الْمَدْرَسَةِ بِتَأَنٍّ.',answerKey:'المدرسة',points:2}];
  const paragraphs=parts(build({total:4,scoreTableMode:'none'},[{label:'أ',questions:qs}]).entries['word/document.xml'],'w:p');
  const fraction=paragraphs.find(p=>text(p.xml).includes('حوّل الكسر')),marked=paragraphs.find(p=>text(p.xml).includes('اِقْرَأْ'));
  assert.match(fraction.xml,/w:line="400" w:lineRule="atLeast"/);assert.ok(fraction.xml.includes('<m:f>'));
  assert.match(marked.xml,/w:line="432" w:lineRule="atLeast"/);
  const compact=parts(build({headerLayout:'compact'}).entries['word/document.xml'],'w:p');
  assert.ok(compact.find(p=>text(p.xml)==='بسم الله الرحمن الرحيم').xml.includes('<w:sz w:val="19"/>'));
  assert.ok(compact.find(p=>text(p.xml)===title).xml.includes('<w:sz w:val="26"/>'));
});

check('WORD-V14-14','Sans true/false cells fit the checkbox and complete Arabic label without shrinking 12pt text',()=>{
  const xml=build().entries['word/document.xml'];
  const tables=parts(xml,'w:tbl').filter(t=>{const cells=parts(t.xml,'w:tc').filter(c=>c.depth===0);return cells.length===4&&text(cells[2].xml).includes('صواب')&&text(cells[3].xml).includes('خطأ');});
  assert.equal(tables.length,3);
  for(const table of tables){
    const cells=parts(table.xml,'w:tc').filter(c=>c.depth===0);
    for(const cell of cells.slice(2)){assert.match(cell.xml,/<w:tcW w:w="1500" w:type="dxa"\/>/);assert.ok(cell.xml.includes('<w:sz w:val="24"/>'));}
  }
});

check('WORD-V14-15','English context translates an explicit Hijri suffix without changing stored or unmarked years',()=>{
  for(const [year,expected]of [['1448 هـ','1448 AH'],['١٤٤٨ هـ','1448 AH'],['1448هــ','1448 AH'],['1448/1449 هـ','1448/1449 AH'],['2026/2027','2026/2027']]){
    const opts=Object.freeze({...normalizeSaudiPrintOpts({...base,headerLayout:'bilingual',headerLanguage:'en',digits:'en',year})});
    const before=opts.year;
    const entries=extractDocxXmlEntries(buildExamSheetDocx({title,forms:[{label:'A',questions:questions.slice(0,1)}],opts,...assets}));
    const visible=text(entries['word/document.xml']);
    assert.ok(visible.includes('Academic year '+expected),year);
    assert.equal(opts.year,before,'The original print value is unchanged');
    if(year==='2026/2027')assert.ok(!visible.includes('AH'));
  }
  const ar=build({headerLanguage:'ar',year:'1448 هـ'}).entries;
  assert.ok(text(ar['word/document.xml']).includes('١٤٤٨ هـ'));assert.ok(!text(ar['word/document.xml']).includes('AH'));
  for(const headerLayout of ['school','administrative']){
    const ranged=build({headerLayout,headerLanguage:'ar',year:'1448/1449 هـ'}).entries;
    const masthead=parts(ranged['word/document.xml'],'w:tbl')[0].xml;
    assert.equal(count(text(masthead),'١٤٤٨/١٤٤٩ هـ'),1);
    assert.ok(!masthead.includes('<m:oMath'),'A school year is metadata and must not become a fraction');
  }
  const en=build({headerLayout:'bilingual',headerLanguage:'en',digits:'en',term:'الفصل الدراسي الأول',round:'الدور الأول',year:'1448 هـ'}).entries;
  const context=parts(en['word/document.xml'],'w:p').find(p=>text(p.xml).includes('Academic year'));
  const fields=parts(context.xml,'w:dir');assert.equal(fields.length,3);
  const session=fields.find(field=>text(field.xml).includes('Session'));
  assert.equal(text(session.xml),'الدور / Session: First Session');
  assert.ok(!session.xml.includes('1448'));assert.ok(!context.xml.includes('<m:oMath'));
});

check('WORD-V14-16','School and administrative mastheads follow the same five-row reference grid',()=>{
  const header=layout=>parts(build({headerLayout:layout}).entries['word/document.xml'],'w:tbl').find(t=>t.depth===0).xml;
  const school=header('school'),admin=header('administrative');
  assert.equal(school,admin,'Both layouts now use the connected reference masthead');
  for(const table of [school,admin]){
    const columns=Array.from(table.matchAll(/<w:gridCol w:w="(\d+)"/g),m=>Number(m[1]));
    const total=columns.reduce((n,w)=>n+w,0);
    assert.deepEqual(columns.map(w=>Math.round(w*100/total)),[36,28,12,24]);
    assert.equal(count(table,'<w:vMerge w:val="restart"/>'),2);
    assert.equal(count(table,'<w:vMerge/>'),8);
    const rows=parts(table,'w:tr').filter(r=>r.depth===0);
    assert.equal(rows.length,5);
    assert.deepEqual(rows.map(row=>text(parts(row.xml,'w:tc')[2].xml)),['المادة','الصف','الفصل','العام الدراسي','الزمن']);
    for(const row of rows)assert.match(row.xml,/<w:cantSplit\/><w:trHeight w:val="320" w:hRule="atLeast"\/>/);
    for(const side of ['top','bottom','left','right','insideH','insideV'])assert.ok(table.includes('<w:'+side+' w:val="single"'));
    for(const shading of table.matchAll(/<w:shd[^>]+w:fill="([^"]+)"[^>]*\/>/g))assert.equal(shading[1],'FFFFFF');
  }
});

check('WORD-V14-17','Bilingual review mirror fits both role labels without shrinking text or changing other cliches',()=>{
  for(const headerLayout of ['school','administrative','compact','academic','bilingual','yamal','yamal_alt','worksheet','collection']){
    const xml=build({headerLayout,staffGender:'male'}).entries['word/document.xml'];
    const mirror=parts(xml,'w:tbl').find(t=>t.depth===0&&text(t.xml).startsWith('المصحح'));
    assert.ok(mirror,headerLayout+' review mirror');
    const grid=/<w:tblGrid>[\s\S]*?<\/w:tblGrid>/.exec(mirror.xml)?.[0]||'';
    const widths=[...grid.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map(m=>Number(m[1]));
    assert.equal(widths.length,3);
    const total=widths.reduce((sum,width)=>sum+width,0),expected=headerLayout==='bilingual'?[26,34,40]:[18,42,40];
    widths.forEach((width,i)=>assert.ok(Math.abs(width-total*expected[i]/100)<=1,headerLayout+' column '+i));
    const rows=parts(mirror.xml,'w:tr').filter(t=>t.depth===0);assert.equal(rows.length,6);
    for(const row of rows)assert.match(row.xml,/<w:trHeight w:val="510" w:hRule="atLeast"\/>/);
    for(const paragraph of parts(mirror.xml,'w:p'))assert.match(paragraph.xml,/w:line="340" w:lineRule="exact"/);
    for(const size of mirror.xml.matchAll(/<w:sz(?:Cs)? w:val="(\d+)"\/>/g))assert.equal(Number(size[1]),21);
    if(headerLayout==='bilingual')for(const role of ['المصحح / Grader','التوقيع / Signature','المراجع / Reviewer','المدقق / Auditor'])assert.ok(text(mirror.xml).includes(role));
  }
});

check('WORD-V14-18','English child options explicitly override the Arabic table default while preserving A-D data order',()=>{
  const reading={id:'mixed-direction',type:'reading_comprehension',stem:'أجب عن السؤالين.',passage:'نص عربي لتقييم وحدات القياس.',points:4,subQuestions:[
    {id:'mixed-child-en',type:'mcq',stem:'Which unit measures length?',options:['metre','litre','kilogram','second'],correctIndex:0,points:2},
    {id:'mixed-child-ar',type:'mcq',stem:'أي وحدة تقيس الطول؟',options:['متر','لتر','كيلوجرام','ثانية'],correctIndex:0,points:2},
  ]};
  const forms=[{label:'أ',questions:[reading]}],before=JSON.stringify(forms),entries=build({total:4,isLtr:false,staffGender:'male'},forms).entries;
  assert.match(entries['word/styles.xml'],/w:styleId="TableNormal"[\s\S]*?<w:bidiVisual\/>/,'The document retains its Arabic default table style');
  const tables=parts(entries['word/document.xml'],'w:tbl');
  const english=tables.find(t=>text(t.xml).startsWith('Ametre')),arabic=tables.find(t=>text(t.xml).startsWith('أمتر'));
  assert.ok(english);assert.ok(arabic);
  assert.match(english.xml,/^<w:tbl><w:tblPr><w:bidiVisual w:val="0"\/>/);
  assert.match(arabic.xml,/^<w:tbl><w:tblPr><w:bidiVisual\/>/,'RTL tables keep their original direction');
  assert.deepEqual(parts(english.xml,'w:tc').filter(c=>c.depth===0).map(c=>text(c.xml)),['A','metre','B','litre','C','kilogram','D','second']);
  assert.deepEqual(parts(arabic.xml,'w:tc').filter(c=>c.depth===0).map(c=>text(c.xml)),['أ','متر','ب','لتر','ج','كيلوجرام','د','ثانية']);
  for(const p of parts(english.xml,'w:p'))assert.match(p.xml,/<w:bidi w:val="0"\/>/);
  const enHeader=build({total:4,isLtr:false,headerLanguage:'en',headerLayout:'bilingual',staffGender:'male'},forms).entries['word/document.xml'];
  const composite=parts(enHeader,'w:tbl').find(t=>t.depth===0&&text(t.xml).startsWith('المصحح / Grader'));
  assert.ok(composite);assert.match(composite.xml,/^<w:tbl><w:tblPr><w:bidiVisual w:val="0"\/>/,'Composite LTR tables also cancel the inherited RTL style');
  assert.equal(JSON.stringify(forms),before);
});

check('WORD-V14-19','Only bounded short readings keep passage, child questions and writing space in one unsplit row',()=>{
  const passage='نص القراءة المحدود للمراجعة: في المكتبة كتب علمية ولغوية.';
  const reading={id:'bounded-reading',type:'reading_comprehension',stem:'أجب عن الفرعين التاليين.',passage,points:4,subQuestions:[
    {id:'bounded-en',type:'mcq',stem:'Which unit measures length?',options:['metre','litre','kilogram','second'],correctIndex:0,points:2},
    {id:'bounded-ar',type:'short_answer',stem:'فسّر إجابتك بالعربية.',answerKey:'إجابة مقبولة',answerLines:2,points:2},
  ]};
  const render=q=>build({total:4},[{label:'أ',questions:[q]}]).entries['word/document.xml'];
  const containing=(xml,q)=>parts(xml,'w:tbl').filter(t=>t.depth===0&&text(t.xml).includes(q.passage)&&q.subQuestions.every(child=>text(t.xml).includes(child.stem)));
  const shortXml=render(reading),groups=containing(shortXml,reading);assert.equal(groups.length,1);
  const rows=parts(groups[0].xml,'w:tr').filter(r=>r.depth===0);assert.equal(rows.length,1);assert.match(rows[0].xml,/<w:cantSplit\/>/);
  assert.equal(parts(groups[0].xml,'w:p').filter(p=>p.xml.includes('w:val="dotted"')).length,2,'Both handwriting lines remain in the protected block');
  const longReading={...reading,passage:passage.repeat(30)};
  assert.equal(containing(render(longReading),longReading).length,0,'Long passage remains free to paginate');
  const tallReading={...reading,passage:'نص عربي '.repeat(70),subQuestions:Array.from({length:4},(_,i)=>({id:'tall-'+i,type:'short_answer',stem:'سؤال عربي '.repeat(18),answerKey:'إجابة',answerLines:1,points:1}))};
  const tallXml=render(tallReading);assert.equal(containing(tallXml,tallReading).length,0,'Conservative height budget rejects a text-heavy reading even below the character caps');
  const writing=parts(tallXml,'w:p').filter(p=>p.xml.includes('w:val="dotted"'));assert.equal(writing.length,4);
  for(const p of writing)assert.ok(!p.xml.includes('<w:keepNext/>'),'A tall reading does not chain its child answer spaces across pages');
});

check('WORD-V14-20','Naskh punctuation uses glyph-covered embedded runs without changing Arabic shaping, direction, styles or OMML',()=>{
  const fontHas=(data,point)=>{
    let cmap=0;
    for(let i=0;i<data.readUInt16BE(4);i++){const at=12+i*16;if(data.toString('ascii',at,at+4)==='cmap')cmap=data.readUInt32BE(at+8);}
    assert.ok(cmap,'font cmap exists');
    for(let i=0;i<data.readUInt16BE(cmap+2);i++){
      const base=cmap+data.readUInt32BE(cmap+4+i*8+4),format=data.readUInt16BE(base);
      if(format===12){for(let j=0;j<data.readUInt32BE(base+12);j++){const at=base+16+j*12,start=data.readUInt32BE(at),end=data.readUInt32BE(at+4);if(point>=start&&point<=end&&data.readUInt32BE(at+8)+point-start)return true;}}
      if(format===4&&point<=65535){
        const n=data.readUInt16BE(base+6)/2,endAt=base+14,startAt=endAt+n*2+2,deltaAt=startAt+n*2,rangeAt=deltaAt+n*2;
        for(let j=0;j<n;j++)if(point>=data.readUInt16BE(startAt+j*2)&&point<=data.readUInt16BE(endAt+j*2)){
          const delta=data.readInt16BE(deltaAt+j*2),range=data.readUInt16BE(rangeAt+j*2);
          const glyph=range?data.readUInt16BE(rangeAt+j*2+range+(point-data.readUInt16BE(startAt+j*2))*2):point;
          if(glyph&&((glyph+delta)&65535))return true;
        }
      }
    }
    return false;
  };
  const sample='نَصّ عربي: ٦ × ٢ = ١٢، (صواب) ... … ______ / – — · + % ± ÷ «A» [B] {C} ،؛؟ \u2009 \u202F';
  for(const bold of [false,true]){
    const face=bold?'bold':'regular',xml=runXml(sample,{font:'Noto Sans',csFont:'Noto Naskh Arabic',rtl:true,bold,italic:true,underline:true,shading:'F8FAFC',size:25});
    assert.equal(text(xml),sample,'Splitting fonts retains every source character and its order');
    const runs=parts(xml,'w:r');assert.ok(runs.length>1);
    for(const r of runs){
      const family=/w:cs="([^"]+)"/.exec(r.xml)?.[1];assert.ok(['Noto Naskh Arabic','Noto Sans'].includes(family));
      assert.match(r.xml,/<w:rtl\/>/);assert.match(r.xml,/<w:sz w:val="25"\/><w:szCs w:val="25"\/>/);
      assert.match(r.xml,/<w:i\/><w:iCs\/>/);assert.match(r.xml,/<w:u w:val="single"\/>/);assert.ok(r.xml.includes('w:fill="F8FAFC"'));
      assert.equal(r.xml.includes('<w:b/><w:bCs/>'),bold);
      for(const ch of text(r.xml))assert.ok(fontHas(assets.fontAssets[family][face],ch.codePointAt(0)),family+' '+face+' covers '+ch);
    }
    const arabic=runs.find(r=>text(r.xml).includes('نَصّ'));assert.ok(arabic.xml.includes('w:cs="Noto Naskh Arabic"'),'Arabic letters and attached marks remain one Naskh run');
    for(const symbol of ['×','=','(',')','_','—','·','…','/','+','%'])assert.ok(runs.filter(r=>text(r.xml).includes(symbol)).every(r=>r.xml.includes('w:cs="Noto Sans"')));
    for(const normal of ['... ',':','،','؛','؟'])assert.ok(runs.some(r=>text(r.xml).includes(normal)&&r.xml.includes('w:cs="Noto Naskh Arabic"')),'Covered Arabic punctuation remains with Naskh');
    for(const family of ['Noto Sans Arabic','Arial'])assert.equal(parts(runXml(sample,{font:family,csFont:family,bold}),'w:r').length,1,'Other font paths do not split');
    const ltr=runXml('A = B',{font:'Noto Sans',csFont:'Noto Naskh Arabic',rtl:false,forceLtr:true,size:25});
    for(const r of parts(ltr,'w:r'))assert.match(r.xml,/<w:rtl w:val="0"\/>/,'Explicit LTR is retained');
  }
  const rich=docxParagraph('1/2',{font:'Noto Sans',csFont:'Noto Naskh Arabic',rtl:true});
  assert.equal(parts(rich,'m:f').length,1,'Native OMML fraction remains a fraction');
  assert.ok(rich.includes('<m:num>')&&rich.includes('<m:den>'));
});

check('WORD-V14-21','Naskh true-false cells retain 12.5pt options with the same safe 1500twip width as Sans',()=>{
  const forms=[{label:'أ',questions:[{id:'naskh-tf',type:'true_false',stem:'عبارة عربية واضحة.',answerKey:true,points:1}]}];
  for(const [font,width,size]of [['naskh',1500,25],['sans',1500,24],['arial',1080,22]]){
    const xml=build({font,total:1,scoreTableMode:'none'},forms).entries['word/document.xml'];
    const tables=parts(xml,'w:tbl').filter(t=>text(t.xml).includes('عبارة عربية واضحة.')&&parts(t.xml,'w:tc').filter(c=>c.depth===0).length===4);
    assert.equal(tables.length,1);
    const table=tables[0];
    assert.ok(table);const cells=parts(table.xml,'w:tc').filter(c=>c.depth===0);assert.equal(cells.length,4);
    for(const [i,label]of [[2,'صواب'],[3,'خطأ']]){
      assert.ok(text(cells[i].xml).includes(label));assert.match(cells[i].xml,new RegExp('<w:tcW w:w="'+width+'"'));
      for(const value of cells[i].xml.matchAll(/<w:sz(?:Cs)? w:val="(\d+)"\/>/g))assert.equal(Number(value[1]),size);
    }
  }
});

check('WORD-V14-22','A bounded last question shares a non-splitting row with the closing in each form',()=>{
  const fixture=questions.slice(0,6);
  for (const key of [false,true]){
    const {entries}=build({font:'naskh',total:12,names:[],keyStyle:'inplace',closingSignatures:true},[{label:'أ',questions:fixture},{label:'ب',questions:fixture}],key);
    const xml=entries['word/document.xml'];
    assert.ok(!text(xml).includes('exam_'));
    const tails=parts(xml,'w:tbl').filter(t=>t.depth===0&&text(t.xml).includes('انتهت الأسئلة'));
    assert.equal(tails.length,2);
    for(const tail of tails){
      const rows=parts(tail.xml,'w:tr').filter(r=>r.depth===0);
      assert.equal(rows.length,1);
      assert.ok(rows[0].xml.startsWith('<w:tr><w:trPr><w:cantSplit/>'));
      assert.ok(text(tail.xml).includes('فقرة تدريب أصلية ٦'));
      assert.ok(text(tail.xml).includes('التوقيع'));
      assert.ok(text(tail.xml).includes('رمز المطابقة'));
    }
  }
});

for(const [name,extra,key]of [['Word-V14-Inline.docx',{},false],['Word-V14-Cover.docx',{coverMode:'separate',scoreTableMode:'administrative'},false],['Word-V14-Key.docx',{},true]])await fs.writeFile(path.join(output,name),build(extra,undefined,key).bytes);
await fs.writeFile(path.join(output,'receipt.json'),JSON.stringify({checks,passed:checks.filter(c=>c.status==='pass').length,failed:checks.filter(c=>c.status==='fail').length,questions:questions.length,marks:questions.reduce((n,q)=>n+q.points,0),scope:'OOXML only; separate LibreOffice/actual download acceptance required'},null,2));
if(checks.some(c=>c.status==='fail'))process.exitCode=1;
