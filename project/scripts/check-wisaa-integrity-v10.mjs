// V10 regression cases for WA-01..04: no network, provider calls, build or DOM.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';
import * as plan from '../cloudflare/published81/wisaa/question-plan.mjs';
import {parseExternalAiResponse, validateQuestionRecord, buildMultiFormAssessment} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {verifyMathItem} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {gradeResponse} from '../cloudflare/published81/wisaa/grading-engine.mjs';
import {validateQuestionItem, evaluateAssessmentReadiness, parseMathNumber} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {QUESTION_TYPE_SAMPLES} from '../cloudflare/published81/wisaa/question-samples.mjs';
import {generateWisaaQuestions} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';

const project = path.resolve(import.meta.dirname, '..');
const receiptPath = path.resolve(process.argv[2] || path.join(project, '../evidence/implementation-v10/question-integrity/receipt.json'));
const results = [];
const json = value => JSON.parse(JSON.stringify(value));
async function test(name, fn) {
  try { await fn(); results.push({name, passed: true}); }
  catch (error) { results.push({name, passed: false, error: error.stack || String(error)}); }
}
const source = await fs.readFile(path.join(project, 'cloudflare/published81/wisaa/create-wizard.js'), 'utf8');
const tree = parse(source, {ecmaVersion: 'latest'}), functions = new Map();
function walk(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'FunctionDeclaration' && node.id) functions.set(node.id.name, source.slice(node.start, node.end));
  for (const value of Object.values(node)) if (Array.isArray(value)) value.forEach(walk); else if (value && typeof value === 'object') walk(value);
}
walk(tree);
const fnNames = ['visualChoiceIssue32',...['assessmentScopeSnapshot', 'authoredFormsReviewSnapshot', 'examLanguage', 'examDifficultyMix', 'prepareParsedItems', 'questionMediaIssues', 'authoredFormsCurrent'],'copyQuestionData', 'round2', 'ar', 'fnv1aHex', 'ensureOptionIdentity', 'distributeHalfStepPoints', 'hasExplicitPoints', 'distributeTotalPoints', 'assignQuestionPoints', 'applyTotalPoints', 'resolvedItemPoints', 'actualQuestionPoints', 'pointsConflictInfo', 'nestedPointsConflict', 'assertPointsConsistent', 'computeContentVersionId', 'hasAuthoredPoints', 'alignCompositeParentPoints', 'normalizeParsedPointTree', 'commitParsedItems', 'poolPayload', 'bankQuestionPayload', 'questionReviewWarnings', 'formSheets', 'sanitizeSheetForPrint', 'includedItems'];
for (const name of fnNames) assert.ok(functions.has(name), `missing client function ${name}`);
function client() {
  const context = vm.createContext({
    QUESTION_PLAN: plan, AR: '٠١٢٣٤٥٦٧٨٩', P: {keyIndexes: () => []}, FORM_LETTERS: ['أ', 'ب', 'ج', 'د'],
    MAP_TYPES: ['matching', 'word_image_match', 'image_labeling', 'classification'], SEQ_TYPES: ['word_order', 'sentence_order', 'image_sequence'],
    S: {items: [], print: {total: 0, forms: 4, exclude: {}}, totalExplicit: false, title: 'اختبار الانحدار', trackId: 'general-ed', subject: 'عام'},
    gradeId: () => 'p4', defaultTitle: () => 'اختبار', subjectLabel: () => 'عام', gradeLabel: () => 'رابع', sheetBase: () => ({title: 'اختبار'}),
    onContentMutated() {},
  });
  new vm.Script(fnNames.map(name => functions.get(name)).join('\n'), {filename: 'actual-wizard-functions-v10.js'}).runInContext(context);
  return context;
}

const short = {id: 'short', type: 'short_answer', stem: 'ما عاصمة المملكة العربية السعودية؟', answerKey: 'الرياض', acceptedAnswers: ['الرياض', 'مدينة الرياض'], points: 2, answerLines: 4, skillId: 'geo-capital', unitId: 'unit-1', bloom: 'remember', bloomLevel: 'remember', learningOutcomeId: 'lo-1', difficulty: 'easy', sourceRef: 'teacher:original', version: '3.0'};
const matching = {id: 'matching', type: 'matching', stem: 'صل كل حيوان بما ينتجه.', items: [{id:'bee',text:'النحل'},{id:'cow',text:'البقرة'}], targets: [{id:'milk',text:'الحليب'},{id:'honey',text:'العسل'}], answerKey: {bee:'honey',cow:'milk'}, points: 3, sectionId:'unit-practice',sectionTitle:'طبّق ما تعلمته',sectionInstructions:'صل العناصر المتناظرة.',sectionWordBank:['حيوان','غذاء']};
const listening = {id:'listening', type:'listening', stem:'استمع إلى النص ثم أجب.', audio:{ttsText:'The library opens at nine.',lang:'en-US'}, subQuestions:[{id:'listen-1',type:'short_answer',stem:'When does the library open?',answerKey:'nine',acceptedAnswers:['nine','9'],points:2,pointsExplicit:true,answerLines:2}], answerKey:{'listen-1':'nine'}, points:2};

await test('WA-01 Arabic/Persian/Latin prefixes, indentation and CRLF preserve two independent questions and keys', () => {
  const make = (a,b,sep=')',prefix='',eol='\n') => ` ${prefix}${a}${sep} ما عاصمة المملكة؟${eol}أ) الرياض${eol}ب) جدة${eol}الإجابة: أ${eol}  ${prefix}${b}${sep} ما عاصمة اليابان؟${eol}أ) طوكيو${eol}ب) أوساكا${eol}الإجابة: أ`;
  let expected;
  for (const [a,b,sep,prefix,eol] of [['1','2',')','','\n'],['١','٢',')','','\n'],['۱','۲',')','','\n'],['١','٢','.', 'السؤال ', '\r\n'],['۱','۲',':','س ', '\n']]) {
    const parsed = parseExternalAiResponse(make(a,b,sep,prefix,eol));
    assert.equal(parsed.items.length,2,JSON.stringify(parsed.issues));
    assert.deepEqual(parsed.issues,[]);
    const snapshot = parsed.items.map(q=>({stem:q.stem,options:q.options,answerKey:q.answerKey}));
    if (!expected) expected=snapshot; else assert.deepEqual(snapshot,expected);
  }
});
await test('WA-01 conflicting answer lines and merged question blocks are refused; equal aliases are allowed', () => {
  const base='١) ما عاصمة المملكة؟\nأ) الرياض\nب) جدة\nالإجابة: أ';
  const conflict=parseExternalAiResponse(base+'\nالإجابة: ب');
  assert.equal(conflict.items.length,0); assert.ok(conflict.issues[0].errors.includes('conflicting_answer_keys'));
  assert.equal(parseExternalAiResponse(base+'\nالإجابة: الرياض').items.length,1);
  const merged=parseExternalAiResponse(base+'\nما عاصمة اليابان؟\nأ) طوكيو\nب) أوساكا\nالإجابة: أ');
  assert.equal(merged.items.length,0); assert.ok(merged.issues.length);
  assert.equal(parseExternalAiResponse('[{"type":"mcq"}').issues[0].reason,'invalid_json');
});
await test('WA-01 multiline stem/explanation and decimal content remain intact', () => {
  const raw='١) اقرأ العدد التالي:\n١٫٥ من الوحدة\nأ) واحد ونصف\nب) اثنان\nالإجابة: أ\nالشرح: يمثل وحدة كاملة\nونصف وحدة إضافية.';
  const parsed=parseExternalAiResponse(raw);
  assert.equal(parsed.items.length,1); assert.match(parsed.items[0].stem,/١٫٥/); assert.match(parsed.items[0].explanation,/\nونصف/);
});
await test('WA-02 actual commitParsedItems → poolPayload → bank payload preserve answers, matching, audio, metadata and weights', () => {
  const c=client(), parsed=parseExternalAiResponse(JSON.stringify([short,matching,listening]));
  assert.equal(parsed.items.length,3); c.commitParsedItems(parsed);
  const payload=json(c.poolPayload(c.S.items));
  for (let i=0;i<3;i++) for (const field of ['acceptedAnswers','items','targets','audio','subQuestions','answerLines','unitId','bloom','bloomLevel','learningOutcomeId','difficulty','sourceRef','points','version','sectionId','sectionTitle','sectionInstructions','sectionWordBank']) {
    if (parsed.items[i][field] !== undefined) assert.deepEqual(payload[i][field],parsed.items[i][field],`${i}:${field}`);
  }
  assert.equal(gradeResponse(payload[0],'مدينة الرياض').earnedPoints,2);
  assert.equal(validateQuestionRecord(payload[2]).valid,true);
  assert.equal(gradeResponse(payload[2],{'listen-1':'9'}).earnedPoints,2);
  const bank=json(c.bankQuestionPayload(c.S.items[0]));
  assert.equal(bank.points,2); assert.equal(bank.answerLines,4); assert.deepEqual(bank.acceptedAnswers,short.acceptedAnswers); assert.ok(!Object.hasOwn(bank,'id'));
  assert.equal(c.S.print.total,7);
});
await test('WA-02 complete 25-type fixture structures survive normalization and serialization, with grading unchanged', () => {
  for (const original of QUESTION_TYPE_SAMPLES) {
    const check=validateQuestionRecord(original);
    assert.equal(check.valid,true,`${original.type}: ${check.errors}`);
    for (const field of ['rubric','items','targets','audio','subQuestions','nodes','labelBank','cells','modelAnswer','media','letter','strokeHint']) if (original[field]!==undefined) {
      if (field==='subQuestions') {
        // Child records now carry normalized defaults. Verify the complete
        // normalized child and every original authored field independently.
        const children=check.normalized[field];
        assert.equal(children.length,original[field].length);
        original[field].forEach((child,i)=>{
          assert.deepEqual(children[i],validateQuestionRecord(child,{nested:true}).normalized);
          for (const k of Object.keys(child)) assert.deepEqual(children[i][k],child[k],original.type+':'+i+':'+k);
        });
      } else assert.deepEqual(check.normalized[field],original[field],`${original.type}:${field}`);
    }
    const after=json(plan.copyQuestionRecord(check.normalized));
    for (const response of [original.sampleCorrectResponse,original.sampleWrongResponse]) {
      const beforeGrade=gradeResponse(original,response), afterGrade=gradeResponse(after,response);
      assert.equal(afterGrade.status,beforeGrade.status,original.type); assert.equal(afterGrade.earnedPoints,beforeGrade.earnedPoints,original.type);
    }
  }
});
await test('WA-02 four form snapshots preserve all non-option structure and client formSheets keeps it', () => {
  const c=client(); c.commitParsedItems(parseExternalAiResponse(JSON.stringify([short,matching,listening])));
  const forms=buildMultiFormAssessment({id:'integrity',seed:5,totalQuestions:3},json(c.poolPayload(c.S.items)),4);
  const sheets=json(c.formSheets(forms)); assert.equal(sheets.length,4);
  for (const sheet of sheets) {
    const s=sheet.items.find(q=>q.id==='short'),m=sheet.items.find(q=>q.id==='matching'),l=sheet.items.find(q=>q.id==='listening');
    assert.deepEqual(s.acceptedAnswers,short.acceptedAnswers); assert.equal(s.answerLines,4); assert.equal(s.bloom,'remember');
    assert.deepEqual(m.items,matching.items); assert.deepEqual(m.targets,matching.targets); assert.deepEqual(l.audio,listening.audio);
    assert.equal(gradeResponse(s,'مدينة الرياض').earnedPoints,2);
  }
});
await test('WA-02 student projection displays matching labels and removes direct/nested answers', () => {
  const c=client(); const protectedMatching={...matching,key:1,correct:1,correctIndex:1,e:'PRIVATE_MATCH_EXPLANATION',explanation:'PRIVATE_MATCH_EXPLANATION'};
  const student=json(c.sanitizeSheetForPrint({items:[protectedMatching,{...listening,modelAnswer:'secret',correctOptionId:'hidden'}]},false));
  for(const field of ['items','targets','categories'])assert.equal(student.items[0][field],undefined);
  assert.deepEqual(student.items[0].matchLeft,['النحل','البقرة']); assert.deepEqual(student.items[0].matchRight,['الحليب','العسل']);
  for(const id of matching.items.concat(matching.targets).map(item=>item.id))assert.ok(!JSON.stringify(student.items[0]).includes(JSON.stringify(id)),'Private matching id '+id);
  for (const item of [student.items[0],student.items[1],student.items[1].subQuestions[0]]) for (const key of ['answerKey','acceptedAnswers','modelAnswer','correctOptionId','correctIndex','key','correct','e','explanation','rubric']) assert.ok(!Object.hasOwn(item,key),key);
  assert.ok(!JSON.stringify(student).includes('PRIVATE_MATCH_EXPLANATION'));
  assert.deepEqual(student.items[1].audio,listening.audio); assert.equal(student.items[1].subQuestions[0].answerLines,2);
});
await test('WA-02 content version changes with answers, audio, matching, rubric and response lines', () => {
  const c=client(); c.commitParsedItems(parseExternalAiResponse(JSON.stringify([short,matching,listening])));
  for (const change of [()=>c.S.items[0].acceptedAnswers.push('عاصمة الرياض'),()=>c.S.items[0].answerLines++,()=>c.S.items[1].targets[0].text='لبن',()=>c.S.items[2].audio.ttsText+=' Please listen.',()=>c.S.items[0].rubric=[{id:'r',max:2,label:'شرح'}]]) {
    const before=c.computeContentVersionId(); change(); assert.notEqual(c.computeContentVersionId(),before);
  }
});
await test('WA-02 safe allowlist strips unrelated root/nested properties and rejects non-JSON, prototype keys, cycles and oversized data', () => {
  const q=plan.copyQuestionRecord({...listening,ownerId:'private',subQuestions:[{...short,sessionToken:'private'}],marks:99});
  assert.equal(q.ownerId,undefined); assert.equal(q.subQuestions[0].sessionToken,undefined); assert.equal(q.points,2);
  const cloned=plan.copyQuestionRecord(matching); cloned.items[0].text='changed'; assert.equal(matching.items[0].text,'النحل');
  // Phase one explicitly raised the aggregate authored JSON budget from
  // 1,000,000 to 4 Mi characters. Verify both the former edge and current edge.
  const limit=4*1024*1024;
  for (const n of [1000001,limit]) assert.equal(plan.copyQuestionRecord({passage:'x'.repeat(n)}).passage.length,n);
  assert.throws(()=>plan.copyQuestionRecord({stem:'z',passage:'x'.repeat(limit)}),/question_data_too_large/);
  for (const bad of [{...short,points:Infinity},{...short,rubric:[()=>1]},{...short,audio:JSON.parse('{"__proto__":{"polluted":true}}')},{...short,passage:'x'.repeat(limit+1)}]) {
    assert.throws(()=>plan.copyQuestionRecord(bad)); assert.equal(validateQuestionRecord(bad).valid,false);
  }
  const cycle={...short}; cycle.media=cycle; assert.throws(()=>plan.copyQuestionRecord(cycle));
  assert.equal({}.polluted,undefined);
  assert.equal(validateQuestionItem({...short,marks:3,points:undefined},{},{strict:false}).normalized.points,3);
});
await test('WA-03 numeric key acceptance and grading share decimals, Arabic/Persian fractions and mixed signs', () => {
  const pairs=[['1/2','0.5',.5],['١/٢','۰٫۵',.5],['1 1/2','١ و ١/٢',1.5],['-1 1/2','−١٫٥',-1.5],['-0 1/2','-0.5',-.5],['2/4','1/2',.5],['.25','١/٤',.25],['0','٠',0]];
  for(const [key,response,value] of pairs) {
    const q={id:'numeric',type:'numeric',stem:'اكتب القيمة العددية المطلوبة.',answerKey:key,points:2};
    assert.equal(plan.parseQuestionNumber(key),value); assert.equal(parseMathNumber(key),value);
    assert.equal(validateQuestionRecord(q).valid,true,key); assert.equal(validateQuestionItem(q,{}, {strict:false}).valid,true,key);
    assert.equal(gradeResponse(q,response).earnedPoints,2,`${key} → ${response}`);
  }
});
await test('WA-03 strict numeric grammar rejects malformed inputs; units and tolerances remain explicit', () => {
  for(const bad of ['1/0','1/2/3','3 bananas','3 + 4','Infinity','NaN',[],[1],{}]) assert.equal(plan.parseQuestionNumber(bad),null,String(bad));
  const q={type:'numeric',stem:'اكتب القياس المطلوب.',answerKey:'1/2',points:3,unit:'سم',tolerance:'٠٫٠١'};
  assert.equal(gradeResponse(q,'٠٫٥ سم').earnedPoints,3); assert.equal(gradeResponse(q,'0.51سم').earnedPoints,3);
  assert.equal(gradeResponse(q,'0.52 سم').earnedPoints,0); assert.equal(gradeResponse(q,'0.5').reason,'unit_mismatch');
  assert.equal(gradeResponse(q,'0.5',{requireUnit:false}).earnedPoints,3);
  assert.equal(gradeResponse({...q,unit:''},'0.5 bananas').earnedPoints,0);
  assert.equal(gradeResponse({...q,tolerance:-1},'0.5 سم').status,'invalid_question');
  assert.equal(validateQuestionRecord({...q,tolerance:-1}).valid,false);
});
await test('WA-04 missing-rubric warnings survive import/readiness/client; adding rubric preserves manual grading', () => {
  const essay={id:'essay',type:'essay',stem:'اشرح أثر الماء في حياة النبات.',answerKey:null,points:4,answerLines:6};
  const parsed=parseExternalAiResponse(JSON.stringify([essay]));
  assert.equal(parsed.items.length,1); assert.equal(parsed.issues.length,0); assert.equal(parsed.warnings.length,1);
  assert.ok(parsed.items[0].reviewWarnings.includes('manual_type_without_rubric'));
  const c=client();c.commitParsedItems(parsed); assert.equal(c.S.issues.length,0); assert.equal(c.questionReviewWarnings(c.S.items).length,1);
  const readiness=evaluateAssessmentReadiness(c.S.items);assert.equal(readiness.quality.warningCount,1);
  assert.equal(evaluateAssessmentReadiness(c.S.items,{requireTeacherApproval:true}).exportReady,false);
  c.S.items[0].rubric=[{id:'r1',label:'دور الماء',max:4}];
  const corrected=validateQuestionRecord(json(c.poolPayload(c.S.items)[0]));
  assert.ok(!corrected.warnings.includes('manual_type_without_rubric')); assert.equal(corrected.normalized.rubric[0].max,4);
  assert.equal(c.questionReviewWarnings(c.S.items).length,0);assert.equal(gradeResponse(corrected.normalized,'إجابة الطالب').status,'pending_manual_rubric');
});
await test('Contract answerLines bounds, custom review warnings, Arabic weights and explicit point provenance', () => {
  assert.equal(validateQuestionRecord({...short,points:'٣٫٥'}).normalized.points,3.5);
  assert.equal(validateQuestionItem({...short,points:'٣٫٥'}, {}, {strict:false}).normalized.points,3.5);
  for(const answerLines of [0,25,1.5]) {
    assert.equal(validateQuestionRecord({...short,answerLines}).valid,false);
    assert.equal(evaluateAssessmentReadiness([{...short,answerLines}]).exportReady,false);
  }
  for(const answerLines of [1,24]) assert.equal(validateQuestionRecord({...short,answerLines}).valid,true);
  const prior={...short,reviewWarnings:['source_needs_review'],needsHumanReview:true};
  assert.ok(validateQuestionItem(prior,{}, {strict:false}).normalized.reviewWarnings.includes('source_needs_review'));
  const noPoints=validateQuestionRecord({...short,points:undefined}); assert.equal(noPoints.normalized.pointsExplicit,false);
  assert.equal(validateQuestionRecord(noPoints.normalized).normalized.pointsExplicit,false);
});
await test('Input file provenance survives generation and the authored payload without claiming a verified citation',async()=>{
 const ref={name:'مرجع تجريبي.pdf',type:'pdf',sha256:'a'.repeat(64),selectedPages:{from:2,to:4},selectedPageNumbers:[3],selectedRange:{start:42,end:90},selectionScope:'verbatim_excerpt',extractionReviewed:true,ownerSecret:'MUST_NOT_COPY'};
 const safe=plan.normalizeInputReference(ref);assert.equal(safe.ownerSecret,undefined);assert.equal(safe.attributionStatus,'input_reference_needs_verification');
 const result=await generateWisaaQuestions({}, {sourceText:'تحتاج النباتات إلى الضوء والماء لكي تنمو وتنتج غذاءها.',sourceReference:ref,grade:'الرابع الابتدائي',gradeId:'p4',subject:'العلوم',subjectId:'science',count:1,types:['fill_blank'],typeQuotas:{fill_blank:1},totalPoints:1,sourceMode:'auto',allowBankFallback:false});
 assert.equal(result.source,'source_text_draft');assert.equal(result.questions.length,1);
 const q=result.questions[0];assert.equal(q.sourceReference.name,ref.name);assert.match(q.sourceReference.selectedTextSha256,/^[a-f0-9]{64}$/);assert.equal(q.sourceReference.attributionStatus,'input_reference_needs_verification');
 assert.deepEqual(plan.copyQuestionRecord(q).sourceReference,q.sourceReference);
 const c=client();c.S.items=[q];assert.deepEqual(json(c.poolPayload(c.S.items))[0].sourceReference,q.sourceReference);
});
await test('A terminal arithmetic blank is verified independently; a wrong key is rejected',()=>{
  for(const [stem,key] of [['أكمل 78+170=____',248],['أكمل الفراغ: ٧٨ + ١٧٠ = ____',248],['١٢ × ٥ = ____',60]]) {
    const check=answerKey=>verifyMathItem({type:'fill_blank',stem,answerKey:String(answerKey)});
    assert.equal(check(key).checked,true);assert.deepEqual(check(key).errors,[]);
    assert.ok(check(key+1).errors.includes('wrong_key'));
  }
  assert.equal(verifyMathItem({type:'fill_blank',stem:'أكمل ٧٨ + ____ = ٢٤٨',answerKey:'٢٤٨'}).checked,false);
});
const receipt={date:'2026-12-25',suite:'wisaa-integrity-v10',scope:['WA-01','WA-02','WA-03','WA-04','WA-33'],evidence:'Node module functions and exact current client function bodies in isolated VM; no browser, build, cloud DB or live AI.',passed:results.filter(r=>r.passed).length,total:results.length,results};
await fs.mkdir(path.dirname(receiptPath),{recursive:true});await fs.writeFile(receiptPath,JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify({passed:receipt.passed,total:receipt.total,receiptPath,failures:results.filter(r=>!r.passed)},null,2));
if(receipt.passed!==receipt.total)process.exitCode=1;
