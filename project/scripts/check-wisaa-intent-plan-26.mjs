// Local contract test. Evaluate the actual wizard handlers, with only search
// transport, identity and DOM persistence replaced by deterministic fixtures.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {parse} from 'acorn';
import * as plan from '../cloudflare/published81/wisaa/question-plan.mjs';
import {parseTeacherIntent} from '../cloudflare/published81/wisaa/wisaa-search-engine.mjs';
const src = fs.readFileSync(new URL('../cloudflare/published81/wisaa/create-wizard.js', import.meta.url), 'utf8');
const ast = parse(src,{ecmaVersion:'latest'});
const body = ast.body[0].expression.callee.body.body;
const vars = new Set('STAGES SUBJECTS KINDS WIZ_SUBJ_AR WIZ_GRADE_AR PROMPT_GRADE_MAP PROMPT_SUBJECT_MAP promptIntentSequence AR'.split(' '));
const fns = new Set('fresh ar nQuestions round2 normalizeArDigits normWizardPromptAr parseArWordNumWiz enrichWizardIntent applyGradeIdToState unitsFor resolvePromptUnitScope applyPromptIntent termLabel stageObj gradeId gradeLabel subjectObj subjectLabel kindObj examKindTitle defaultTitle groupsOf countOf activeTypes total applyAutoQuestionPlan questionPlanFor weightedTotalPoints weightOf distributeHalfStepPoints distributeTotalPoints'.split(' '));
const ctx = vm.createContext({
  newDocumentId:()=> 'synthetic', DATA:{units:[],tracks:[]}, QUESTION_PLAN:plan, isNonSchoolTrack:()=>false,
  save(){}, renderChrome(){},
  fetch: async url => ({ok:true,json:async()=>({intent:parseTeacherIntent(new URL(url,'https://test.invalid').searchParams.get('q'))})}),
});
for (const node of body) {
  if (node.type === 'VariableDeclaration') for (const d of node.declarations) {
    if (vars.delete(d.id.name)) vm.runInContext('var '+src.slice(d.start,d.end)+';',ctx);
  }
  if (node.type === 'FunctionDeclaration' && fns.delete(node.id.name)) vm.runInContext(src.slice(node.start,node.end),ctx);
}
assert.deepEqual([...vars,...fns],[]);
const send = q=>ctx.applyPromptIntent('اختبار نهائي رياضيات سادس ف١ '+q,null,null);
let verified=0;
for (const digits of ['0123456789','٠١٢٣٤٥٦٧٨٩','۰۱۲۳۴۵۶۷۸۹']) for (const fresh of [true,false]) {
  ctx.S=ctx.fresh();
  for (let n=60;n>=1;n--) {
    if (fresh) ctx.S=ctx.fresh();
    const num=String(n).replace(/[0-9]/g, c=>digits[c]);
    await send('من '+num+' سؤال كل سؤال بدرجتين');
    const p=ctx.questionPlanFor();
    assert.equal(p.ok,true,JSON.stringify(p));
    assert.equal(ctx.total(),n);assert.equal(p.requestedCount,n);
    assert.equal(ctx.S.print.total,2*n);assert.equal(p.totalPoints,2*n);
    assert.equal(Object.values(p.typeQuotas).reduce((a,b)=>a+b),n);
    assert.ok(p.pointSlots.every(x=>x===2));verified++;
  }
}
for (const request of ['٠ سؤال','-٥ أسئلة','٦١ سؤال','٥ أسئلة -٢ درجات','٥ أسئلة ٠ درجة','٥ أسئلة من ١٠٠١ درجة','٥ أسئلة من ٣٫١٢٣ درجة','٥٫٥ سؤال','٥ أسئلة و٧ أسئلة','٥ أسئلة كل سؤال بدرجتين من ١٢ درجة','١٠ أسئلة ٥ درجات ٦ درجات','٥ نماذج من ٥ أسئلة','٦ أسئلة ٤ صح وخطأ و٣ اختيار متعدد']) {
  await send(request);
  assert.ok(ctx.S.promptConflict,request);assert.equal(ctx.questionPlanFor().ok,false,request);
}
for (const [text,n,points,forms] of [
  ['٥ أسئلة كل سؤال بدرجتين',5,10,1],['٥ أسئلة كل سؤال بدرجتين و نص',5,12.5,1],['خمسة أسئلة من عشر درجات',5,10,1],['٥ أسئلة ١٫٢٥ درجة لكل سؤال',5,6.25,1],
  ['٣ نماذج من ٦ أسئلة',6,6,3],['٥ أسئلة، نموذج أ وب',5,5,2],['١٠ اختيار من متعدد و٥ صح وخطأ',15,15,1],
  ['٥ أسئلة كل سؤال بنصف درجة',5,2.5,1],['١٥ سؤالاً، كل سؤال عليه ٣ درجات',15,45,1],
]) {
  await send(text);
  assert.equal(ctx.S.promptConflict,null,text);assert.equal(ctx.total(),n,text);
  assert.equal(ctx.S.print.total,points,text);assert.equal(ctx.S.print.forms,forms,text);
  assert.ok(ctx.distributeHalfStepPoints(Array(n),points).every(v=>v===points/n),text);
}
assert.equal(plan.buildQuestionPlan({count:4,types:plan.DIRECT_GENERATION_TYPES}).ok,false);
console.log(JSON.stringify({ok:true,verified,conflicts:13,extraCases:9,environment:'isolated VM + production parser'}));
