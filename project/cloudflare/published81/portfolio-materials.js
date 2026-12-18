// The school dossier uses a student-safe projection of the active platform bank.
// This module also runs in the browser as an ES module. It never loads the teacher bank.
import { resolveSkillAlignment, resolveSkillDifficulty } from './skill-enrichment-data.js';
const grades = {g3:'الثالث الابتدائي', g6:'السادس الابتدائي', g9:'الثالث المتوسط'};
const subjects = {reading:'القراءة', math:'الرياضيات', science:'العلوم'};
const origins = new Set(['platform-original','verified-math-template','computed-math-template',
  'authored-outcome-question','authored-transfer-question','authored-followup-question']);
const letters = ['أ','ب','ج','د'];
const number = new Intl.NumberFormat('ar-SA');
const txt = value => typeof value === 'string' ? value.trim() : '';
const evidenceKey = item => txt(item.evidenceId) || item.id;
function uniqueEvidenceItems(items) {
  const seen = new Set();
  return items.filter(item => {
    const key = evidenceKey(item);
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
}
const all = value => value == null || value === '' || value === 'all';
const pathLabel = (grade, subject) => grades[grade] + ' · ' + subjects[subject];
const svgPath = /^figures\/[a-zA-Z0-9_-]+\.svg$/;
const approach = {
  reading:['ضع خطًا تحت العبارة المرتبطة بالمطلوب.','اكتب ما فهمته بكلماتك واربطه بعبارة من النص.','راجع اختيارًا آخر وبيّن أين يخالف النص.'],
  math:['حدّد المعطيات والمطلوب، وسجّل الوحدة إن وجدت.','مثّل العلاقة برسم أو عملية، ثم اكتب خطواتك.','تحقّق بالتقدير أو بالتعويض أو بعملية عكسية مناسبة.'],
  science:['حدّد الظاهرة أو المتغير الوارد في السؤال.','صف الملاحظة أو المعلومة ذات الصلة، ثم فسّرها بالمفهوم العلمي.','قارن تفسيرك ببديل واحد وحدّد الدليل الذي يرجّح أحدهما.'],
};

// These two active reading skills otherwise have only PDF-bound questions or
// reserved reassessments. The following six new passages are original portfolio
// material; their identifiers and attribution remain distinct from bank items.
const readingSupplements = [
  {grade:'g3',anchor:'test-g3-reading-4',slug:'explicit-detail',name:'استرجاع معلومة صريحة',rows:[
    ['قبل الفسحة رتّب بدر ثلاثة كتب على الرف الأزرق. وضع علبة الأقلام على طاولة المعلّم ثم خرج إلى الساحة.','أين وضع بدر علبة الأقلام؟',['في الساحة','على الرف الأزرق','على طاولة المعلّم','في حقيبته']],
    ['ثبّتت مها ورقة صفراء على باب الفصل صباح الأحد. كتبت فيها أن لقاء القراءة سيكون يوم الثلاثاء بعد الفسحة.','في أي يوم سيُعقد لقاء القراءة؟',['الثلاثاء','الأحد','الإثنين','الخميس']],
    ['حمل سعد زجاجة ماء وحبلًا قصيرًا إلى الحديقة. ملأ الوعاء بالماء، ثم ربط بالحبل غصنًا صغيرًا إلى عصا.','بماذا ربط سعد الغصن إلى العصا؟',['بشريط ورقي','بسلك طويل','بخيط صوف','بحبل قصير']],
  ]},
  {grade:'g6',anchor:'test-g6-reading-1',slug:'central-idea',name:'الفكرة الرئيسة',rows:[
    ['كانت مجموعات النادي تعيد الأدوات إلى صناديق متشابهة، فيطول البحث عنها في اليوم التالي. وضع الفريق صورة لمحتويات كل صندوق على غطائه، وخصص مكانًا ثابتًا له. بعد أسبوع قصُر زمن التجهيز، وصار الأعضاء يبدؤون نشاطهم في الموعد.','أي عبارة تعبّر عن الفكرة الرئيسة للنص؟',['تتشابه أغطية صناديق النادي.','يساعد تنظيم الأدوات على بدء العمل في وقته.','يجتمع أعضاء النادي يوميًا لرسم الصور.','يحتاج كل عضو إلى صندوق خاص.']],
    ['زارت هدى سوقًا قديمًا لتكتب عنه. قرأت لوحة التعريف، ثم قابلت بائعًا يعمل هناك منذ صغره. وصفت اللوحة تاريخ البناء، وأخبرها البائع كيف تغير استعمال الدكاكين. جمعت في مقالتها التاريخ المكتوب والتجربة الشخصية، فظهرت جوانب لم يكشفها مصدر واحد.','أي فكرة تجمع أجزاء النص؟',['يحب البائع عمله منذ صغره.','اللوحات أقدم من مباني السوق.','يفضّل الزوار الدكاكين الكبيرة.','الجمع بين مصادر مختلفة يوسّع فهم المكان.']],
    ['لاحظ طلاب أن بعض أوراق التجارب تضيع عند انتقالها بين المجموعات. وضعوا لكل تجربة ملفًا يحمل اسمها، واختاروا في كل مجموعة مسؤولًا يعيد الورقة إليه. استطاعوا في نهاية الشهر الرجوع إلى تجاربهم ومقارنة ملاحظاتهم السابقة بالجديدة.','ما الفكرة التي ركز عليها الكاتب؟',['حفظ السجلات بطريقة منظّمة يتيح الاستفادة منها لاحقًا.','تحتاج المقارنة إلى تجارب يومية طوال الشهر.','تنجح التجربة عندما يكتبها طالب واحد.','تختلف أسماء الملفات باختلاف ألوان الورق.']],
  ]},
];

function stimulusFor(stimulus, figures) {
  if (!stimulus) return null;
  if (stimulus.type === 'table' && Array.isArray(stimulus.columns) && stimulus.columns.length &&
      stimulus.columns.every(value => typeof value === 'string' && value.trim()) && Array.isArray(stimulus.rows) &&
      stimulus.rows.length && stimulus.rows.every(row => Array.isArray(row) && row.length === stimulus.columns.length &&
        row.every(value => ['string','number'].includes(typeof value)))) {
    return {type:'table', caption:txt(stimulus.caption), columns:stimulus.columns.map(String), rows:stimulus.rows.map(row=>row.map(String))};
  }
  if (stimulus.type === 'image' && svgPath.test(stimulus.src) && txt(stimulus.alt)) {
    const svg = figures?.['/' + stimulus.src];
    if (typeof svg === 'string' && svg.startsWith('<svg') && svg.length < 65000)
      return {type:'image', svg, alt:stimulus.alt, caption:txt(stimulus.caption)};
  }
  return false;
}

function publicItem(q, withdrawn, figures, passages) {
  if (!q || !origins.has(q.origin) || q.reviewedPdf !== false || q.sourcePage != null ||
      q.provenance?.officialQuestion === true || q.reassessment === true ||
      [q.id,q.baseQuestionId,q.referenceQuestionId].some(id=>id && withdrawn.has(id)) ||
      !txt(q.id) || !txt(q.skill) || !txt(q.question) || !Array.isArray(q.options) || q.options.length !== 4 ||
      q.options.some(v=>!txt(v)) || new Set(q.options.map(v=>v.normalize('NFKC').trim())).size !== 4 ||
      q.figure || q.passageId || q.figureId) return null;
  let question = q.question.trim();
  // Only the two first-party practice collections are permitted here. Questions
  // linked to the passages from external PDFs never enter the portable dossier.
  if (q.passage) {
    const ref = passages[q.passage];
    if (q.subject!=='reading' || q.origin!=='platform-original' || typeof q.passage!=='string' ||
        !q.passage.startsWith('supp-'+q.grade+'-reading-') && !q.passage.startsWith('practice-'+q.grade+'-reading-') ||
        ref?.id!==q.passage || !txt(ref.body)) return null;
    question = 'اقرأ النص: «' + ref.body.trim() + '»\n' + question;
  }
  if (q.subject === 'reading' && !/^اقرأ النص[:：]\s*«[\s\S]+»\s*\n\s*\S/u.test(question)) return null;
  const stimulus = stimulusFor(q.stimulus,figures);
  if (stimulus === false) return null;
  return {id:q.id, evidenceId:evidenceKey(q), question, options:q.options.map(v=>v.trim()), stimulus};
}

export function projectPortfolioBank(questions, withdrawn, enrichmentFor, figures = {}, passages = {}) {
  if (!Array.isArray(questions) || !(withdrawn instanceof Set) || typeof enrichmentFor !== 'function')
    throw Error('portfolio_bank_unavailable');
  const paths = [];
  for (const grade of Object.keys(grades)) for (const subject of Object.keys(subjects)) {
    if (grade !== 'g3' || subject !== 'science') paths.push({grade,subject,label:pathLabel(grade,subject),skills:[]});
  }
  const index = new Map(paths.map(path => [path.grade + '/' + path.subject, new Map()]));
  const skillSourceItems = new Map();
  for (const q of questions) {
    if (!q?.grade || !q?.subject || !q?.skill) continue;
    const k = q.grade + '/' + q.subject + '/' + q.skill;
    if (!skillSourceItems.has(k)) skillSourceItems.set(k, []);
    skillSourceItems.get(k).push(q);
  }
  for (const q of questions) {
    const groups = index.get(q.grade + '/' + q.subject);
    if (!groups) continue;
    const item = publicItem(q,withdrawn,figures,passages);
    if (!item) continue;
    let skill = groups.get(q.skill);
    if (!skill) {
      const enrichment = enrichmentFor({grade:q.grade,subject:q.subject,name:q.skill});
      if (!txt(enrichment?.task) || !Array.isArray(enrichment.criteria) || !enrichment.criteria.length ||
          enrichment.criteria.some(c=>!txt(c))) continue;
      const sourceItems = skillSourceItems.get(q.grade + '/' + q.subject + '/' + q.skill) || [];
      skill = {id:q.skillId || q.id,label:q.skill,group:txt(q.group),items:[],
        alignment:resolveSkillAlignment(q.grade,q.subject,q.skill,sourceItems),
        difficulty:resolveSkillDifficulty(q.grade,q.subject,q.skill,sourceItems),
        enrichment:{task:enrichment.task,criteria:enrichment.criteria.map(String)}};
      groups.set(q.skill,skill);
    }
    const provenance = q.provenance;
    if (!skill.alignment && provenance?.alignment === 'selected-outcome' &&
        /^\d+(?:-\d+)+$/.test(provenance.outcomeCode) && Number.isInteger(provenance.referencePage))
      skill.alignment = {code:provenance.outcomeCode,page:provenance.referencePage};
    // Reserve separate classroom items. Summaries of hundreds of generated
    // numeric variants do not improve the downloadable portfolio.
    if (skill.items.length < 5 && !skill.items.some(old => old.id === item.id || old.question === item.question || evidenceKey(old) === evidenceKey(item)))
      skill.items.push(item);
  }
  for (const original of readingSupplements) {
    const group=index.get(original.grade+'/reading');
    const anchor=questions.find(q=>q.id===original.anchor && q.grade===original.grade && q.subject==='reading' && q.skill===original.name);
    if (!anchor || withdrawn.has(original.anchor) || group.has(original.name)) continue;
    const enrichment=enrichmentFor({grade:original.grade,subject:'reading',name:original.name});
    if (!txt(enrichment?.task) || !Array.isArray(enrichment.criteria)) continue;
    const items=original.rows.map(([passage,prompt,options],i)=>{
      const id='portfolio-'+original.grade+'-'+original.slug+'-'+(i+1);
      return {id,evidenceId:id,question:'اقرأ النص: «'+passage+'»\n'+prompt,options:options.slice(),stimulus:null};
    }).filter(item=>!withdrawn.has(item.id));
    if (!items.length) continue;
    const sourceItems = skillSourceItems.get(original.grade + '/reading/' + original.name) || [];
    group.set(original.name,{id:'skill-'+original.anchor,label:original.name,group:txt(anchor.group),
      alignment:resolveSkillAlignment(original.grade,'reading',original.name,sourceItems),
      difficulty:resolveSkillDifficulty(original.grade,'reading',original.name,sourceItems),
      items,enrichment:{task:enrichment.task,criteria:enrichment.criteria.map(String)}});
  }
  for (const path of paths) path.skills = Array.from(index.get(path.grade+'/'+path.subject).values());
  return {version:1,paths};
}

export async function load() {
  const response = await fetch('/portfolio-materials.json',{credentials:'same-origin',cache:'no-store'});
  if (!response.ok) throw Error('تعذّر تحميل مواد ملف نافس. أعد المحاولة بعد استعادة الاتصال.');
  const catalog = await response.json();
  if (catalog.version !== 1 || !Array.isArray(catalog.paths) || catalog.paths.length !== 8)
    throw Error('تعذّر التحقق من فهرس مواد ملف نافس.');
  return catalog;
}

export function paths(catalog) {
  return catalog.paths.map(({grade,subject,label})=>({grade,subject,label}));
}

const filtered = (catalog,grade,subject) => catalog.paths.filter(p=>(all(grade) || p.grade===grade) && (all(subject) || p.subject===subject));

export function skills(catalog,grade,subject) {
  return filtered(catalog,grade,subject).flatMap(p=>p.skills.map(({id,label,group})=>({id,label,group,grade:p.grade,subject:p.subject})));
}

function representative(skills) {
  const groups = new Set(), chosen = [];
  // Prefer examples with enough material to support all three classroom stages.
  for (const skill of [...skills].sort((a,b)=>Number(b.items.length>=3)-Number(a.items.length>=3))) {
    if (!groups.has(skill.group)) { groups.add(skill.group); chosen.push(skill); }
    if (chosen.length === 3) break;
  }
  for (const skill of skills) {
    if (chosen.length === 3) break;
    if (!chosen.includes(skill)) chosen.push(skill);
  }
  return chosen;
}

export function select(catalog,{grade='',subject='',skill=''} = {}) {
  const scope = filtered(catalog,grade,subject);
  if (!scope.length) throw Error('لا يتوافر هذا الصف والمجال ضمن مسارات نافس.');
  const selected = [];
  for (const path of scope) {
    // Also defend older or external catalogs before choosing classroom stages.
    // Missing evidence metadata keeps the item's own identity as a fallback.
    const matches = path.skills.filter(s=>all(skill) || s.id===skill)
      .map(s=>({...s,items:uniqueEvidenceItems(s.items)})).filter(s=>s.items.length);
    if (!matches.length) {
      if (!all(skill)) continue;
      throw Error('لا توجد مواد قابلة للطباعة لمسار ' + path.label + '.');
    }
    const focus = representative(matches);
    const diagnostic = [], usedEvidence = new Set();
    const addDiagnostic = (skill,item) => {
      const key=evidenceKey(item);if(usedEvidence.has(key))return;
      diagnostic.push({skill,item});usedEvidence.add(key);
    };
    // Leave another question available at this skill for supported practice and,
    // whenever possible, a fresh independent check.
    if (focus.length===1) {
      const items=focus[0].items;
      for (const q of items.slice(0,Math.max(1,Math.min(3,items.length-2)))) addDiagnostic(focus[0],q);
    } else for (const s of focus) {
      const item=s.items.find(q=>!usedEvidence.has(evidenceKey(q)));
      if(item)addDiagnostic(s,item);
    }
    const primary=focus[0];
    const unused=primary.items.filter(q=>!usedEvidence.has(evidenceKey(q)));
    const guided=unused.length>1 ? unused.shift() : null, check=unused.shift() || null;
    selected.push({grade:path.grade,subject:path.subject,label:path.label,skills:matches,focus,diagnostic,guided,check,primary});
  }
  if (!selected.length) throw Error('المهارة المختارة غير متاحة في هذا النطاق. حدّث الاختيار ثم أعد المحاولة.');
  const label=selected.length===1 ? selected[0].label + (!all(skill) ? ' · '+selected[0].primary.label : '') :
    [grades[grade],subjects[subject]].filter(Boolean).join(' · ') || 'جميع الصفوف والمجالات المستهدفة';
  return {label,paths:selected,skillCount:selected.reduce((n,p)=>n+p.skills.length,0),questionCount:selected.reduce((n,p)=>n+p.diagnostic.length,0)};
}

function element(doc,tag,text,cls) {
  const el = doc.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function list(doc,parent,values,tag='ul') {
  const ul=element(doc,tag);
  for (const value of values) ul.append(element(doc,'li',value));
  parent.append(ul);
}
function table(doc,headers,rows,caption) {
  const table=element(doc,'table',null,'pf-material-table');
  if (caption) table.append(element(doc,'caption',caption));
  const head=table.createTHead().insertRow();
  for (const value of headers) {
    const th=element(doc,'th',value);th.scope='col';head.append(th);
  }
  const body=table.createTBody();
  for (const row of rows) {
    const tr=body.insertRow();
    for (const value of row) tr.append(element(doc,'td',value));
  }
  return table;
}

const svgElements = new Set('svg g rect circle ellipse line polyline polygon path text tspan title desc'.split(' '));
const svgAttributes = new Set('viewBox width height x y x1 y1 x2 y2 dx dy cx cy r rx ry d points transform fill fill-rule stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray opacity fill-opacity font-size font-weight font-family text-anchor dominant-baseline direction unicode-bidi'.split(' '));
function drawFigure(doc,stimulus) {
  // Reconstruct geometric shapes from the platform-owned figure dictionary.
  // Active elements, URLs, stylesheets and events never enter the exported HTML.
  const ns='http://www.w3.org/2000/svg';
  const parsed=new DOMParser().parseFromString(stimulus.svg,'image/svg+xml');
  function clone(node) {
    if (!svgElements.has(node.localName) || node.namespaceURI!==ns) return null;
    const copy=doc.createElementNS(ns,node.localName);
    for (const attr of node.attributes) if (svgAttributes.has(attr.name) && !/url\s*\(/i.test(attr.value))
      copy.setAttribute(attr.name,attr.value);
    for (const child of node.childNodes) {
      if (child.nodeType===3) copy.append(doc.createTextNode(child.textContent));
      else if (child.nodeType===1) {const part=clone(child); if (part) copy.append(part);}
    }
    return copy;
  }
  const svg=clone(parsed.documentElement);
  if (!svg) throw Error('تعذّر تضمين الرسم المصاحب لأحد أسئلة الملف.');
  svg.setAttribute('role','img');svg.setAttribute('aria-label',stimulus.alt);
  const figure=element(doc,'figure',null,'pf-material-figure');figure.append(svg);
  if (stimulus.caption) figure.append(element(doc,'figcaption',stimulus.caption));
  return figure;
}
function showStimulus(doc,parent,s) {
  if (s?.type==='table') parent.append(table(doc,s.columns,s.rows,s.caption));
  if (s?.type==='image') parent.append(drawFigure(doc,s));
}
function parts(question) {
  const result = /^اقرأ النص[:：]\s*«([\s\S]+)»\s*\n\s*([\s\S]+)$/u.exec(question);
  return result ? {passage:result[1],prompt:result[2]} : {passage:null,prompt:question};
}
function question(doc,parent,item,title,reading) {
  const q=element(doc,'article',null,'pf-material-question');
  q.append(element(doc,'h4',title,'pf-question-heading'));
  const {passage,prompt}=parts(item.question);
  if (passage) {
    if(reading && !reading.first){
      q.append(element(doc,'p','استعن بنص القراءة '+number.format(reading.number)+' للإجابة.','pf-material-caption'));
    } else {
      const source=element(doc,'div',null,'pf-reading-group');
      const title=reading?'نص القراءة '+number.format(reading.number)+' للأسئلة '+reading.questions.map(i=>number.format(i)).join('، '):'اقرأ النص';
      source.append(element(doc,'p',title,'pf-reading-source'),element(doc,'blockquote',passage,'pf-material-passage'));
      q.append(source);
    }
  }
  showStimulus(doc,q,item.stimulus);
  q.append(element(doc,'p',prompt,'pf-material-stem'));
  const ul=element(doc,'ul',null,'pf-material-options');
  item.options.forEach((value,index)=>{
    const choice=element(doc,'li');
    choice.append(element(doc,'span',letters[index],'pf-option-letter'),doc.createTextNode(' · '),element(doc,'span',value,'pf-option-text'));
    ul.append(choice);
  });
  q.append(ul);parent.append(q);
}
function modelQuestions(doc,block,path){
  const passages=new Map();
  for(const [i,{item}] of path.diagnostic.entries()){
    const {passage}=parts(item.question);
    if(!passage)continue;
    if(!passages.has(passage))passages.set(passage,{questions:[]});
    passages.get(passage).questions.push(i+1);
  }
  let sharedCount=0;
  for(const group of passages.values())if(group.questions.length>1)group.number=++sharedCount;
  path.diagnostic.forEach(({skill,item},i)=>{
    const reading=passages.get(parts(item.question).passage);
    const shared=reading?.questions.length>1?{...reading,first:reading.questions[0]===i+1}:null;
    question(doc,block,item,'السؤال '+number.format(i+1)+' · '+skill.label,shared);
  });
  if(path.diagnostic.some(({item})=>item.id.startsWith('portfolio-')))
    block.append(element(doc,'p','يتضمن هذا النموذج مادة قراءة أعدّتها المنصة للملف المدرسي.','pf-material-caption'));
}
function answerSheet(doc,block,path){
  const rows=path.diagnostic.map(({skill},i)=>[number.format(i+1),skill.label,...letters.map(()=>'')]);
  const answer=table(doc,['السؤال','المهارة',...letters],rows);
  answer.classList.add('pf-answer-sheet');
  for(const [i,row] of Array.from(answer.tBodies[0].rows).entries()){
    letters.forEach((letter,j)=>{
      const mark=element(doc,'span','○','pf-answer-mark');
      mark.setAttribute('role','img');mark.setAttribute('aria-label','خانة '+letter+' للسؤال '+number.format(i+1));
      row.cells[j+2].append(mark);
    });
  }
  block.append(answer);
}
function reasoningPrompt(subject,stimulus){
  if(stimulus?.type==='table')return 'اكتب القيم التي اعتمدت عليها في الجدول واشرح كيف تؤيد إجابتك.';
  if(stimulus?.type==='image')return 'اذكر التفصيل الذي قرأته في الرسم واشرح كيف توصّلت منه إلى إجابتك.';
  if(subject==='reading')return 'استشهد بعبارة من النص واشرح علاقتها بالاختيار الذي سجلته.';
  if(subject==='math')return 'اكتب خطوات حلّك وبيّن كيف تحققت من النتيجة.';
  return 'اشرح اختيارك مستندًا إلى معلومة علمية أو ملاحظة من السؤال.';
}
function responseSpace(doc,parent,label) {
  parent.append(element(doc,'p',label,'pf-response-label'),element(doc,'hr',null,'pf-response-line'));
}
function formatAlignmentLabel(alignment) {
  if (alignment?.provenanceKind === 'cognitive-dimension') {
    return 'وثيقة النواتج ٢٠٢٦ · الأبعاد الإدراكية والاستقصاء العلمي · ص ' + number.format(alignment.page);
  }
  if (alignment?.code) {
    const ind = Array.isArray(alignment.indicators) && alignment.indicators.length
      ? ' · مؤشر ' + alignment.indicators.map(i => number.format(i)).join('، ')
      : '';
    const pending = alignment.provenanceKind === 'pending-specialist-candidate' ? ' (مرشّح للمراجعة)' : '';
    return 'وثيقة النواتج ٢٠٢٦ · ' + alignment.code + ind + ' · ص ' + number.format(alignment.page) + pending;
  }
  return 'بنك المنصة';
}
function scopeBlock(doc,container,path,key) {
  const block=element(doc,'div',null,'pf-material-path');
  block.dataset.pathLabel=path.label;
  block.dataset.grade=path.grade;
  block.dataset.subject=path.subject;
  block.append(element(doc,'h3',path.label));
  const name=path.primary.label, subject=path.subject, steps=approach[subject];
  if (key==='goals' || key==='skills') {
    if (key==='skills') {
      const groups=new Map();
      for (const s of path.skills) {const label=s.group || 'مهارات المجال'; if (!groups.has(label)) groups.set(label,[]); groups.get(label).push(s.label);}
      block.append(table(doc,['المجال الفرعي','المهارات المتاحة ضمن الاختيار'],[...groups].map(([g,items])=>[g,items.join('، ')])));
    } else {
      block.append(table(doc,['المهارة في النموذج','معيار مراجعة التطبيق الإثرائي','مرجع المهارة','مستوى الصعوبة'],
        path.focus.map(s=>[s.label,s.enrichment.criteria[0]||'شرح الاستدلال في محاولة مستقلة.',formatAlignmentLabel(s.alignment),s.difficulty?.levelAr||'غير مصنّف'])));
      const difficultyNotes=path.focus.filter(s=>s.difficulty?.rationaleAr);
      if (difficultyNotes.length) {
        list(doc,block,difficultyNotes.map(s=>s.label+' ('+s.difficulty.levelAr+'): '+s.difficulty.rationaleAr+(s.difficulty.misconceptionAr?' — خطأ شائع: '+s.difficulty.misconceptionAr:'')));
      }
    }
  } else if (key==='mock') {
    modelQuestions(doc,block,path);
  } else if (key==='answer') {
    answerSheet(doc,block,path);
  } else if (key==='worksheets') {
    const item=path.guided||path.diagnostic[0].item;
    question(doc,block,item,(path.guided?'جرّب الحل':'راجع إجابتك عن سؤال النموذج')+' · '+name);
    responseSpace(doc,block,reasoningPrompt(subject,item.stimulus));
  } else if (key==='remediation') {
    block.append(element(doc,'h4','دعم مهارة '+name));
    block.append(element(doc,'p','اطلب من الطالب تفسير اختياره السابق، ثم استخدم أول خطوة تعثر فيها لبناء تلميح واحد.'));
    block.append(element(doc,'p',steps[0],'pf-material-caption'));
    if (path.primary.difficulty?.misconceptionAr) {
      block.append(element(doc,'p','الخطأ الشائع المتوقع ('+path.primary.difficulty.levelAr+'): '+path.primary.difficulty.misconceptionAr,'pf-material-caption'));
    }
    if (path.check) question(doc,block,path.check,'بند متابعة يُقدَّم مستقلًا بعد التدريب');
    else {
      block.append(element(doc,'h4','متابعة مفتوحة · '+name));
      const transfer={reading:'اكتب نصًا قصيرًا جديدًا يتيح تطبيق المهارة، وحدّد العبارة التي تبرهن على تطبيقك.',
        math:'أنشئ مثالًا جديدًا بأعداد من اختيارك يختبر المهارة. اكتب السؤال، ثم حلّه وتحقّق من صحة الحل.',
        science:'صِف ظاهرة مختلفة يمكن تفسيرها بالمهارة نفسها. اكتب توقّعًا وحدّد ملاحظة تدعمه أو تجعلك تعيد النظر فيه.'};
      block.append(element(doc,'p',transfer[subject]),element(doc,'p','يراجع المعلم الأداء المفتوح يدويًا. يتطلب القياس المستقل اللاحق بندًا جديدًا.'));
    }
  } else if (key==='enrichment') {
    block.append(element(doc,'h4','استخدم المهارة في موقف جديد · '+name));
    if (subject==='reading') {
      const reference=path.guided || path.diagnostic[0].item;
      const p=parts(reference.question);
      if (p.passage) block.append(element(doc,'blockquote',p.passage,'pf-material-passage'));
      showStimulus(doc,block,reference.stimulus);
    }
    block.append(element(doc,'p',path.primary.enrichment.task),element(doc,'h4','راجع عملك قبل التسليم'));
    list(doc,block,path.primary.enrichment.criteria);
    responseSpace(doc,block,'اكتب إجابتك أو صِف ما أنجزته');
  }
  container.append(block);
}

const materialKeys = new Set(['goals','skills','mock','answer','worksheets','remediation','enrichment']);
export function append(doc,container,key,selection) {
  if (!materialKeys.has(key)) return false;
  if (!selection?.paths?.length) throw Error('اختر نطاق المواد التعليمية أولًا.');
  if (key==='mock'&&selection.paths.length>1) container.append(element(doc,'p','اختر نموذج صفك ومادتك. لكل نموذج ترقيم خاص به.','pf-material-caption'));
  if (key==='answer') container.append(element(doc,'p','تأكّد من اسم الصف والمادة، ثم ظلّل دائرة واحدة أمام رقم كل سؤال.','pf-material-caption'));
  for (const path of selection.paths) scopeBlock(doc,container,path,key);
  return true;
}
if (typeof window!=='undefined') window.NafesPortfolioMaterials = {load,paths,skills,select,append};
