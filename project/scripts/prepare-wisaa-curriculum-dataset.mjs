import fs from 'node:fs/promises';
import path from 'node:path';
import {CATALOG_MODELS,CATALOG_ITEMS,CATALOG_PASSAGES} from '../cloudflare/published81/wisaa/catalog-data.mjs';
import {loadExpandedCatalog} from '../cloudflare/published81/wisaa/catalog-expanded.mjs';
import {PAIR_ROWS} from '../cloudflare/published81/wisaa/catalog-pairs-index.mjs';
import {TF_ROWS} from '../cloudflare/published81/wisaa/catalog-tf-reserve.mjs';
import {RESERVE_ROWS} from '../cloudflare/published81/wisaa/catalog-reserve-index.mjs';
import {MODELS,catalogCoverage} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {prepareCurriculumDataset,hash} from './curriculum-dataset-tools.mjs';

const root=path.resolve(import.meta.dirname,'..'),args={};
for(let i=2;i<process.argv.length;i+=2){if(!/^--[a-z-]+$/.test(process.argv[i])||!process.argv[i+1])throw Error('Use --out DIR [--sources FILE] [--questions FILE] [--reviews FILE] [--permissions FILE] [--scope FILE] [--as-of ISO]');args[process.argv[i].slice(2)]=process.argv[i+1];}
const out=path.resolve(args.out||path.join(root,'../evidence/curriculum-dataset')),now=args['as-of']?Date.parse(args['as-of']):Date.now();if(!Number.isFinite(now))throw Error('Invalid --as-of timestamp');
const inputs=[];
async function optional(name,fallback){if(!args[name])return fallback;const filename=path.resolve(args[name]),text=await fs.readFile(filename,'utf8');inputs.push({kind:name,file:filename,sha256:hash(text)});return JSON.parse(text);}
const expanded=loadExpandedCatalog(),oldModels=[...CATALOG_MODELS,...expanded.models],enriched=new Map(MODELS.map(m=>[m.id,m])),owner=new Map(),tracks=new Map();
function trackInventory(model,items,track=model.track||'nafes'){
  if(!tracks.has(track))tracks.set(track,{models:new Set(),questions:new Set(),skills:new Set(),itemSkills:new Set()});const row=tracks.get(track);row.models.add(model.id);
  for(const item of items){row.questions.add(item.id);if(item.s){row.skills.add(item.s);row.itemSkills.add(item.s);}}
  for(const skill of model.skills||[])if(skill)row.skills.add(skill);
}
for(const model of oldModels)for(const id of model.items){if(!owner.has(id))owner.set(id,[]);owner.get(id).push(enriched.get(model.id)||model);}
const passages={...CATALOG_PASSAGES,...expanded.passages};
function record(id,item,model,origin,curriculum={}){
  const question={id,type:item.type||'mcq',stem:item.q,options:item.o,correctIndex:item.c,answerKey:item.o?.[item.c]??null,explanation:item.e||'',skillId:item.s||'',...(item.img?{img:item.img,alt:item.alt||''}:{}),...(item.p?{passageId:item.p,passage:passages[item.p]?.text||''}:{})};
  return {id,modelId:model?.id||null,track:model?.track||null,origin,question,authorId:null,declaredHumanExpertVerified:model?.humanExpertVerified===true,curriculum:{bookId:item.curriculumMeta?.reference||null,edition:item.curriculumMeta?.edition||model?.semesterEdition||model?.edition||null,gradeId:model?.gradeId||item.curriculumMeta?.gradeId||null,subjectId:model?.subject||item.curriculumMeta?.subject||null,semester:item.curriculumMeta?.semester||model?.semester||null,unitId:item.unitId||model?.unitId||null,lessonId:item.lessonId||null,learningOutcomeIds:item.learningOutcomeId?[item.learningOutcomeId]:[],lessonTitle:item.lessonAr||item.curriculumMeta?.lessonAr||null,outcomeText:item.outcomeAr||item.curriculumMeta?.outcomeAr||null,status:'declared_bank_metadata',...curriculum}};
}
const embeddedItems={...CATALOG_ITEMS,...expanded.items},records=Object.entries(embeddedItems).map(([id,item])=>record(id,item,owner.get(id)?.[0],'embedded_catalog'));
for(const model of oldModels)trackInventory(model,model.items.map(id=>({id,...embeddedItems[id]})));
const reserveNames=new Set(RESERVE_ROWS.map(([grade])=>'reserve18-'+grade+'.json'));
for(const [grade] of PAIR_ROWS)reserveNames.add('pair19-'+grade+'.json');
for(const [grade] of TF_ROWS)reserveNames.add('tf18-'+grade+'.json');
const packDir=path.join(root,'cloudflare/published81/wisaa/bank-packs/v8-1447h'),packFiles=(await fs.readdir(packDir)).filter(f=>f.endsWith('.json')&&!reserveNames.has(f)&&!['manifest.json','revision-ledger.json'].includes(f)).sort();let restoredModels=0,restoredQuestions=0;
for(const filename of packFiles){const text=await fs.readFile(path.join(packDir,filename),'utf8'),pack=JSON.parse(text);if(pack.schemaVersion!=='wisaa.v8.1447h.pack.v1')throw Error('Unexpected bank pack schema: '+filename);inputs.push({kind:'bank_pack',file:path.relative(root,path.join(packDir,filename)),sha256:hash(text)});
  for(const [semester,section] of Object.entries(pack.semesters||{}))for(const model of section.models||[]){restoredModels++;trackInventory(model,model.items||[],'general-ed');for(const item of model.items||[]){restoredQuestions++;records.push(record(item.id,item,{...model,track:'general-ed',gradeId:pack.gradeId,subject:pack.subject,unitId:section.unitId},'restored_v8_1447h',{bookId:pack.reference?.id||null,edition:pack.edition||null,gradeId:pack.gradeId,subjectId:pack.subject,semester:Number(semester),unitId:item.unitId||section.unitId||null}));}}
}
// The reserve is a separate draft inventory. Never create synthetic models,
// independent review decisions or training rights from the lesson pointers.
let supplementalQuestions=0;
const itemRefs=new Map(records.map(q=>[q.id,q]));
for(const [prefix,rows] of [['reserve18-',RESERVE_ROWS],['tf18-',TF_ROWS],['pair19-',PAIR_ROWS]])for(const [grade,sha256,size,count] of rows){
  const file=path.join(packDir,prefix+grade+'.json'),text=await fs.readFile(file,'utf8'),reserve=JSON.parse(text);
  if(hash(text)!==sha256||Buffer.byteLength(text)!==size||reserve.items.length!==count||reserve.gradeId!==grade)throw Error('Reserve pin mismatch '+grade);
  inputs.push({kind:'supplemental_draft',file:path.relative(root,file),sha256});
  for(const item of reserve.items){
    const base=itemRefs.get(item.anchor);
    if(!base || reserve.edition!=='1447' || base.curriculum.semester!==item.semester || base.curriculum.subjectId!==item.subject || base.curriculum.gradeId!==grade)throw Error('Unknown lesson anchor '+item.id);
    const binary=prefix==='tf18-',paired=prefix==='pair19-';
    if(paired && (item.skillId!==base.question.skillId || item.lessonId!==base.curriculum.lessonId || item.unitId!==base.curriculum.unitId))throw Error('Mismatched alternate '+item.id);
    if(binary && typeof item.value!=='boolean')throw Error('Missing binary answer '+item.id);
    const draft=record(item.id,{...item,s:paired?item.skillId:item.lessonAr,...(binary?{type:'true_false',o:['صواب','خطأ'],c:item.value?0:1}:{})},{track:'general-ed',gradeId:grade,subject:item.subject},paired?'alternative_v19_draft':'supplement_v18_draft',
      {edition:reserve.edition,semester:item.semester,bookId:base.curriculum.bookId,lessonAnchorId:item.anchor});
    records.push(draft);supplementalQuestions++;
    const track=tracks.get('general-ed');
    track.questions.add(item.id);track.skills.add(draft.question.skillId);track.itemSkills.add(draft.question.skillId);
  }
}
for(const filename of ['catalog-data.mjs','catalog-expanded.mjs']){const content=await fs.readFile(path.join(root,'cloudflare/published81/wisaa',filename));inputs.push({kind:'embedded_bank',file:'cloudflare/published81/wisaa/'+filename,sha256:hash(content)});}
const rawSources=await optional('sources',[]),rawQuestions=await optional('questions',[]),reviews=await optional('reviews',null),permissions=await optional('permissions',{}),defaultScope=catalogCoverage().rows.map(row=>({gradeId:row.gradeId||null,subjectId:row.subject})),scope=await optional('scope',defaultScope);
const sources=Array.isArray(rawSources)?rawSources:rawSources.sources,extraQuestions=Array.isArray(rawQuestions)?rawQuestions:rawQuestions.questions;
if(!Array.isArray(sources)||!Array.isArray(extraQuestions)||!Array.isArray(scope))throw Error('sources/questions/scope must contain arrays');
records.push(...extraQuestions);
const prepared=await prepareCurriculumDataset({sources,records,reviewLedger:reviews,permissions,scope,now});
prepared.manifest.inputs=inputs;prepared.manifest.bankInventory={embeddedModels:oldModels.length,embeddedQuestions:Object.keys(CATALOG_ITEMS).length+Object.keys(expanded.items).length,supplementalQuestions,restoredPacks:packFiles.length,restoredModels,restoredQuestions,totalModels:oldModels.length+restoredModels,images:prepared.inventory.filter(q=>q.hasImage).length,sharedReadingItems:prepared.inventory.filter(q=>q.hasPassage).length};
prepared.manifest.scopeOrigin=args.scope?'provided_book_scope':'catalog_product_scopes_not_a_book_manifest';
await fs.mkdir(out,{recursive:true});
const files={};async function write(name,data){await fs.writeFile(path.join(out,name),data);files[name]={sha256:hash(data),bytes:Buffer.byteLength(data)};}
for(const [field,name] of Object.entries({corpus:'corpus-index',inventory:'question-inventory',training:'training',validation:'validation',test:'test',evaluation:'held-out-evaluation',quarantine:'review-queue'}))await write(name+'.jsonl',prepared[field].map(x=>JSON.stringify(x)).join('\n')+(prepared[field].length?'\n':''));
await write('coverage.json',JSON.stringify(prepared.coverage,null,2)+'\n');
await write('by-track.json',JSON.stringify({schema:'wisaa.catalog-track-inventory.v1',scope:'Actual embedded catalog plus 81 restored packs and supplemental drafts; excludes frozen14 standalone bank counters',skillDefinition:'Unique exact item.s, supplemental lessonAr and model.skills identifiers/text labels from source records; not independently validated learning outcomes or curriculum approval',rows:[...tracks].map(([track,row])=>({track,modelCount:row.models.size,questionCount:row.questions.size,skillCount:row.skills.size,itemSkillCount:row.itemSkills.size,skillSha256:hash([...row.skills].sort()),humanExpertApprovalClaim:false}))},null,2)+'\n');
const columns=['bookId','edition','gradeId','subjectId','semester','unitId','lessonId','declaredQuestions','sourceBoundQuestions','independentlyReviewedQuestions','trainingQuestions','validationQuestions','testQuestions','withImage','withPassage','expectedScope'];
const cell=v=>'"'+String(v??'').replaceAll('"','""')+'"';await write('coverage.csv',columns.join(',')+'\n'+prepared.coverage.map(r=>columns.map(k=>cell(r[k])).join(',')).join('\n')+'\n');
const m=prepared.manifest;
await write('README.md',`# جرد مصادر المناهج وتجهيز البيانات\n\nأُعدّ هذا الجرد من الملفات المحلية الموجودة، دون تدريب أو استدعاء نموذج.\n\n| القياس | العدد / الحالة |\n| --- | --- |\n| الأسئلة الفعلية | ${m.questionCount} |\n| نماذج البنك | ${m.bankInventory.totalModels} |\n| الحزم المستعادة | ${m.bankInventory.restoredPacks} |\n| أسئلة تكميلية بانتظار المراجعة | ${m.bankInventory.supplementalQuestions} |\n| الأسئلة ذات الصور | ${m.bankInventory.images} |\n| الأسئلة المرتبطة بقطع قراءة | ${m.bankInventory.sharedReadingItems} |\n| مصادر السجل المقدمة | ${m.sourceCount} |\n| أسئلة لها اقتباس قابل للتحقق | ${m.sourceBoundQuestionCount} |\n| أسئلة لها سجل تحكيم مستقل مقبول | ${m.independentlyReviewedQuestionCount} |\n| أمثلة التدريب المقبولة | ${m.trainingCount} |\n| أمثلة التحقق المقبولة | ${m.validationCount} |\n| أمثلة الاختبار المحجوزة | ${m.testCount} |\n| أسئلة قائمة المراجعة | ${m.quarantineCount} |\n\n## ما تعنيه النتيجة\n\nوجود سؤال أو وسم صف وفصل لا يثبت مطابقته لكتاب. مصدر السجل الحالي: ${m.registryInputStatus}. سجل تحكيم الخبراء: ${m.reviewLedgerStatus}. لذلك لا يُعلن تدريب على الكتب أو تغطية كاملة أو نسبة صحة بلا تقييم. الملفات الفارغة تعني عدم وجود أمثلة مستوفية للشروط، ولا تعني أن التدريب اكتمل.\n\n## شروط إخراج أمثلة مقبولة\n\nتحتاج الأداة تصديرًا فعليًا من سجل المصادر بإصداراته ومقاطعه وبصماته وصفحاته؛ ربطًا لكل سؤال باقتباسه؛ بيانات الكتاب والطبعة والصف والفصل والوحدة والدرس والنواتج؛ إذنًا صريحًا لاستخدام البيانات في التدريب أو التقييم؛ وسجل مراجع مستقل يربط قراره ببصمة السؤال وإصدار المصدر. مراجعة صاحب النص ووجود الاقتباس ليسا تحكيمًا مستقلًا للمفتاح.\n\nتجمع الأداة الكتاب والمصدر عبر إصداراته والبصمات المتطابقة والمقاطع المشتركة وقوالب الأسئلة في قسم واحد، وتعزل مجموعات تكرار السؤال من البيانات المقبولة. فحص التسرب لا يضمن غياب كل تشابه دلالي؛ تبقى مراجعة القوالب والفروق التربوية مطلوبة.\n\nقائمة النطاق في هذه الحزمة مأخوذة من ${m.scopeOrigin}؛ ليست حصرًا مستقلًا لكل كتاب سعودي. احمل سجل الكتب المطلوب كاملاً عبر --scope لإبقاء الكتب التي لم تصل في صفوف نقص ظاهرة.\n\n## التشغيل\n\n    node scripts/prepare-wisaa-curriculum-dataset.mjs --out DIR --sources registry-export.json --questions corrected-questions.json --reviews sme-ledger.json --permissions dataset-permissions.json --scope required-books.json\n\nتوجد أمثلة بنية هذه الملفات في scripts/check-wisaa-curriculum-dataset-phase1.mjs، وهي عينات فحص أصلية مصطنعة لا تدخل هذا الجرد.\n`);
prepared.manifest.outputFiles=files;await fs.writeFile(path.join(out,'dataset-manifest.json'),JSON.stringify(prepared.manifest,null,2)+'\n');
console.log(JSON.stringify({out,questions:m.questionCount,sources:m.sourceCount,sourceBound:m.sourceBoundQuestionCount,independentReviews:m.independentlyReviewedQuestionCount,training:m.trainingCount,validation:m.validationCount,test:m.testCount,quarantine:m.quarantineCount,modelTrainingPerformed:false}));
