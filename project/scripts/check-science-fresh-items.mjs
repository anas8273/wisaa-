import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {scienceFreshItems as items,scienceFreshFigures as figures,validateScienceFreshItems} from '../cloudflare/published81/science-fresh-items.mjs';
// Explicit editorial answer oracle, separate from option-position construction.
// This verifies key preservation, not an independent educator certification.
const answers={
 'tissue-unit':'خلية واحدة','levels-order':'خلية عضلية، نسيج عضلي، قلب، جهاز دوري',
 'stem-transport':'B؛ الساق','root-hairs':'زيادة قدرة الجذر على امتصاص الماء والأملاح',
 'thermal-direction':'من القطعة الدافئة إلى القطعة الباردة','cooling-particles':'تقل سرعة حركتها في المتوسط',
 'equal-mass-force':'تسارع B ضعف تسارع A','balanced-forces':'صفر؛ لأن القوة المحصلة صفر',
 'solar-food':'ضوء الشمس الذي استخدمه نبات القمح','renewable-choice':'لوح شمسي يستقبل ضوء الشمس',
 'fair-water':'تغيير كمية الماء مع تثبيت الضوء والتربة ونوع النبات','fair-dissolving':'كتلة السكر وحجم الماء وطريقة التحريك',
 'identify-independent':'عدد ساعات الإضاءة اليومية','identify-dependent':'المسافة التي قطعتها العربة قبل التوقف',
 'limited-conclusion':'احتفظ الكوب المعزول بحرارته أكثر خلال عشر دقائق','unexpected-result':'الاحتفاظ بالبيانات والتحقق من الظروف ثم مراجعة التفسير',
 'webbed-feet':'يزيد مساحة القدم التي تدفع الماء','waxy-leaf':'تقليل فقد الماء من سطح الورقة',
 'weathering-site':'تجوية ميكانيكية','erosion-deposition':'تعرية ثم ترسيب',
 'gene-dna':'الجين جزء من DNA يحمل معلومات وظيفية','dna-sequence':'قد تحملان معلومات وراثية مختلفة لأن ترتيب القواعد مهم',
 'chemical-comparison':'تكوّن أكسيد الحديد عند صدأ مسمار','new-precipitate':'تكوّن راسب جديد',
 'charge-model':'+1','electron-gain':'سالبة بمقدار شحنة إلكترون واحد',
 'repeatability-table':'المجموعة A','reliable-method':'فحص معايرة الحساس؛ الاتساق وحده لا يكفي لإثبات صحة القياس',
 'average-stop':'4 م/ث','motion-table':'من الثانية 2 إلى الثانية 4',
 'height-potential':'الكرة B','fall-energy':'تقل طاقة الوضع وتزداد طاقة الحركة',
 'vacuum-signals':'موجات الراديو الكهرومغناطيسية','sound-medium':'الضوء أسرع من الصوت في الهواء',
 'opposite-seasons':'الشتاء','season-evidence':'ميل محور الأرض مع دورانها حول الشمس يغيّر زاوية الإضاءة وطول النهار',
 'fertilizer-controls':'توزيع النباتات عشوائيًا وتثبيت الماء والضوء والتربة مع تغيير السماد',
 'dependent-measure':'الزمن حتى ذوبان السكر وفق معيار ثابت',
 'confound-weather':'لا؛ قد تؤثر حرارة الجو في الأمرين معًا',
 'data-boundary':'نذكر أن النتيجة تخص هذه العينة والظروف، ونختبر غيرها قبل التعميم'
};
assert.equal(items.length,40);assert.equal(Object.keys(answers).length,40);assert(validateScienceFreshItems());
const bySlug=Object.fromEntries(items.map(q=>[q.id.split('-science-')[1],q]));
for(const [slug,answer]of Object.entries(answers)){
 const q=bySlug[slug];assert(q,slug);assert.equal(q.options[q.correct],answer,slug);
 const wrong=structuredClone(q);wrong.correct=(wrong.correct+1)%4;assert.throws(()=>validateScienceFreshItems([wrong]),/incorrect_science_reviewed_key/);
 const duplicate=structuredClone(q);duplicate.options[1]=duplicate.options[0];assert.throws(()=>validateScienceFreshItems([duplicate]),/invalid_fresh_science_item/);
}
const anchors=Object.groupBy(items,q=>q.referenceQuestionId);assert.equal(Object.keys(anchors).length,20);assert(Object.values(anchors).every(q=>q.length===2));assert.deepEqual(items.reduce((a,q)=>(a[q.correct]++,a),[0,0,0,0]),[10,10,10,10]);
// Independently recompute numerical claims from printed values / table cells.
const force=bySlug['equal-mass-force'].question.match(/(\d+) نيوتن/g).map(s=>Number(s.match(/\d+/)[0]));assert.equal(force[1]/force[0],2);
const balanced=bySlug['balanced-forces'].question.match(/(\d+) نيوتن/g).map(s=>Number(s.match(/\d+/)[0]));assert.equal(balanced[0]-balanced[1],0);
const cooling=bySlug['limited-conclusion'].stimulus.rows.map(r=>Number(r[1])-Number(r[2]));assert.deepEqual(cooling,[5,15]);assert(cooling[0]<cooling[1]);
const chargeSvg=figures['/figures/fresh28-g9-science-charge.svg'];assert(chargeSvg.includes('3 p⁺'));assert.equal((chargeSvg.match(/r="12"/g)||[]).length,2);assert.equal(Number(bySlug['charge-model'].options[bySlug['charge-model'].correct]),3-2);
const spread=bySlug['repeatability-table'].stimulus.rows.map(r=>{const v=r.slice(1).map(Number);return Math.max(...v)-Math.min(...v)});assert(spread[0]<spread[1]);assert(Math.abs(spread[0]-0.2)<1e-9);assert.equal(spread[1],6);
const speedNumbers=bySlug['average-stop'].question.match(/\d+/g).map(Number);assert.equal(speedNumbers[0]/speedNumbers[1],Number(bySlug['average-stop'].options[bySlug['average-stop'].correct].split(' ')[0]));
const motion=bySlug['motion-table'].stimulus.rows.map(r=>r.map(Number)),speeds=motion.slice(1).map(([t,d],i)=>(d-motion[i][1])/(t-motion[i][0]));assert.deepEqual(speeds,[2,4,1]);assert.equal(speeds.indexOf(Math.max(...speeds)),1);
const heights=bySlug['height-potential'].question.match(/\d+ م/g).map(s=>Number(s.split(' ')[0]));assert(heights[1]>heights[0]);
assert.equal(Object.keys(figures).length,4);assert.equal(items.filter(q=>q.stimulus?.type==='table').length,3);
for(const [name,value]of Object.entries(figures)){assert(value.startsWith('<svg'));assert(value.includes('viewBox="0 0 440 200"'));assert(!/script|foreignObject|https?:\/\//.test(value.replace('http://www.w3.org/2000/svg','')));assert(items.some(q=>'/'+q.stimulus?.src===name));}
assert.equal((figures['/figures/fresh28-g6-science-tissue.svg'].match(/height="58"/g)||[]).length,6);
const canonical=s=>s.normalize('NFKC').replace(/\s+/g,' ').trim();assert.equal(new Set(items.map(q=>canonical(q.question))).size,40);
const manifest=JSON.parse(await readFile('cloudflare/published81/module-manifest.json','utf8'));for(const row of manifest)assert.equal(createHash('sha256').update(await readFile('cloudflare/published81/modules/'+row.name)).digest('hex'),row.sha256);
const report={passed:true,questions:40,skills:20,grades:{g6:20,g9:20},svgFigures:4,dataTables:3,wrongKeyMutations:40,duplicateOptionMutations:40,independentNumericChecks:8,editorialKeyOracleCount:40,answerPositions:[10,10,10,10],scope:'Bounded authored alternatives for20 existing skills; no whole-curriculum coverage or psychometric equivalence claim',limits:['An editorial oracle and numerical recomputation do not replace independent teacher moderation.','Browser/PDF rendering and actual scorer integration are parent integration checks.','Framework links establish subject/grade provenance, not exact outcome mapping for each new item.']};
await writeFile('docs/science-fresh-checks-20261108.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
