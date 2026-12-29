import {depthQuestions,depthUnits} from './nafes-depth-v37.mjs';
import {applyContentQualityCorrections} from './content-quality-corrections.mjs';
import {applyReadingFinalCorrections} from './reading-final-corrections.mjs';
import {applyScienceEditorialCorrections} from './science-editorial-final.mjs';
import {applyReviewedTaskIds} from './reviewed-task-equivalence.mjs';
import {freshQuestionCatalog} from './fresh-question-catalog.mjs';
import {outcomeCoverageCatalog,outcomeCoverageAnchorIds} from './outcome-coverage-catalog.mjs';
import {mathReassessmentRepairQuestions} from './math-reassessment-repair.mjs';
import {reassessmentGapQuestions} from './reassessment-gap-items.mjs';
import {updateGradeThreeUnits,updateGradeThreeVideoLinks} from './grade-three-activities.mjs';
import {round3Catalog,normalizeDomainGroup,applyDomainNormalization} from './round3-skill-completion.mjs';
// Original, deterministic practice templates. These are not past official tests.
// All inputs are bounded integers and every answer is recomputed before use.
export const OUTCOMES_URL='https://media.etec.gov.sa/media/sszdnh2h/%D9%86%D9%88%D8%A7%D8%AA%D8%AC-%D8%A7%D9%84%D8%AA%D8%B9%D9%84%D9%85-2026.pdf';
const n=v=>String(Number(v.toFixed(2)));
const letters=['أ','ب','ج','د'];
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const svg=(body,label)=>'<svg xmlns="http://www.w3.org/2000/svg" width="440" height="170" viewBox="0 0 440 170" role="img" aria-label="'+escape(label)+'"><rect width="440" height="170" rx="12" fill="#f4faf8"/>'+body+'</svg>';
const text=(x,y,value)=>'<text x="'+x+'" y="'+y+'" text-anchor="middle" font-family="Arial,sans-serif" font-size="20" fill="#153e43">'+escape(value)+'</text>';
const families=[
 ['g6','decimal-add',30,'جمع الكسور العشرية','الكسور والنسب','6-2-1-4-6',23],
 ['g6','fraction-add',31,'جمع الكسور','الكسور والنسب','5-2-1-4-6',23],
 ['g6','percent',35,'النسبة المئوية','الكسور والنسب','4-2-1-4-6',23],
 ['g6','area',38,'المساحة','القياس والهندسة','2-3-3-4-6',25],
 ['g6','volume',39,'الحجم','القياس والهندسة','3-3-3-4-6',25],
 ['g6','mean',36,'المتوسط الحسابي','البيانات والاحتمال','1-2-4-4-6',26],
 ['g6','ratio',34,'النسبة والتناسب','الكسور والنسب','4-2-1-4-6',23],
 ['g6','division',33,'القسمة','الأعداد والعمليات','1-2-1-4-6',22],
 ['g9','equation',28,'المعادلات الخطية','الجبر والدوال','3-2-2-4-9',29],
 ['g9','slope',30,'الميل','الجبر والدوال','1-2-3-4-9',30],
 ['g9','pythagoras',33,'نظرية فيثاغورس','الهندسة','3-1-3-4-9',29],
 ['g9','angles',35,'الزوايا','الهندسة',null],
 ['g9','discount',44,'النسبة المئوية','الأعداد والنسب','3-2-1-4-9',28],
 ['g9','range',43,'المدى','البيانات والاحتمال','1-2-4-4-9',31],
 ['g9','integers',25,'الأعداد الصحيحة','الأعداد والنسب','2-2-1-4-9',27],
 ['g9','probability',42,'الاحتمال','البيانات والاحتمال','1-3-4-4-9',31],
];
export function expectedAnswer(family,p){
 switch(family){
  case'decimal-add':return n((p.a+p.b)/100);
  case'fraction-add':return (p.a+p.b)+'/'+p.d;
  case'percent':return n(p.total*p.percent/100);
  case'area':return String(p.a*p.b);
  case'volume':return String(p.a*p.b*p.c);
  case'mean':return n(p.values.reduce((a,b)=>a+b,0)/p.values.length);
  case'ratio':return String(p.b*p.multiplier);
  case'division':return String(p.dividend/p.divisor);
  case'equation':return String((p.rhs-p.b)/p.a);
  case'slope':return n((p.y2-p.y1)/(p.x2-p.x1));
  case'pythagoras':return String(Math.sqrt(p.a*p.a+p.b*p.b));
  case'angles':return String(180-p.a);
  case'discount':return n(p.price*(100-p.percent)/100);
  case'range':return String(Math.max(...p.values)-Math.min(...p.values));
  case'integers':return String(p.a+p.b);
  case'probability':return p.blue+'/'+(p.blue+p.red);
  default:throw Error('unknown_template');
 }
}
export function validateComputedQuestion(q){
 if(!q?.generation||q.origin!=='computed-math-template'||!['g6','g9'].includes(q.grade)||q.subject!=='math'||!q.question?.trim()||!q.explanation?.trim()||q.options?.length!==4||!Number.isInteger(q.correct)||q.correct<0||q.correct>3)throw Error('invalid_computed_question');
 if(new Set(q.options.map(s=>String(s).normalize('NFKC').trim())).size!==4)throw Error('duplicate_computed_options');
 if(q.options[q.correct]!==expectedAnswer(q.generation.family,q.generation.params))throw Error('incorrect_computed_answer');
 if(!families.some(([grade,family,anchor])=>grade===q.grade&&family===q.generation.family&&q.referenceQuestionId==='test-'+grade+'-math-'+anchor))throw Error('invalid_computed_anchor');
 if(q.sourcePage!==null||q.reviewedPdf!==false||q.provenance?.type!=='platform-computed')throw Error('invalid_computed_provenance');
 return true;
}
export function additionalQuestionCatalog(){
 const questions=[],activityUnits=[],figures={};
 for(const[grade,family,anchor,skill,group,outcomeCode,referencePage=null]of families){const ids=[];
  for(let i=0;i<32;i++){
   let question,explanation,params,values,stimulus=null;
   const id='gen27-'+grade+'-math-'+family+'-'+String(i+1).padStart(2,'0');
   if(family==='decimal-add'){const a=125+17*i,b=210+23*i;params={a,b};const value=(a+b)/100;question=`اشترت مريم شريطًا طوله ${n(a/100)} متر وآخر طوله ${n(b/100)} متر. ما مجموع الطولين بالمتر؟`;explanation=`نجمع بعد محاذاة الفاصلة: ${n(a/100)} + ${n(b/100)} = ${n(value)} متر.`;values=[value,value+0.1,value-0.1,value+1].map(n);}
   if(family==='fraction-add'){const d=7+i,a=1+i%3,b=2+i%4;params={a,b,d};question=`ما ناتج ${a}/${d} + ${b}/${d}؟`;explanation=`المقامات متساوية؛ نجمع البسطين ونبقي المقام: (${a} + ${b})/${d} = ${a+b}/${d}.`;values=[a+b,a+b+1,a+b-1,a+b+2].map(x=>x+'/'+d);}
   if(family==='percent'){const total=80+20*i,percent=[10,20,25,50][i%4],value=total*percent/100;params={total,percent};question=`شارك ${percent}% من ${total} طالبًا في نشاط المكتبة. كم طالبًا شارك؟`;explanation=`عدد المشاركين = ${total} × ${percent}/100 = ${value} طالبًا.`;values=[value,value+5,value-5,total-value/2].map(n);}
   if(family==='area'){const a=6+i,b=3+i%5,value=a*b;params={a,b};question=`ما مساحة المستطيل الموضح بالمتر المربع إذا كان طوله ${a} م وعرضه ${b} م؟`;explanation=`مساحة المستطيل = الطول × العرض = ${a} × ${b} = ${value} م².`;values=[value,2*(a+b),value+a,value-b].map(String);const label=`مستطيل طوله ${a} متر وعرضه ${b} متر. الرسم تخطيطي وليس مقياسًا للطول.`;stimulus={type:'image',src:'figures/'+id+'.svg',alt:label,caption:'الشكل للتوضيح؛ استخدم الأبعاد المكتوبة.'};figures['/'+stimulus.src]=svg('<rect x="95" y="45" width="250" height="90" fill="#d4eee6" stroke="#176b65" stroke-width="3"/>'+text(220,31,a+' m')+text(385,96,b+' m'),label);}
   if(family==='volume'){const a=4+i,b=3+i%4,c=2+i%3,value=a*b*c;params={a,b,c};question=`صندوق على شكل متوازي مستطيلات أبعاده ${a} سم و${b} سم و${c} سم. ما حجمه بالسنتيمتر المكعب؟`;explanation=`الحجم = الطول × العرض × الارتفاع = ${a} × ${b} × ${c} = ${value} سم³.`;values=[value,a*b,a*c,value+c].map(String);}
   if(family==='mean'){const base=10+i,step=2+i%4,valuesIn=[base-step,base,base+step],value=base;params={values:valuesIn};question='يوضح الجدول عدد الصفحات التي قرأها طالب خلال ثلاثة أيام. ما المتوسط الحسابي لعدد الصفحات في اليوم؟';explanation=`نجمع الصفحات ثم نقسم على عدد الأيام: (${valuesIn.join(' + ')}) ÷ 3 = ${value} صفحة.`;values=[value,value-1,value+2,value*3].map(String);stimulus={type:'table',caption:'قراءة طالب خلال ثلاثة أيام — بيانات تدريبية',columns:['اليوم','عدد الصفحات'],rows:valuesIn.map((v,j)=>[['الأول','الثاني','الثالث'][j],String(v)])};}
   if(family==='ratio'){const a=2+i%4,b=5+i%3,multiplier=3+i,value=b*multiplier;params={a,b,multiplier};question=`نسبة عدد الأقلام الزرقاء إلى الحمراء ${a} إلى ${b}. إذا كان عدد الزرقاء ${a*multiplier}، فكم عدد الحمراء؟`;explanation=`ضُرب الجزء الأول في ${multiplier}؛ نضرب الجزء الثاني في العدد نفسه: ${b} × ${multiplier} = ${value}.`;values=[value,value+multiplier,value-multiplier,value+1].map(String);}
   if(family==='division'){const divisor=12+i%9,quotient=20+i,dividend=divisor*quotient;params={dividend,divisor};question=`وُزعت ${dividend} ورقة بالتساوي على ${divisor} مجموعة. كم ورقة نالت كل مجموعة؟`;explanation=`${dividend} ÷ ${divisor} = ${quotient}، ونتحقق: ${quotient} × ${divisor} = ${dividend}.`;values=[quotient,quotient+1,quotient-1,quotient+10].map(String);}
   if(family==='equation'){const a=2+i%6,b=3+i,x=4+i,rhs=a*x+b;params={a,b,rhs};question=`حل المعادلة ${a}x + ${b} = ${rhs}. ما قيمة x؟`;explanation=`نطرح ${b} من الطرفين فنحصل على ${a}x = ${rhs-b}، ثم نقسم على ${a}؛ إذن x = ${x}.`;values=[x,x+1,x-1,rhs-b].map(String);}
   if(family==='slope'){const x1=1+i,x2=x1+2+i%3,m=2+i%5,y1=3+i,y2=y1+m*(x2-x1);params={x1,x2,y1,y2};question=`ما ميل المستقيم المار بالنقطتين (${x1}, ${y1}) و(${x2}, ${y2})؟`;explanation=`الميل = التغير في y ÷ التغير في x = (${y2} − ${y1}) ÷ (${x2} − ${x1}) = ${m}.`;values=[m,m+1,m-1,-m].map(String);}
   if(family==='pythagoras'){const k=i+1,a=3*k,b=4*k,value=5*k;params={a,b};question=`المثلث في الرسم قائم الزاوية، وطولا ضلعي القائمة ${a} سم و${b} سم. ما طول الوتر بالسنتيمتر؟`;explanation=`مربع الوتر = ${a}² + ${b}² = ${value*value}؛ طول الوتر = ${value} سم.`;values=[value,a+b,value+1,value-1].map(String);const label=`مثلث قائم الزاوية ضلعا قائمته ${a} سم و${b} سم، والوتر مجهول. الرسم ليس مقياسًا.`;stimulus={type:'image',src:'figures/'+id+'.svg',alt:label,caption:'علامة المربع تحدد الزاوية القائمة.'};figures['/'+stimulus.src]=svg('<path d="M100 125L100 35L340 125Z" fill="#dcece9" stroke="#176b65" stroke-width="3"/><path d="M100 108H117V125" fill="none" stroke="#176b65" stroke-width="2"/>'+text(65,85,a+' cm')+text(220,154,b+' cm')+text(240,65,'?'),label);}
   if(family==='angles'){const a=45+3*i,value=180-a;params={a};question=`زاويتان متكاملتان، قياس إحداهما ${a}°. ما قياس الأخرى بالدرجات؟`;explanation=`مجموع الزاويتين المتكاملتين 180°؛ إذن الزاوية المطلوبة = 180 − ${a} = ${value}°.`;values=[value,value+10,value-10,a+90].map(String);}
   if(family==='discount'){const price=100+20*i,percent=[10,20,25,40][i%4],value=price*(100-percent)/100;params={price,percent};question=`سعر حقيبة ${price} ريالًا. ما السعر بعد خصم ${percent}% بالريال؟`;explanation=`الخصم = ${price} × ${percent}/100 = ${price-value} ريالًا؛ السعر بعد الخصم = ${price} − ${price-value} = ${value} ريالًا.`;values=[value,price-value,value+5,value-5].map(n);}
   if(family==='range'){const base=5+i,spread=8+i,valuesIn=[base,base+3,base+spread,base+4];params={values:valuesIn};question=`ما المدى للقيم ${valuesIn.join('، ')}؟`;explanation=`المدى = أكبر قيمة − أصغر قيمة = ${base+spread} − ${base} = ${spread}.`;values=[spread,spread+1,spread-1,base+spread].map(String);}
   if(family==='integers'){const a=-(10+i),b=3+i%8,value=a+b;params={a,b};question=`ما ناتج (${a}) + ${b}؟`;explanation=`لأن العددين مختلفا الإشارة، نطرح القيمتين المطلقَتين ونأخذ إشارة القيمة الأكبر: الناتج ${value}.`;values=[value,-value,a-b,value+1].map(String);}
   if(family==='probability'){const blue=2+i,red=3+i%5,total=blue+red;params={blue,red};question=`في كيس ${blue} كرات زرقاء و${red} كرات حمراء، جميعها متماثلة في الحجم. سُحبت كرة عشوائيًا. ما احتمال أن تكون زرقاء؟`;explanation=`عدد النتائج المطلوبة ${blue}، وعدد الكرات كلها ${total}؛ الاحتمال = ${blue}/${total}.`;values=[blue,blue+1,blue-1,total].map(x=>x+'/'+total);}
   const expected=expectedAnswer(family,params);let wrong=[...new Set(values.filter(v=>v!==expected))];
   // Arithmetic distractors may coincide (for example area and perimeter).
   // Complete with distinct values; never silently emit two correct choices.
   if(wrong.length<3&&!expected.includes('/')){for(let delta=2;wrong.length<3;delta++){const v=n(Number(expected)+delta);if(v!==expected&&!wrong.includes(v))wrong.push(v);}}
   const correct=i%4,options=wrong.slice(0,3);options.splice(correct,0,expected);
   const q={id,grade,subject:'math',resource:'test-'+grade+'-math',number:i+1,question,options,correct,explanation,hint:'حدّد المعطيات والعلاقة المناسبة، ثم تحقّق من الحل.',skill,group,skillId:'skill-test-'+grade+'-math-'+anchor,referenceQuestionId:'test-'+grade+'-math-'+anchor,baseQuestionId:'test-'+grade+'-math-'+anchor,evidenceId:id,origin:'computed-math-template',reviewedPdf:false,enrichment:false,reassessment:false,sourcePage:null,passage:null,stimulus,generation:{version:2,family,params,expected,source:OUTCOMES_URL,outcomeCode,referencePage},provenance:{type:'platform-computed',label:'تدريب أصلي مولّد حسابيًا',officialQuestion:false,alignment:'selected-skill',outcomeCode,source:OUTCOMES_URL,referencePage}};
   validateComputedQuestion(q);questions.push(q);ids.push(id);
  }
  activityUnits.push({id:'generated27-'+grade+'-'+family,title:'تدريب متجدد — '+skill,grade,subject:'math',kind:'bank',questionIds:ids,matchIds:[],modes:['quiz','boxes','cards'],passage:null,relatedResources:['test-'+grade+'-math'],weeks:[]});
 }
 if(new Set(questions.map(q=>q.id)).size!==questions.length)throw Error('computed_id_collision');
 questions.push(...freshQuestionCatalog.questions);activityUnits.push(...freshQuestionCatalog.activityUnits);Object.assign(figures,freshQuestionCatalog.figures);
 questions.push(...outcomeCoverageCatalog.questions);activityUnits.push(...outcomeCoverageCatalog.activityUnits);Object.assign(figures,outcomeCoverageCatalog.figures);
 questions.push(...mathReassessmentRepairQuestions);
 questions.push(...round3Catalog.questions);activityUnits.push(...round3Catalog.activityUnits);
 questions.push(...reassessmentGapQuestions);
 questions.push(...depthQuestions);activityUnits.push(...depthUnits);
 for(let i=0;i<questions.length;i++){const ng=normalizeDomainGroup(questions[i].grade,questions[i].subject,questions[i].group);if(ng!==questions[i].group)questions[i]={...questions[i],group:ng};}
 applyReadingFinalCorrections(questions);
 applyScienceEditorialCorrections(questions);
 applyReviewedTaskIds(questions);
 if(new Set(questions.map(q=>q.id)).size!==questions.length)throw Error('additional_catalog_id_collision');
 return {version:4,questions,activityUnits,passages:{},figures,method:'bounded-computed-and-authored-questions',officialReference:{source:OUTCOMES_URL,scope:'Selected reviewed skills and explicitly mapped additions; not an official blueprint or past-paper bank.'}};
}
export const additionalCatalog=additionalQuestionCatalog();
export function applyContentCorrections(bank){
 applyContentQualityCorrections(bank);
 applyReadingFinalCorrections(bank);
 applyScienceEditorialCorrections(bank);
 applyReviewedTaskIds(bank);
 applyDomainNormalization(bank);
 for(const q of bank)if(q.id==='test-g6-math-31'){
  if(q.correct!==1||q.options?.join('|')!=='4/10|4/5|3/10|2/5'&&q.options?.join('|')!=='4/10|4/5|3/10|3/5')throw Error('fraction_correction_boundary_changed');
  q.options=[...q.options.slice(0,3),'3/5'];
 }
 // Improve counted-number grammar without changing IDs, parameters or keys.
 for(const q of bank)if(q.id?.startsWith('gen26-')&&q.generation?.family==='multiply'){
  const {a,b}=q.generation.params;q.question=`عدد المجموعات المتساوية: ${a}، وعدد البطاقات في كل مجموعة: ${b}. كم عدد البطاقات كلها؟`;
 }
 return bank;
}
export function registerAdditionalQuestions(bank,units){
 applyContentCorrections(bank);
 const byId=new Map(bank.map(q=>[q.id,q]));
 for(const id of outcomeCoverageAnchorIds){const q=additionalCatalog.questions.find(q=>q.id===id);if(!q||q.referenceQuestionId!==id||q.baseQuestionId!==id)throw Error('additional_anchor_unregistered');if(byId.has(id)){if(JSON.stringify(byId.get(id))!==JSON.stringify(q))throw Error('additional_id_conflict');}else{bank.push(q);byId.set(id,q);}}
 for(const q of additionalCatalog.questions){const anchor=byId.get(q.referenceQuestionId);if(!anchor||anchor.grade!==q.grade||anchor.subject!==q.subject||anchor.skill!==q.skill||anchor.group!==q.group)throw Error('additional_anchor_mismatch');if(byId.has(q.id)){if(JSON.stringify(byId.get(q.id))!==JSON.stringify(q))throw Error('additional_id_conflict');continue;}bank.push(q);byId.set(q.id,q);}
 const unitIds=new Set(units.map(u=>u.id));for(const unit of additionalCatalog.activityUnits)if(!unitIds.has(unit.id)){units.push(unit);unitIds.add(unit.id);}
 updateGradeThreeUnits(units);
}
export function extendQuestionResponse(path,value){
 const append=(old,extra)=>{const seen=new Set((old||[]).map(q=>q.id));return [...(old||[]),...extra.filter(q=>!seen.has(q.id))];};
 const anchors=new Set(outcomeCoverageAnchorIds);
 if(path==='/easy-supplemental-v2.json')value.questions=append(value.questions,additionalCatalog.questions.filter(q=>anchors.has(q.id)));
 if(path==='/easy-practice-v2.json')value.questions=append(value.questions,additionalCatalog.questions.filter(q=>!anchors.has(q.id)&&!q.reassessment));
 if(path==='/reassessment.json')value.questions=append(value.questions,additionalCatalog.questions.filter(q=>q.reassessment));
 if(path==='/easy-generated-catalog.json')value.questions=append(value.questions,additionalCatalog.questions);
 if(path==='/easy-supplemental-v2.json'||path==='/easy-generated-catalog.json')value.activityUnits=append(value.activityUnits,additionalCatalog.activityUnits);
 if(path==='/easy-plan-resource-index.json'){
  value.questions=append(value.questions,additionalCatalog.questions.map(({id,baseQuestionId,referenceQuestionId,skillId,skill,grade,subject,group})=>({id,baseQuestionId,referenceQuestionId,skillId,skill,grade,subject,group})));
  applyDomainNormalization(value.questions);
  value.units=updateGradeThreeUnits(append(value.units,additionalCatalog.activityUnits));
  updateGradeThreeVideoLinks(value.videos || []);
 }
 if(path==='/easy-generated-catalog.json')value.scope={generatedCount:value.questions.filter(q=>['computed-math-template','verified-math-template'].includes(q.origin)).length,authoredTransferCount:value.questions.filter(q=>q.origin==='authored-transfer-question').length,totalQuestions:value.questions.length,unlimited:false,officialQuestions:false,note:'نماذج حسابية وتطبيقات أصلية محدودة لمهارات مختارة؛ ليست أسئلة اختبارات رسمية سابقة ولا تغطية كاملة للمقرر.'};
 // The resource index deliberately contains no options or answer keys.
 // Full content corrections must never infer or add them to that projection.
 if(path!=='/easy-plan-resource-index.json'&&Array.isArray(value.questions))applyContentCorrections(value.questions);
 return value;
}
export function patchVarietyClient(code){
 const oldTitle="return 'اختبار شامل في '+subjects[$('#easy-subject').value]";
 if(code.split(oldTitle).length!==2)throw Error('variety_title_boundary_changed');
 code=code.replace(oldTitle,"return 'اختبار تدريبي في '+subjects[$('#easy-subject').value]");
 const marker="$('#preview-summary').textContent=num(selected.length)+' سؤالًا · '+num(new Set(selected.map(grouped)).size)+' مجالات تدريبية';";
 if(code.split(marker).length!==2)throw Error('variety_summary_boundary_changed');
 // Keep the source link; the owner removed the long explanatory paragraph.
 // Question selection and its persisted history remain untouched.
 // Reworded so the count never needs Arabic number agreement (was "١٠ سؤالًا").
 const summary="$('#preview-summary').textContent='عدد الأسئلة: '+num(selected.length)+' · المجالات التدريبية: '+num(new Set(selected.map(grouped)).size);";
 return code.replace(marker,summary+"$('#easy-variety-note')?.remove();if(!$('#easy-variety-sources')){const sources=document.createElement('a');sources.id='easy-variety-sources';sources.href='/learning-sources';sources.className='easy-hint';sources.textContent='المصادر الرسمية ونواتج التعلّم';$('#preview-summary').after(sources);}");
}
