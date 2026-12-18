// Final mathematics review evidence. Content hashes preserve the actual items
// reviewed; they are not substitutes for solving questions or teacher approval.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import {build} from 'esbuild';
import {mathEvidenceGroups,semanticMathEvidenceId,applyMathEvidenceGroups,patchMathEvidenceLearning} from '../cloudflare/published81/math-semantic-equivalence.mjs';
import {balancedStudentAssessment,localReassessmentCandidates} from '../cloudflare/published81/student-journey.mjs';
import {createQuestionSelection,selectionScript} from '../cloudflare/published81/question-selection.mjs';
import {questionSignature} from '../cloudflare/published81/independent-reassessment.js';
import {mathOutcomeCoverageCatalog} from '../cloudflare/published81/math-outcome-coverage.mjs';
import {buildSkillEnrichment} from '../cloudflare/published81/skill-enrichment.mjs';
import {mathReassessmentRepairQuestions} from '../cloudflare/published81/math-reassessment-repair.mjs';
import {auditMathReassessmentRepair,mathRepairSourceSha256} from './math-reassessment-repair-oracle.mjs';
import {checkReservedSubjectItems} from './audit-science-content-final.mjs';
import {round3Catalog,round3MathExpectations,validateRound3Catalog,DOMAIN_GROUP_ALIASES,normalizeDomainGroup} from '../cloudflare/published81/round3-skill-completion.mjs';

const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv[2]||path.join(root,'docs/quality/math-review-20261108.json'));
const baseline=JSON.parse(await fs.readFile(path.join(root,'scripts/fixtures/math-reviewed-20261108.json'),'utf8'));
const gapPins=JSON.parse(await fs.readFile(path.join(root,'scripts/fixtures/math-outcome-reviewed-20261108.json'),'utf8'));
const gapReview=JSON.parse(await fs.readFile(path.join(root,'docs/quality/math-outcome-coverage-20261108.json'),'utf8'));
assert(gapReview.passed&&gapReview.questions===96&&gapReview.skills===37);
const gapById=new Map(mathOutcomeCoverageCatalog.questions.map(q=>[q.id,q]));
const gapReviewById=new Map(gapReview.records.map(row=>[row.id,row]));
const repairReview=auditMathReassessmentRepair(mathReassessmentRepairQuestions);
const repairById=new Map(mathReassessmentRepairQuestions.map(q=>[q.id,q]));
validateRound3Catalog();
const round3MathById=new Map(round3Catalog.questions.filter(q=>q.subject==='math').map(q=>[q.id,q]));
const projection=q=>({id:q.id,grade:q.grade,subject:q.subject,question:q.question,options:q.options,correct:q.correct,explanation:q.explanation,hint:q.hint||null,skill:q.skill,group:q.group,passage:q.passage||null,stimulus:q.stimulus||null});
const sha=value=>crypto.createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const compiled=await build({stdin:{contents:"import './cloudflare/published81/modules/growth-entry.js';import {nafsQuestionBank as questions,nafsActivityBank as units} from './cloudflare/published81/modules/worker-v46.js';import {registerAdditionalQuestions,additionalCatalog} from './cloudflare/published81/question-variety.mjs';registerAdditionalQuestions(questions,units);export {questions,additionalCatalog};",resolveDir:root},write:false,bundle:true,platform:'node',format:'esm',plugins:[{name:'math-audit-environment',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'math'}));b.onLoad({filter:/.*/,namespace:'math'},()=>({contents:'export const env={};'}));}}]});
const assembled=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const questions=assembled.questions.filter(q=>q.subject==='math');
const byId=new Map(questions.map(q=>[q.id,q]));
const polygonItemId='fresh28-gap-test-g3-math-32-vertices';
const polygonFile='figures/fresh28-gap-primary-pentagon.svg';
const polygonAlt=byId.get(polygonItemId).stimulus.alt;
assert.doesNotMatch(polygonAlt,/خمس|٥|5/);
assert.match(polygonAlt,/قمته.*الزاوية اليمنى.*السفلية اليمنى.*السفلية اليسرى.*الزاوية اليسرى.*نقطة البداية/);
const areaItemId='fresh28-gap-supp-g3-math-004-unit-count';
const unitAreaAlt=byId.get(areaItemId).stimulus.alt;
assert.match(unitAreaAlt,/مربعات وحدة.*ثلاثة في الصف الأعلى.*ثلاثة في الأوسط.*اثنان في الأسفل/);
assert.doesNotMatch(unitAreaAlt,/[8٨]|ثماني/);
const historicalAlts=new Map([[polygonItemId,'مضلع له خمسة أضلاع وخمسة رؤوس.'],[areaItemId,'الشكل مؤلف من 8 مربعات وحدة: صفان من ثلاثة وصف من اثنين.']]);
const baselineById=new Map(baseline.items.map(row=>[row.id,row]));
const reserved=await checkReservedSubjectItems(questions,'math');
const reservedById=new Map(reserved.items.map(q=>[q.id,q]));
const previous=questions.filter(q=>!reservedById.has(q.id));
assert.equal(previous.length,1360+round3MathById.size);
assert.equal(previous.length,1428);
assert.equal(byId.size,questions.length);
assert.deepEqual(previous.map(q=>q.id).sort(),[...baselineById.keys(),...gapById.keys(),...repairById.keys(),...round3MathById.keys()].sort(),'New or removed historical math content needs an explicit semantic review.');
for(const q of questions){
 assert.equal(q.group,normalizeDomainGroup(q.grade,q.subject,q.group),'Unnormalized math domain group: '+q.id);
 if(reservedById.has(q.id))continue;
 if(baselineById.has(q.id)){
  const aliases=DOMAIN_GROUP_ALIASES[q.grade+'/'+q.subject]||{};
  const groupCandidates=[q.group,...Object.entries(aliases).filter(([,target])=>target===q.group).map(([orig])=>orig)];
  // The later accessibility review changed only the diagram description.
  const previous=historicalAlts.has(q.id)?{...q,stimulus:{...q.stimulus,alt:historicalAlts.get(q.id)}}:q;
  assert(groupCandidates.some(g=>sha(projection({...previous,group:g}))===baselineById.get(q.id).sha256),'Reviewed content changed; review this item instead of regenerating the fixture: '+q.id);
 }else if(gapById.has(q.id)){
  const rawGap={...q,group:gapById.get(q.id).group};
  assert.equal(sha(rawGap),gapPins.questions[q.id],'Integrated new item differs from independently reviewed item: '+q.id);
  assert.equal(gapReviewById.get(q.id)?.contentSha256,sha(rawGap));
 }else if(round3MathById.has(q.id)){
  const canonicalRound3=applyMathEvidenceGroups([structuredClone(round3MathById.get(q.id))])[0];
  assert.deepEqual(q,canonicalRound3,'Integrated round3 math item differs from source and explicit evidence registry: '+q.id);
  assert.equal(q.options[q.correct],round3MathExpectations[q.id],'Round3 math calculation mismatch: '+q.id);
 }else assert.equal(sha(q),repairReview.contentSha256,'Integrated repair differs from independently reviewed item: '+q.id);
}
assert.equal(gapReview.sourceModuleSha256,sha(await fs.readFile(path.join(root,'cloudflare/published81/math-outcome-coverage.mjs'),'utf8')),'New-gap calculation report is stale');
assert.equal(mathRepairSourceSha256,sha(await fs.readFile(path.join(root,'cloudflare/published81/math-reassessment-repair.mjs'),'utf8')),'Independently reviewed repair source changed');

// Reuse the existing independently designed printed-stem oracle without running
// its unrelated full-bank checks or trusting generation.params/proof.expected.
const oraclePath=path.join(root,'scripts/check-content-complete.mjs');
const oracleSource=await fs.readFile(oraclePath,'utf8');
const oracleStart=oracleSource.indexOf('const normalize='),oracleEnd=oracleSource.indexOf('\nconst ids=new Set()');
assert(oracleStart>0&&oracleEnd>oracleStart,'Printed math oracle extraction boundary changed');
const oracle=vm.runInNewContext(oracleSource.slice(oracleStart,oracleEnd).replace('export function solvePrintedQuestion','function solvePrintedQuestion')+'\n;({normalize,numeric,solvePrintedQuestion});',{assert});
const numericRecords=new Map();
for(const q of questions){
 assert.equal(q.options.length,4,q.id);assert(Number.isInteger(q.correct)&&q.correct>=0&&q.correct<4,q.id);
 assert.equal(new Set(q.options.map(oracle.normalize)).size,4,'Duplicate option: '+q.id);
 const solved=oracle.solvePrintedQuestion(q);
 if(!solved){assert(!q.generation,'Generated family has no printed-stem solver: '+q.id);continue;}
 const matching=q.options.flatMap((option,index)=>{
  const value=oracle.numeric(option);return(solved.text?oracle.normalize(option)===solved.text:value&&Math.abs(value.value-solved.value)<1e-8)?[index]:[];
 });
 assert.deepEqual(matching,[q.correct],'Incorrect or ambiguous numeric key from printed stem: '+q.id);
 numericRecords.set(q.id,{method:solved.method,expected:solved.text??solved.value,matchingOptionCount:matching.length});
}
const generated=questions.filter(q=>q.generation),authored=questions.filter(q=>!q.generation);
assert.equal(generated.length,768);assert.equal(authored.length,592+round3MathById.size+reserved.questions);
assert(generated.every(q=>numericRecords.has(q.id)));
const familyMap=new Map();for(const q of generated){const family=q.grade+'/'+q.generation.family;const rows=familyMap.get(family)||[];rows.push(q);familyMap.set(family,rows);}
assert.equal(familyMap.size,24);for(const rows of familyMap.values())assert.equal(rows.length,32);
const percent=byId.get('gen27-g6-math-percent-01');
assert.notEqual(oracle.solvePrintedQuestion({...percent,question:percent.question.replace('80','120')}).value,oracle.numeric(percent.options[percent.correct]).value,'Oracle must read displayed quantities');
assert.notEqual(oracle.solvePrintedQuestion(percent).value,oracle.numeric(percent.options[(percent.correct+1)%4]).value,'Wrong key must fail despite unchanged generation metadata');
assert.notEqual(sha(projection({...authored[0],correct:(authored[0].correct+1)%4})),baselineById.get(authored[0].id).sha256,'A changed reviewed answer must invalidate review identity');

const figureNotes={
 'books-bars-v12.svg':'Bar values 4, 7, 5, 8 match all referenced questions.',
 'books-bars-g3-v12.svg':'Bar values 4, 7, 5, 8 match all referenced questions.',
 'cube-net-v12.svg':'Six equal squares form a valid cube net; shape identification is consistent.',
 'parallel-angles-v12.svg':'Two horizontal parallels, rising transversal, corresponding upper-right angles of 60 degrees.',
 'expand-g3-books.svg':'Bar values 3, 7, 5, 4; question differences/maximum match.',
 'expand-g3-seeds.svg':'Bar values 8, 4, 6, 2; question differences/maximum match.',
 'expand-g6-books.svg':'Bar values 8, 14, 10, 18; arithmetic matches displayed data.',
 'expand-g6-recycling.svg':'Bar values 15, 25, 10, 20; arithmetic matches displayed data.',
 'fresh28-gap-primary-fraction.svg':'Five of eight equal cells shaded.',
 'fresh28-gap-primary-pentagon.svg':'Five distinct vertices and sides.',
 'fresh28-gap-primary-area.svg':'Unit-square arrangement 3 + 3 + 2 has area 8.',
 'fresh28-gap-primary-point.svg':'Origin (105,225), step 38; point (181,73) represents (2,4).',
 'fresh28-gap-primary-books.svg':'Bar values 6, 9, 4, 7.',
 'fresh28-gap-primary-water.svg':'Bar values 8, 5, 10, 6.',
 'gap-g9-math-bars.svg':'Bar values 12, 18, 15, 9, consistent 6-unit/40-pixel scale.',
 'gap-g9-math-cube-net.svg':'Valid cross-shaped cube net with six equal squares; independent folding test exists.',
 'gap-g9-math-parallels.svg':'Corresponding upper-right angles across two parallels; supplied angle 40 degrees.'
};
const figures=[];
for(const record of baseline.authoredFigures){
 const svg=assembled.additionalCatalog.figures['/'+record.src]||await fs.readFile(path.join(root,'static-snapshot/assets',record.src),'utf8');
 let historicalSvg=svg;
 if(record.src===polygonFile){
  const label=svg.match(/aria-label="([^"]+)"/)?.[1];
  assert.equal(label,polygonAlt,'The standalone diagram and the question must expose the same description');
  const points=svg.match(/<polygon points="([^"]+)"/)?.[1].split(' ') || [];
  assert.equal(points[0],points.at(-1),'The outline must close at its starting point');
  assert.equal(new Set(points).size,Number(byId.get(polygonItemId).options[byId.get(polygonItemId).correct]));
  historicalSvg=svg.replace(label,'مضلع مغلق مكون من خمسة أضلاع مستقيمة وخمسة رؤوس، وليس الرسم بمقياس مطلوب للحل.');
 }
 assert.equal(sha(historicalSvg),record.sha256,'Reviewed geometry changed: '+record.src);
 assert(figureNotes[path.basename(record.src)]);
 figures.push({...record,sha256:sha(svg),...(record.src===polygonFile?{previousSha256:record.sha256,accessibilityReview:'2026-11-26: screen-reader labels match the outline and allow the reader to count each vertex.'}:{}),method:'model-source-geometry-review',observation:figureNotes[path.basename(record.src)],renderedLegibilityReviewedInThisAudit:false});
}
let generatedFigureChecks=0;
for(const q of generated.filter(q=>q.stimulus?.type==='image')){
 const svg=assembled.additionalCatalog.figures['/'+q.stimulus.src];assert(svg,q.id);
 const printed=oracle.normalize(q.question);let match,labels;
 if(q.generation.family==='area'){match=printed.match(/طوله (\d+) م وعرضه (\d+) م/);labels=match?.slice(1).map(n=>n+' m');assert(svg.includes('<rect x="95" y="45"'),q.id);}
 else if(q.generation.family==='pythagoras'){match=printed.match(/ضلعي القائمة (\d+) سم و(\d+) سم/);labels=match?.slice(1).map(n=>n+' cm');assert(svg.includes('M100 125L100 35L340 125Z')&&svg.includes('M100 108H117V125'),q.id);}
 else assert.fail('Unreviewed generated figure family: '+q.id);
 assert(labels&&labels.every(label=>svg.includes('>'+label+'</text>')),'Figure labels disagree with printed quantities: '+q.id);
 assert(/ليس مقياس|ليس مقياسًا/.test(q.stimulus.alt),'Schematic must not imply measurement to scale: '+q.id);generatedFigureChecks++;
}
assert.equal(figures.length,17);assert.equal(generatedFigureChecks,64);
const gapFigures=Object.entries(mathOutcomeCoverageCatalog.figures).map(([src,source])=>{assert.equal(sha(source),gapPins.figures[src]);assert.equal(assembled.additionalCatalog.figures[src],source,'New figure missing in actual catalog: '+src);return{src,sha256:sha(source),method:'two-agent-source-geometry-review-and-independent-diagram-check',renderedLegibilityReviewedInThisAudit:true,renderedReviewScope:'Six SVGs rendered with Sharp and visually inspected together at native 480×220 per figure; this is not a mobile-browser or PDF print check.'};});
assert.equal(gapFigures.length,6);
const oldEnrichmentPins=new Map(baseline.enrichmentReview.items.map(row=>[row.id,row.sha256]));
const skillScopes=Map.groupBy(questions,q=>q.grade+'|'+q.skill);
const enrichment=[];
for(const [id,rows]of skillScopes){const q=rows[0],task=buildSkillEnrichment({grade:q.grade,subject:'math',name:q.skill}),expected=oldEnrichmentPins.get(id)||gapPins.enrichment[q.referenceQuestionId];assert(task&&expected,'Unreviewed enrichment target: '+id);assert.equal(sha(task),expected,'Enrichment task changed after semantic review: '+id);enrichment.push({id,grade:q.grade,skill:q.skill,familyId:task.familyId,sha256:sha(task),reviewMethod:'individual-task-and-rubric-matched-to-actual-question-skill-and-grade',humanSubjectTeacherApproval:false});}
assert.equal(enrichment.length,129);

const rationale=[
 'Same 6 groups × 4 items total.',
 'Same 20 items shared among 5 equal groups.',
 'Square recognition by four equal sides and four right angles.',
 'Same rectangle sides 5 and 3 cm; perimeter.',
 'Same cuboid dimensions 4, 3, 2 cm; volume.',
 'Same constant travel 180 km in 3 hours; hourly rate.',
 'Same two points (1,3), (3,7); slope.',
 'Same right triangle legs 6 and 8 cm, text versus schematic.',
 'Same probability 0.35 and complementary event 0.65.',
 'Same repeating intervals 6 and 8; least common multiple.',
 'Same number 0.00072; normalized scientific notation.',
 'Same quadratic x² − 5x + 6 = 0; only punctuation changes.',
 'Same 32 objects, groups of 4, asking how many groups.',
 'Same event probability 3/8, asking its complement.',
 'Same 7 groups × 5 items total.',
 'Same starting time 9:15 and 30-minute duration.',
 'Same two collections of 18 and 12, then equal sharing among 5 groups.',
 'Same 18 cubes, half blue, count blue cubes.',
 'Same conversion of 17/5 to mixed number.',
 'Same mental calculation 49 × 6 using 50 × 6 minus 6.',
 'Same increase from 80 to 100; percentage increase.',
 'Same budget 50, fixed cost 8, item cost 6; maximum integer count.',
 'Same corresponding-angle equation 3x + 5 = 65, variable renamed.',
 'Commuted 3 × 2 and 2 × 3 equal-group fact.',
 'Commuted 4 × 2 and 2 × 4 equal-group fact.',
 'Commuted 5 × 2 and 2 × 5 equal-group fact.',
 'Commuted 4 × 3 and 3 × 4 equal-group fact.',
 'Commuted 5 × 3 and 3 × 5 equal-group fact.',
 'Commuted 5 × 4 and 4 × 5 equal-group fact.',
 'Same 8 × 4 equal-group multiplication task; cards versus four tickets priced at 8 riyals. Exclusion review only; the round3 item remains pending human SME review.'
];
assert.equal(rationale.length,mathEvidenceGroups.length);
const coveredIds=new Set(),equivalence=[];
for(const [index,group]of mathEvidenceGroups.entries()){
 const rows=group.map(id=>{assert(byId.has(id),'Unknown reviewed semantic alias: '+id);assert(!coveredIds.has(id),'Overlapping alias group: '+id);coveredIds.add(id);return structuredClone(byId.get(id));});
 assert(rows.every(q=>q.subject==='math'&&q.grade===rows[0].grade));
 assert(rows.every(q=>q.evidenceId===group[0]),'Canonical runtime bank must retain reviewed evidence identity');
 assert.equal(questionSignature(rows[0],rows[0].grade,'math'),questionSignature(rows[1],rows[1].grade,'math'),'Server signature must share the same semantic registry');
 const old=rows.map(q=>({...q,evidenceId:q.id}));
 const before=localReassessmentCandidates(old,old[0],{exposed:{[old[0].id]:1}}).map(q=>q.id);
 const after=applyMathEvidenceGroups(structuredClone(old));
 assert.equal(balancedStudentAssessment(old,{},2).length,2);
 assert.equal(balancedStudentAssessment(after,{},2).length,1,'Same evidence must not occupy two assessment places');
 for(const anchor of after)assert.equal(localReassessmentCandidates(after,anchor,{exposed:{[anchor.id]:1}}).length,0,'Alias must not masquerade as fresh evidence in either direction');
 assert(after.every(q=>q.evidenceId===group[0]));
 const selector=createQuestionSelection({equivalenceGroups:mathEvidenceGroups,random:()=>0});
 assert.equal(selector.uniqueRows(old).length,1,'Teacher generator must collapse reviewed semantic aliases');
 const chosen=selector.choose(old,1);selector.remember(chosen);
 const repeated=selector.choose(old,1);assert.equal(selector.summary(repeated).repeatedCount,1,'Rotation must disclose reuse of reviewed mathematical task');
 assert.throws(()=>selector.choose(old,2),/أقل/);
 equivalence.push({evidenceId:group[0],ids:group,reviewMethod:'two-agent-stem-option-and-stimulus-semantic-review',rationale:rationale[index],beforeFreshAliasIds:before,afterFreshAliasIds:[],assessmentPlacesBefore:2,assessmentPlacesAfter:1,teacherGeneratorUniqueTasks:1,rotationReuseReported:true});
}
// Same numerical answer does not establish the same task; division roles also
// matter. Sharing 32 between 4 boxes is distinct from making boxes of 4.
const controlIds=['fresh28-gap-test-g3-math-36-equal-sharing','practice-g3-math-004'];
assert(controlIds.every(id=>byId.has(id)));
const controls=applyMathEvidenceGroups(controlIds.map(id=>({...structuredClone(byId.get(id)),evidenceId:id})));
assert.notEqual(controls[0].evidenceId,controls[1].evidenceId);
assert.equal(localReassessmentCandidates(controls,controls[0]).length,1);
const foreign={id:mathEvidenceGroups[0][1],subject:'reading',evidenceId:'existing-reading-evidence'};applyMathEvidenceGroups([foreign]);assert.equal(foreign.evidenceId,'existing-reading-evidence');
assert.equal(semanticMathEvidenceId('unknown-item'),null);
const sample='function mergeBanks(base){const questions=base.questions,passages={};\n  return {...base,questions,passages,activityUnits:[]};}';
const patched=patchMathEvidenceLearning(sample);const merge=vm.runInNewContext(patched+'\nmergeBanks');
const merged=merge({questions:mathEvidenceGroups[0].map(id=>({...structuredClone(byId.get(id)),evidenceId:id}))});
assert.equal(merged.questions[0].evidenceId,merged.questions[1].evidenceId);
assert.throws(()=>patchMathEvidenceLearning(patched.replace('  return {...base,questions,passages,activityUnits:','return other:')),/boundary_changed/);
const context={window:{localStorage:{getItem:()=>null,setItem:()=>{}}}};vm.runInNewContext(selectionScript,context);
assert.equal(context.window.NafsSelection.uniqueRows(mathEvidenceGroups[0].map(id=>byId.get(id))).length,1,'Bundled/serialized browser selector must retain registry');
// Existing browser history is keyed by prior literal fingerprints. Its saved
// question IDs must migrate reviewed aliases before novelty is evaluated.
const memory=new Map(),storage={getItem:key=>memory.get(key)||null,setItem:(key,value)=>memory.set(key,value)};
const legacy=createQuestionSelection({storage,random:()=>0});
legacy.remember([byId.get(mathEvidenceGroups[0][0])]);
const migrated=createQuestionSelection({storage,random:()=>0,equivalenceGroups:mathEvidenceGroups});
const revisit=migrated.choose([byId.get(mathEvidenceGroups[0][1])],1);
assert.equal(migrated.summary(revisit).repeatedCount,1,'Previously viewed alias from legacy rotation history must not become new');

const counts=Object.fromEntries(['g3','g6','g9'].map(grade=>[grade,questions.filter(q=>q.grade===grade).length]));
const previousCounts=Object.fromEntries(['g3','g6','g9'].map(grade=>[grade,previous.filter(q=>q.grade===grade).length]));
assert.deepEqual(previousCounts,{g3:400,g6:486,g9:542});
assert.deepEqual(counts,{g3:403,g6:496,g9:551});
const reservedMutation=structuredClone(questions),changedReserved=reservedMutation.find(q=>reservedById.has(q.id));
changedReserved.correct=(changedReserved.correct+1)%4;
await assert.rejects(checkReservedSubjectItems(reservedMutation,'math'),/reserved subject content changed/);
await assert.rejects(checkReservedSubjectItems(questions.filter(q=>q.id!==changedReserved.id),'math'),/reserved subject item IDs changed/);
const items=questions.map(q=>({
 id:q.id,grade:q.grade,subject:q.subject,skill:q.skill,group:q.group,contentSha256:sha(projection(q)),
 answer:q.options[q.correct],correctIndex:q.correct,
 status:'reviewed-no-confirmed-answer-defect',
 reviewMethod:reservedById.has(q.id)?'pre-integration-independent-solution-and-peer-reviewed-option-feedback':baselineById.get(q.id)?.reviewMethod||(repairById.has(q.id)?'two-agent-complete-followup-review-and-printed-inequality-oracle':'two-agent-authored-outcome-review-and-double-entry-calculation'),
 semanticChecks:q.generation?['template arithmetic and permitted parameter bounds','independent solution of this printed stem/data table','all four options checked against independently calculated result','template explanation and dimensional units reviewed']:['printed stem and requested quantity','key and explanation compared with independently reasoned answer','all distractors considered against explicit constraints','grade/subject and referenced stimulus checked'],
 independentPrintedOracle:numericRecords.get(q.id)||null,
 independentDoubleEntryOracle:gapReviewById.get(q.id)||null,
 independentFollowupRepairOracle:repairById.has(q.id)?repairReview:null,
 diagram:q.stimulus?.type==='image'?{src:q.stimulus.src,method:q.generation?'all-generated-diagram-labels-versus-printed-quantities':gapById.has(q.id)?'two-agent-source-geometry-review-and-independent-diagram-check':'pinned-source-geometry-review',renderedLegibilityReviewedInThisAudit:gapById.has(q.id)}:null,
 sourceAlignment:{scope:'official grade/subject scope; selected skill only',source:q.generation?.source||q.provenance?.source||null,outcomeCode:q.generation?.outcomeCode||q.provenance?.outcomeCode||null,referencePage:q.generation?.referencePage||q.provenance?.referencePage||null,officialQuestion:false,completeOutcomeCoverageEstablished:false},
 semanticEvidenceId:semanticMathEvidenceId(q)||q.evidenceId||q.id,
 humanSubjectTeacherApproval:false
}));
const report={
 recordedAt:new Date().toISOString(),passed:true,reviewType:'AI model semantic source review plus deterministic independent arithmetic/selection tests',
 questions:questions.length,counts,previousQuestions:previous.length,previousCounts,reservedReassessment:reserved,authoredSemanticItems:authored.length,generatedPrintedItems:generated.length,independentlyParsedPrintedItems:numericRecords.size,
 generatedFamilies:[...familyMap].map(([family,rows])=>({family,count:rows.length,solverMethods:[...new Set(rows.map(q=>numericRecords.get(q.id).method))],sourceScope:'selected ETEC outcome or prerequisite; no full curriculum claim'})),
 figures:{authoredSourceReviewed:[...figures,...gapFigures],generatedLabelsIndependentlyChecked:generatedFigureChecks},
 enrichment:{gradeSkillScopes:enrichment.length,families:new Set(enrichment.map(row=>row.familyId)).size,items:enrichment},
 addedOutcomeCoverage:{questions:96,skills:37,independentReport:'docs/quality/math-outcome-coverage-20261108.json',coverage:gapReview.coverage,fullOfficialIndicatorCoverageEstablished:false},
 addedReassessmentRepair:{...repairReview,scope:'One original two-sided inequality for an existing skill; it does not add an official outcome-coverage claim.',chainRegression:'scripts/check-fresh-question-catalog.mjs'},
 contentSnapshotSha256:sha(questions.map(projection)),
 sourceVerification:[
  {url:'https://eservices.etec.gov.sa/ar/programs/nafs',checkedAt:'2026-11-08',status:'official portal read',lastUpdateShown:'2026-09-20',supports:['grade 3, grade 6, grade 9 scope','six official preparation-model links','2026 outcomes-document link'],doesNotEstablish:['platform item correctness','past administered test-paper provenance','complete curriculum coverage']},
  {url:'https://media.etec.gov.sa/media/sszdnh2h/%D9%86%D9%88%D8%A7%D8%AA%D8%AC-%D8%A7%D9%84%D8%AA%D8%B9%D9%84%D9%85-2026.pdf',checkedAt:'2026-11-08',status:'Official mathematics pages18–31 read through the retrieved PDF reference after direct URL timeouts; selected gap targets compared with the actual bank.',previousRecordedReview:'docs/official-sources-20261107.md',limitation:'This confirms selected missing targets and their codes/pages, not every sub-indicator or complete blueprint coverage.'}
 ],
 defects:[{id:'semantic-alias-counted-as-new-math-evidence',severity:'high',status:'fix integrated in canonical bank, teacher selector, server signature and learning merge; regression tests passed',groups:mathEvidenceGroups.length,affectedQuestionIds:coveredIds.size,implementation:'cloudflare/published81/math-semantic-equivalence.mjs',outcome:'Equivalent mathematical tasks share evidence identity in assessment, teacher model generation, and rotation. Live end-to-end acceptance evidence is separately owned and tested.'}],
 keyCorrectionsAddedInThisAudit:0,
 preservedEarlierCorrections:[{id:'test-g6-math-31',change:'Numerically duplicate wrong fractions no longer both appear.'},{id:'supp-g9-math-002',change:'The stem explicitly requires normalized scientific notation.'}],
 semanticEquivalence:equivalence,
 controls:{sameAnswerDifferentTaskRetained:controlIds,wrongKeyMutationRejected:true,changedPrintedQuantityDetected:true,changedAuthoredContentInvalidatesReview:true,serializedBrowserSelectorIncludesRegistry:true,legacyRotationHistoryMigrated:true,canonicalBankEvidenceMapped:true,serverQuestionSignatureMapped:true,learningMergeAliasPatchChecked:true},
 limits:[
  'This is an AI model semantic review and deterministic source-level verification, not independent human subject-teacher or psychometric signoff.',
  'The original 495 authored items were individually read and reasoned through, all 96 outcome additions received a second independent agent review and explicit independent checks, and the separate follow-up repair received two-agent review and a printed-inequality oracle. Their hashes pin reviewed content; hashes and four-choice structure do not establish correctness.',
  'All 768 computed questions are solved from their printed stems or displayed tables; generation.params and proof.expected are not numeric oracles here.',
  'Official scope and selected mappings do not prove coverage of every indicator. Many authored items do not carry an explicit official outcome code.',
  `The bank is finite. The ${mathEvidenceGroups.length} curated alias groups remove confirmed semantic repeats; they are not a proof that all conceivable paraphrase equivalences have been identified.`,
  'SVG geometry/labels were inspected, and the six added SVGs were rendered locally and visually checked at native size; device rendering, PDF pagination, print output and teacher/student identity workflows are separate acceptance evidence.',
  'No questions were imported from the attached teacher worksheets or relabelled as official or previously administered questions.'
 ],items
};
await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:true,output,questions:report.questions,counts,authoredSemanticItems:authored.length,generatedPrintedItems:generated.length,independentlyParsedPrintedItems:numericRecords.size,generatedFamilies:familyMap.size,authoredFigures:figures.length+gapFigures.length,generatedFigures:generatedFigureChecks,semanticGroups:mathEvidenceGroups.length,semanticIds:coveredIds.size},null,2));
