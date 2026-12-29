#!/usr/bin/env node
// Actual NL edit + actual wizard handlers/storage/projections + actual OOXML builder.
// No browser, hosted API, paid provider, native Word, or pedagogical-equivalence claim.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash, webcrypto} from 'node:crypto';
import {parse} from 'acorn';
import * as questionPlan from '../cloudflare/published81/wisaa/question-plan.mjs';
import {applyNaturalLanguageEdit} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {buildExamSheetDocx, buildExamKeyDocx, extractDocxXmlEntries} from '../cloudflare/published81/wisaa/docx-export.mjs';

const project = path.resolve(import.meta.dirname, '..');
const output = path.resolve(process.argv[2] || path.join(project, '../../phase1-implementation-evidence/independent-forms'));
const sourcePath = path.join(project, 'cloudflare/published81/wisaa/create-wizard.js');
const source = await fs.readFile(sourcePath, 'utf8');
const declarations = new Map();
let assignmentClick;
function walk(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'FunctionDeclaration' && !declarations.has(node.id.name)) declarations.set(node.id.name, source.slice(node.start, node.end));
  if (node.type === 'CallExpression' && node.callee?.name === 'h' && node.arguments[1]?.type === 'ObjectExpression') {
    const properties = node.arguments[1].properties;
    if (properties.find(p => p.key?.name === 'id')?.value?.value === 'cw-x-assess') {
      const handler = properties.find(p => p.key?.name === 'onclick')?.value;
      if (handler) assignmentClick = source.slice(handler.start, handler.end);
    }
  }
  for (const value of Object.values(node)) if (Array.isArray(value)) value.forEach(walk); else if (value && typeof value === 'object') walk(value);
}
walk(parse(source, {ecmaVersion: 'latest'}));
assert(assignmentClick, 'actual assignment button handler found');
const restoreStart = source.indexOf('try {\nvar stored = JSON.parse(sessionStorage.getItem(STORE)');
const restoreEnd = source.indexOf('\nvar guestDraftOffer = null;', restoreStart);
assert(restoreStart > 0 && restoreEnd > restoreStart);
const restoreCode = source.slice(restoreStart, restoreEnd);
const clone = value => JSON.parse(JSON.stringify(value));
const hash = value => createHash('sha256').update(value).digest('hex');
const checks = [], artifacts = [];
import {createCanvas} from '@napi-rs/canvas';
const canvas=createCanvas(50,30),context=canvas.getContext('2d');
context.fillStyle='#07898f';context.fillRect(3,3,44,24);
const png=canvas.toDataURL('image/png');
function question(id, stem, difficulty, texts, correct, points) {
  const options = texts.map((text, i) => ({id: `${id}-o${i + 1}`, text}));
  return {id, type: 'mcq', stem, difficulty, options, answerKey: options[correct].id, correctIndex: correct, correctOptionId: options[correct].id, points, pointsExplicit: true, skillId: 'synthetic-language-skill', version: '1.0'};
}
const primary = [
  question('a-one', 'ما ضد كلمة مرتفع؟', 'easy', ['منخفض', 'واسع', 'مضيء', 'سريع'], 0, 1),
  question('a-two', 'أي الجمل تبدأ بفعل؟', 'hard', ['الحقل أخضر', 'الصديق أمين', 'نجح الطالب', 'الماء بارد'], 2, 2),
];
const candidates = [
  question('b-animal', 'أي الكلمات اسم حيوان؟', 'easy', ['نافذة', 'كرسي', 'هواء', 'أسد'], 3, 1),
  question('b-call', 'اختر العبارة التي تتضمن نداء.', 'hard', ['السماء صافية', 'يا خالد انتبه', 'هل حضرت اليوم', 'لا تهمل واجبك'], 1, 2),
];
candidates[0].options[0].media = {type: 'image', src: png, alt: 'رمز توضيحي اصطناعي', caption: '', maxW: 50, maxH: 30};
const storage = map => ({getItem: key => map.get(key) || null, setItem: (key, value) => map.set(key, String(value)), removeItem: key => map.delete(key)});
function node(props = {}) {
  return {...props, children: [], textContent: '', isConnected: true, hidden: false,
    classList: {toggle() {}, add() {}, remove() {}},
    appendChild(child) {this.children.push(child); return child;}, remove() {}, focus() {}};
}
function fixture(shared = {session: new Map(), local: new Map()}) {
  const nodes = new Map(), calls = [], statuses = [];
  for (const id of ['cw-print-preview', 'cw-form-tabs', 'cw-forms-msg', 'cw-export-status']) nodes.set(id, node({id}));
  // Keep the isolated wizard state in sync with its real empty initial logo.
  const c = vm.createContext({console,TextEncoder,tempLogo:"",me:{teacherId:'synthetic-teacher',scopeId:'school'},selectedSchool:()=> 'school', Date, JSON, Math, Number, String, Object, Array, Boolean, Set, Map, Promise, crypto: webcrypto,
    QUESTION_PLAN: questionPlan, FORM_LETTERS: ['أ', 'ب', 'ج', 'د'], CHECKS: ['key', 'numbers', 'language', 'scope'],
    MAP_TYPES: ['matching','word_image_match','image_labeling','classification'], SEQ_TYPES: ['word_order','sentence_order','image_sequence'],
    draftOwner: 'synthetic-teacher:school', draftOperationSequence: 0, STORE: 'synthetic-forms', UNDO_STORE: 'synthetic-undo',
    sessionStorage: storage(shared.session), localStorage: storage(shared.local),
    portablePrintFont: 'naskh', printFormSeed: 20261202, formsCache: {sig:'',data:null}, nlUndoStack: [], swappedExcludeIds: [], inlineReplaceSlotIdx: -1, inlineReplaceReason: '',
    science34: false, signedIn: true, draftPersistence: {}, storageNote: '', lastSaveOk: false, previewToken: 0,
    statusEl: node(), cmdInp: node(), clarifyBox: node(), app: {prepend() {}}, window: {},
    $: id => nodes.get(id) || null, h: (_tag, props = {}, ...children) => Object.assign(node(props), {children}),
    ar: value => String(value), icon: () => ({}), weightOf: () => 1,
    sourceContextMismatch: () => false, parseSingleReplaceIndex: () => -1, normWizardPromptAr: value => String(value),
    defaultTitle: () => 'اختبار اصطناعي لدورة حفظ النماذج', gradeId: () => 'p3', gradeLabel: () => 'الثالث',
    subjectLabel: () => 'اللغة العربية', examLanguage: () => 'ar', currentTerm: () => 1,
    sourceContext: null, assertBlueprintReviewed() {}, updateSavePill() {}, paintSaved() {}, paintSave() {},
    parseDurationMinutes: () => 45, hasUnresolvedBankKeys: () => false,
    fitPrintPreview() {}, omrStats: () => ({eligible:false}),
    P: {prepareWordMedia: async sheets => clone(sheets)},
  });
  const names = [
    'mixedBankScopeAR5', 'mixedBankItemAR5', 'mixedBankDraftAR5', 'visualChoiceIssue32',
    'fresh','verifiedAssignmentReceipt','newDocumentId','copyQuestionData','round2','fnv1aHex','includedItems','examDifficulty','examDifficultyMix',
    'copyAuthoredQuestion','formQuestionRecords','prepareAuthoredForms','authoredFormsBaseSignature','authoredFormsCurrent','authoredFormsReviewSnapshot','authoredFormsForSave','useShuffledFormsInstead','extractItemsFromNlDraft',
    'assessmentScopeSnapshot','computeContentVersionId','draftCommitFingerprint','captureDraftState','beginDraftOperation','draftOperationCurrent','checkDraftOperation','newDraftOperationId',
    'reviewContextTokens','reviewInvalidationMessage','onContentMutated','oldScopeItem28','oldScope28','curriculumCheckNeeded','curriculumCaution','deliveryTitle','questionReviewCurrent','requireQuestionReview',
    'undoBelongsToCurrentDraft','saveUndoStack','pushUndoSnapshot','performUndo','clearDraftHistory',
    'restoredPrintSettings','save','runNlCommand','ensureForms','formSheets','refreshPreview',
    'hasExplicitPoints','hasAuthoredPoints','distributeHalfStepPoints','distributeTotalPoints','actualQuestionPoints','resolvedItemPoints','nestedPointsConflict','pointsConflictInfo','assertPointsConsistent','poolPayload',
    'questionMediaIssues','sanitizeSheetForPrint','hasRegisteredSourceQuestions','createDocxBody',
  ];
  for (const name of names) { assert(declarations.has(name), `actual source function ${name}`); vm.runInContext(declarations.get(name), c, {filename:sourcePath}); }
  vm.runInContext(`globalThis.assignmentClick = (${assignmentClick});`, c, {filename:sourcePath});
  c.showInlineStatus = (_el, message) => statuses.push(message);
  c.showProviderRecovery = (_el, message) => statuses.push(message);
  c.setStatus = message => statuses.push(message);
  c.rerender = () => c.save(); c.touch = () => c.save();
  c.runBtn = (_button, fn) => {c.assignmentPromise = fn(); return c.assignmentPromise;};
  c.sheetBase = () => ({title:c.S.title, modelId:c.S.documentId, contentVersionId:c.computeContentVersionId(), language:'ar', gradeLabel:'الثالث', subjectLabel:'اللغة العربية'});
  // Explicit alternative font only for structural OOXML fixture, never a product default change.
  c.printOpts = () => ({font:'naskh',header:'simple',digits:'en',color:'bw',total:c.S.print.total,gradeTable:false,studentInfo:false});
  c.P.render = () => {c.renderCalls = (c.renderCalls || 0) + 1; return node();};
  c.P.renderInPlaceKey = c.P.render;
  c.S = c.fresh();
  Object.assign(c.S, {kind:'test',stage:'primary',grade:3,subject:'arabic',term:1,edition:'1447',title:'نموذجان اصطناعيان',items:clone(primary),storageOwner:c.draftOwner});
  c.S.print.total = 3;
  c.api = async (url, body) => {
    calls.push({url,body:clone(body)});
    if (url.endsWith('/nl-edit')) {
      const result = await applyNaturalLanguageEdit(body.draft, body.command, {candidatePool:clone(candidates), seed:20261226});
      return {ok:result.ok,status:result.ok?200:422,data:result,message:result.messageAr};
    }
    if (url.endsWith('/multi-form')) return {ok:true,data:{formCount:body.formCount,forms:Array.from({length:body.formCount},(_,i)=>({formCode:['أ','ب','ج','د'][i],items:body.questionPool.map(q=>({...q,questionId:q.id}))}))}};
    if (url.endsWith('/assessments')) return {ok:true,status:200,data:{assessment:{shareCode:'ABCD2345',ownerId:'synthetic-teacher',scopeId:'school',status:'assigned',hasGaps:false,formCount:body.formCount,questionCount:body.questions.length,totalPoints:body.totalPoints,title:body.title,forms:body.authoredForms || [{formCode:'أ'}]}}};
    throw new Error(`Unexpected fixture call: ${url}`);
  };
  return {c,calls,statuses,nodes,shared};
}
function approve(c) {
  c.S.reviewContentVersion = c.computeContentVersionId(true);
  c.S.reviewContextTokens = c.reviewContextTokens();
  c.S.checks = {0:true,1:true,2:true,3:true};
}
async function generatedFixture() {
  const f = fixture(); await f.c.runNlCommand('نموذج ب مختلف');
  assert(f.c.S.authoredForms, f.statuses.join('\n'));
  return f;
}
async function check(name, fn) {
  try { const facts = await fn(); checks.push({name,passed:true,...(facts?{facts}:{})}); }
  catch (error) { checks.push({name,passed:false,error:String(error.stack || error)}); }
}

await check('Actual Arabic NL result retains B IDs, answer keys, levels, points and option media', async () => {
  const f = await generatedFixture(), data = await f.c.ensureForms(), sheets = f.c.formSheets(data);
  assert.equal(f.calls.length,1); assert.equal(data.authored,true); assert.equal(data.forms[1].kind,'independent_variant');
  assert.deepEqual(clone(sheets[1].items.map(q=>[q.id,q.answerKey,q.difficulty,q.points])),candidates.map(q=>[q.id,q.answerKey,q.difficulty,q.points]));
  assert.equal(sheets[1].items[0].options[0].media.src,png); assert.equal(data.humanEquivalenceVerified,false);
  assert.notEqual(sheets[1].items[0].id,sheets[0].items[0].id);
  return {nlCalls:1,multiFormCalls:0,formCount:2,independentQuestionIds:sheets[1].items.map(q=>q.id),humanEquivalenceVerified:false};
});
await check('Forms questions take priority over stale root sections in returned NL drafts', () => {
  const f=fixture(), updated={...primary[0],stem:'محتوى النموذج أ بعد التعديل'};
  const records=f.c.extractItemsFromNlDraft({sections:[{items:primary}],forms:[{questions:[updated]}]});
  assert.equal(records[0].stem,updated.stem);
});
await check('Actual local save and actual account restoration retain all authored questions', async () => {
  const f=await generatedFixture(); f.c.save(); const expected=clone(f.c.S.authoredForms);
  assert.deepEqual(JSON.parse(f.shared.session.get('synthetic-forms')).authoredForms,expected);
  assert.deepEqual(JSON.parse(f.shared.local.get('synthetic-forms')).authoredForms,expected);
  for(const durable of [false,true]) {
    const shared={session:durable?new Map():new Map(f.shared.session),local:new Map(f.shared.local)}, restored=fixture(shared);
    vm.runInContext(restoreCode,restored.c,{filename:sourcePath});
    assert.deepEqual(clone(restored.c.S.authoredForms),expected);
    const sheets=restored.c.formSheets(await restored.c.ensureForms());
    assert.equal(sheets[1].items[1].answerKey,candidates[1].answerKey); assert.equal(restored.calls.length,0);
  }
});
await check('Actual assignment button sends authoredForms and A once with matching identities', async () => {
  const f=await generatedFixture(); approve(f.c);
  f.c.assignmentClick({currentTarget:node()}); await f.c.assignmentPromise;
  const request=f.calls.find(c=>c.url.endsWith('/assessments')).body;
  assert.equal(f.c.S.saved?.shareCode,'ABCD2345',f.statuses.join(' / '));
  assert.equal(request.expectedScopeId,'school');assert.equal(request.expectedOwnerId,'synthetic-teacher');
  assert.equal(request.formCount,2); assert.equal(request.teacherApproved,true);
  assert.deepEqual(request.questions.map(questionPlan.copyQuestionRecord),request.authoredForms[0].questions.map(questionPlan.copyQuestionRecord));
  for(const q of request.authoredForms[0].questions) assert.deepEqual(q.optionIds,q.options.map(option=>option.id));
  assert.equal(request.authoredForms[1].questions[1].id,candidates[1].id);
  assert.equal(request.authoredForms[1].questions[1].answerKey,candidates[1].answerKey);
  assert.equal(request.authoredForms[1].humanEquivalenceVerified,false);
  return {boundary:'Actual UI handler to captured API payload; D1 acceptance is covered by independent reviewer tests.'};
});
await check('Assignment receipt requires a live share and complete matching scope, forms, count and points', () => {
  const {c}=fixture();
  const a={ownerId:'synthetic-teacher',scopeId:'school',status:'assigned',hasGaps:false,shareCode:'ABCD2345',formCount:1,questionCount:1,forms:[{formCode:'أ'}],totalPoints:3};
  const receipt=changes=>c.verifiedAssignmentReceipt({assessment:{...a,...changes}},{formCount:1,questions:[{}],totalPoints:3},c.me);
  assert.equal(receipt({}).shareCode,a.shareCode);
  for(const change of [{shareCode:''},{scopeId:'other'},{ownerId:'x'},{status:'draft'},{hasGaps:true},{formCount:2},{questionCount:0},{forms:[]},{totalPoints:2},{expiresAt:1},{revokedAt:2},{shareActive:false}]) assert.throws(()=>receipt(change),/نتأكد/);
});
await check('Student and teacher Word projections use B actual content after restoration', async () => {
  const f=await generatedFixture(); f.c.save(); const restored=fixture(f.shared);
  vm.runInContext(restoreCode,restored.c,{filename:sourcePath}); approve(restored.c);
  const sheets=restored.c.formSheets(await restored.c.ensureForms());
  const student=await restored.c.createDocxBody(sheets,false), teacher=await restored.c.createDocxBody(sheets,true);
  assert.equal(student.sheets[1].items[0].id,candidates[0].id); assert.equal(student.sheets[1].items[0].answerKey,undefined);
  assert.equal(teacher.sheets[1].items[0].answerKey,candidates[0].answerKey); assert.equal(teacher.sheets[1].items[1].difficulty,'hard');
  const make=(body,key)=> (key?buildExamKeyDocx:buildExamSheetDocx)({title:body.title,modelId:body.modelId,forms:body.sheets.map(s=>({label:s.formLabel,questions:s.items})),opts:body.opts});
  await fs.mkdir(output,{recursive:true});
  for(const [name,body,key] of [['Independent-Forms-Student.docx',student,false],['Independent-Forms-Key.docx',teacher,true]]) {
    const bytes=make(body,key), xml=extractDocxXmlEntries(bytes)['word/document.xml'];
    for(const q of [...primary,...candidates]) {
      const expected=key?q.options.find(option=>option.id===q.answerKey).text:q.stem;
      assert(xml.includes(expected),`${name}: ${q.id}: ${expected}`);
    }
    await fs.writeFile(path.join(output,name),bytes); artifacts.push({name,bytes:bytes.length,sha256:hash(bytes)});
  }
  await fs.writeFile(path.join(output,'authored-forms-word-payload.json'),JSON.stringify({student,teacher},null,2)+'\n');
  return {forms:2,questionsPerForm:2,output:'Actual OOXML generation; no native Word rendering or visual-layout claim.'};
});
await check('Changing only B invalidates content review and an in-flight draft fingerprint', async () => {
  const f=await generatedFixture(); approve(f.c); const ticket=f.c.captureDraftState(), previous=f.c.computeContentVersionId(true);
  f.c.S.authoredForms.forms[1].questions[0].stem+=' بعد تحرير المعلم';
  assert.notEqual(f.c.computeContentVersionId(true),previous); assert.equal(f.c.questionReviewCurrent(),false); assert.equal(f.c.draftOperationCurrent(ticket),false);
  assert.equal(f.c.authoredFormsCurrent(),true,'A binding still current; B content needs a new review');
});
await check('A changes, exclusions, scope, account and document changes cannot silently replace B', async () => {
  const changes={
    stem:c=>{c.S.items[0].stem+=' تغيّر';},key:c=>{c.S.items[0].answerKey=c.S.items[0].options[1].id;},
    difficulty:c=>{c.S.items[0].difficulty='hard';},marks:c=>{c.S.print.total=4;},
    exclusion:c=>{c.S.print.exclude[c.S.items[0].id]=true;},subject:c=>{c.S.subject='science';},
    edition:c=>{c.S.edition='1448';},source:c=>{c.S.sourceText='مقطع اصطناعي آخر';},
    account:c=>{c.draftOwner='other-teacher:school';},document:c=>{c.S.documentId='another-document';},
  };
  for(const [name,change] of Object.entries(changes)) {
    const f=await generatedFixture(); change(f.c); const calls=f.calls.length;
    await assert.rejects(f.c.ensureForms(),/تغيّرت أسئلة أ|النموذج أ المحفوظ/,name); assert.equal(f.calls.length,calls,name);
  }
  return {variants:Object.keys(changes),silentMultiFormFallbacks:0};
});
await check('Late NL response cannot overwrite an edited B', async () => {
  const f=await generatedFixture(); let finish;
  const returned={sections:[{items:clone(f.c.S.items)}],forms:clone(f.c.S.authoredForms.forms),totalPoints:3};
  f.c.api=()=>new Promise(resolve=>{finish=resolve;});
  const pending=f.c.runNlCommand('أعد التوزيع على ٣');
  f.c.S.authoredForms.forms[1].questions[1].stem='تحرير أحدث داخل ب'; const current=JSON.stringify(f.c.S);
  finish({ok:true,data:{draft:returned}}); await pending;
  assert.equal(JSON.stringify(f.c.S),current); assert(f.statuses.some(s=>s.includes('لم نطبّق النتيجة القديمة')));
});
await check('Explicit switch uses shuffled route and undo restores independent B intact', async () => {
  const f=await generatedFixture(), expected=clone(f.c.S.authoredForms);
  f.c.useShuffledFormsInstead(); assert.equal(f.c.S.authoredForms,null); await f.c.ensureForms();
  assert.equal(f.calls.filter(c=>c.url.endsWith('/multi-form')).length,1);
  assert.equal(f.c.performUndo(),true); assert.deepEqual(clone(f.c.S.authoredForms),expected);
  const data=await f.c.ensureForms(); assert.equal(data.authored,true); assert.equal(data.forms[1].items[0].questionId,candidates[0].id);
});
await check('Malformed B payloads are rejected atomically without replacing the old draft', async () => {
  const bad={
    missing_question:forms=>{forms[1].questions.pop();},total:forms=>{forms[1].questions[0].points=20;},
    duplicate_id:forms=>{forms[1].questions[1].id=forms[1].questions[0].id;},
    reused_primary:forms=>{forms[1].questions[0].id=forms[0].questions[0].id;},
    too_many:forms=>{while(forms.length<5)forms.push(clone(forms[1]));},
  };
  for(const [name,mutate] of Object.entries(bad)) {
    const f=fixture(), forms=[{formCode:'أ',kind:'primary',questions:clone(primary)},{formCode:'ب',kind:'independent_variant',questions:clone(candidates)}]; mutate(forms);
    f.c.api=async()=>({ok:true,data:{draft:{totalPoints:3,forms}}}); const old=JSON.stringify(f.c.S);
    await f.c.runNlCommand('نموذج ب مختلف'); assert.equal(JSON.stringify(f.c.S),old,name); assert.equal(f.c.nlUndoStack.length,0,name);
  }
  return {variants:Object.keys(bad)};
});
await check('Selecting fewer forms preserves B, and requesting absent forms fails explicitly', async () => {
  const f=await generatedFixture(), expected=clone(f.c.S.authoredForms);
  f.c.S.print.forms=3; await assert.rejects(f.c.ensureForms(),/أنشئ النموذج الإضافي/);
  f.c.S.print.forms=1; assert.equal(await f.c.ensureForms(),null); assert.equal(f.c.authoredFormsForSave(),null);
  assert.deepEqual(clone(f.c.S.authoredForms),expected); f.c.S.print.forms=2; assert.equal((await f.c.ensureForms()).authored,true);
});
await check('Later shuffled C keeps existing independent B and its keys', async () => {
  const f=await generatedFixture(), b=clone(f.c.S.authoredForms.forms[1]);
  await f.c.runNlCommand('سو نسخة بترتيب مختلف');
  assert.equal(f.c.S.authoredForms.forms.length,3,f.statuses.join('\n')); assert.deepEqual(clone(f.c.S.authoredForms.forms[1]),b);
  assert.equal(f.c.S.authoredForms.forms[2].kind,'shuffled_copy');
  const sheets=f.c.formSheets(await f.c.ensureForms());
  assert.deepEqual(sheets[2].items.map(q=>q.id).sort(),primary.map(q=>q.id).sort());
  for(const q of sheets[2].items) assert.equal(q.correctOptionId,primary.find(p=>p.id===q.id).correctOptionId);
  assert.equal(f.calls.filter(c=>c.url.endsWith('/multi-form')).length,0);
});
await check('B source evidence remains a reference and never becomes an automatic expert approval', async () => {
  const f=await generatedFixture(), proof={schema:'wisaa.source-evidence.v1',status:'unverified',sourceId:'synthetic-source-only',quote:'مقتطف اصطناعي',humanExpertVerified:false};
  f.c.S.authoredForms.forms[1].questions[0].sourceEvidence=proof; f.c.save();
  const restored=fixture(f.shared); vm.runInContext(restoreCode,restored.c,{filename:sourcePath});
  const forms=restored.c.authoredFormsForSave(); assert.deepEqual(clone(forms[1].questions[0].sourceEvidence),proof);
  assert.equal(forms[1].humanEquivalenceVerified,false); assert.equal(forms[1].questions[0].sourceEvidence.status,'unverified');
});
await check('A stale multi-form preview displays an error instead of rendering A as successful output', async () => {
  const f=await generatedFixture(); f.c.S.items[0].stem+=' تغيير لاحق';
  await f.c.refreshPreview();
  assert.equal(f.c.renderCalls || 0,0); assert(f.nodes.get('cw-forms-msg').textContent.includes('تغيّرت أسئلة أ'));
  assert.equal(f.nodes.get('cw-form-tabs').hidden,true);
});

const after=await fs.readFile(sourcePath,'utf8');
const report={schema:'wisaa.phase1.independent-forms.v1',finishedAtUtc:new Date().toISOString(),source:sourcePath,sourceSha256:hash(source),sourceUnchanged:source===after,
  passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,artifacts,
  evidenceClass:'Synthetic authored questions through actual workflow NL code, actual wizard handlers, actual local save/restoration code, and actual DOCX builders. API transport/storage/renderer environment is synthetic; D1 acceptance is a separate independent-gate test.',
  limits:['No pedagogical or psychometric equivalence calibration.','No browser layout, native Microsoft Word, exact Sakkal typography, hosted deployment, real curriculum or SME approval claim.']};
await fs.mkdir(output,{recursive:true}); await fs.writeFile(path.join(output,'independent-forms-results.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:report.passed,failed:report.failed,sourceUnchanged:report.sourceUnchanged,output},null,2));
if(report.failed || !report.sourceUnchanged)process.exitCode=1;
