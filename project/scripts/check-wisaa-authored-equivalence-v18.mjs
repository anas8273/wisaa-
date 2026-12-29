// Local worker + ephemeral D1. All selection counts refer to authored
// metadata, never to item calibration, human approval or official alignment.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {basename, join, resolve} from 'node:path';
import {Miniflare} from 'miniflare';
import {OFFLOADED_BANK_INDEX as index} from '../cloudflare/published81/wisaa/catalog-pack-index.mjs';
import {collectCatalogBankResultAsync} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {compareExamVariants as legacy} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {applyNaturalLanguageEdit as edit, compareExamVariants as review} from '../cloudflare/published81/wisaa/authored-equivalence.mjs';
import {createSavedAssessment, getAssessmentByShareCode} from '../cloudflare/published81/wisaa/wisaa-assessments.mjs';
import {wisaaPlatformStatements,wisaaCompleteStatements,wisaaLifecycleStatements,wisaaCurrentStatements} from './generate-review81-schema.mjs';

const origin = 'https://wisaa.test', root = resolve(import.meta.dirname, '..', 'dist/public-draft');
const assets = async request => {
  const name = basename(new URL(request.url).pathname);
  if (!/^[\w.-]+\.json$/.test(name)) return new Response('', {status:404});
  return new Response(await readFile(join(root, 'assets/__wisaa_private/bank/v8-1447h', name)), {headers:{'content-type':'application/json'}});
};
const env = {ASSETS:{fetch:assets}};
const command = 'أنشئ نموذج ب مختلف';
const independent = questions => ({kind:'independent_variant', formCode:'ب', questions});
const check = (a,b,scope) => review(a, independent(b), scope);
const question = (id,stem,options,answerKey,lessonId,bloom) => ({
  id,stem,options:options.map((text,i)=>({text,id:'o'+i})),answerKey:'o'+answerKey,
  skillId:'vocabulary',difficulty:'easy',type:'mcq',points:1,lessonId,bloom,
});
const a = [
  question('a1','ما ضد كلمة مرتفع؟',['منخفض','مضيء','منير','نافذ'],0,'opposites','remember'),
  question('a2','ابتسم الطفل فرحًا. ما معنى فرحًا؟',['حزينًا','سعيدًا','صامتًا','خائفًا'],1,'synonyms','understand'),
];
const b = [
  question('b1','اختر عكس بطيء.',['مريح','شاق','سريع','كبير'],2,'opposites','remember'),
  question('b2','عاد سالم مسرورًا. اختر كلمة تحمل معنى مسرورًا.',['حائرًا','غاضبًا','نادمًا','مبتهجًا'],3,'synonyms','understand'),
];
const candidatePool = [...b].reverse();
const body = {command,draft:{questions:a},opts:{candidatePool}};
const changes = (k,v,qs=b) => [{...qs[0],[k]:v},qs[1]];
const stats = {catalogPairs:0,legacyAccepted:0,strictDeclaredPairs:0,generatedFull:0,generatedAtLeastFive:0,declaredPairsByLength:{},verifiedByHuman:false};
const mf = new Miniflare({modules:true,scriptPath:join(root,'worker.js'),compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],
  cf:false,telemetry:{enabled:false},d1Databases:{DB:'authored-v18'},d1Persist:false,bindings:{CLASSROOM_ORIGIN:origin},
  outboundService:async()=>new Response('blocked',{status:503}),serviceBindings:{ASSETS:assets}});
async function post(data,path='nl-edit',expected=200) {
  const response = await mf.dispatchFetch(origin+'/api/wisaa/content/'+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(data)});
  const result = await response.json();
  assert.equal(response.status,expected,JSON.stringify(result).slice(0,400));
  return result;
}
try {
  const snapshot = structuredClone(body);
  assert.equal(legacy(a,candidatePool).equivalent,true);
  const mismatch = await post({formA:a,formB:independent(candidatePool)},'compare-variants');
  assert.equal(mismatch.equivalent,false);
  assert.equal(mismatch.mismatchedSlots.length,2);
  assert.match(mismatch.equivalenceScopeAr,/الدرس.*بلوم/);
  for (const [k,v] of [['lessonId','wrong'],['difficulty','hard'],['bloom','apply'],['bloomLevel','apply'],['lessonId',null],['bloom',null],['bloom','invented'],['difficulty',null],['points',2],['unitId','unmatched'],['skillId','wrong'],['stem',a[0].stem],['id',a[0].id]]) {
    assert.equal(check(a,changes(k,v)).equivalent,false,k+'='+v);
  }
  const result = await post(body);
  assert.equal(result.comparison.equivalent,true);
  assert.deepEqual(result.draft.forms[1].questions.map(q=>[q.id,q.answerKey,q.lessonId,q.bloom]),b.map(q=>[q.id,q.answerKey,q.lessonId,q.bloom]));
  assert.equal(result.comparison.statisticalEquivalenceClaim,false);
  assert.equal(result.comparison.humanEquivalenceVerified,false);
  assert.deepEqual(body,snapshot);
  const partial = await post({...body,opts:{candidatePool:changes('bloom',null)}});
  assert.equal(partial.comparison.equivalent,false);
  assert.match(partial.messageAr,/تنقص بيانات بلوم/);
  assert.equal(partial.draft.forms[1].equivalenceBasis,'teacher_authored_unverified');
  const missing = await post({...body,opts:{candidatePool:b.slice(1)}},'nl-edit',422);
  assert.equal(missing.error,'insufficient_distinct_items');
  assert.deepEqual(missing.draft,body.draft);
  const locked = await post({...body,draft:{questions:a,sourceText:'مرجع مقيد'}},'nl-edit',422);
  assert.equal(locked.error,'source_bound_variant');
  const cross = await post({...body,draft:{questions:a,semester:2},opts:{candidatePool:changes('semester',1)}},'nl-edit',422);
  assert.equal(cross.error,'insufficient_distinct_items');
  const mixed = await post({...body,draft:{questions:changes('semester',2,a)},opts:{candidatePool:changes('semester',1)}},'nl-edit',422);
  assert.equal(mixed.error,'independent_scope_mismatch');
  const shuffle = await post({...body,command:'أنشئ نسخة خلط'});
  assert.equal(shuffle.form.kind,'shuffled_copy');
  assert.deepEqual(shuffle.form.questions.map(q=>q.id).sort(),['a1','a2']);
  for (const [gradeId,semester,subjectId] of [['s2',2,'physics'],['s3',1,'physics'],['s3',1,'biology'],['s3',2,'biology'],['s2',2,'biology'],['s3',2,'digital']]) {
    const scoped = await post({...body,draft:{questions:a,gradeId,semester,subjectId}});
    assert.equal(scoped.comparison.equivalent,false);
    assert.equal(scoped.comparison.curriculumReview,true);
    assert.match(scoped.messageAr,/توزيع دروس المقرر/);
  }

  const db = await mf.getD1Database('DB');
  for(const group of [wisaaPlatformStatements,wisaaCompleteStatements,wisaaLifecycleStatements,wisaaCurrentStatements])
    for(const sql of await group()) await db.prepare(sql).run();
  const owner = {scopeId:'teacher:test',teacherId:'test',role:'teacher'};
  const stored = await createSavedAssessment(db,owner,{title:'اختبار تكافؤ مؤلف',formCount:2,status:'assigned',teacherApproved:true,
    questions:a,policy:{sessionMode:'practice',allowSessionlessPractice:true,durationMinutes:0},
    authoredForms:[{questions:a,kind:'primary',formCode:'أ'},{...independent(candidatePool),sections:[{questions:b}],declaredBlueprintMatched:true,humanEquivalenceVerified:true}]});
  const saved = JSON.parse((await db.prepare('SELECT forms_json FROM wisaa_saved_assessments WHERE id=?').bind(stored.id).first()).forms_json).forms;
  assert.equal(saved[1].declaredBlueprintMatched,false);
  assert.equal(saved[1].humanEquivalenceVerified,false);
  assert.match(saved[1].equivalenceNoteAr,/الدرس.*بلوم/);
  const student = await getAssessmentByShareCode(db,stored.shareCode,{formCode:'FORM-ب'});
  assert.ok(!/answerKey|correctOptionId|mismatchedSlots|equivalenceScopeAr/.test(JSON.stringify(student)));

  for (const code of [...index.packRows.map(r=>r[0]),...index.embeddedFlagshipCombos]) for (const semester of [1,2]) {
    const [gradeId,subjectId] = code.split('-');
    const spec = {gradeId,subjectId,semester,subject:subjectId,examType:'final',edition:'1447',count:30};
    const {questions} = await collectCatalogBankResultAsync(env,spec);
    const left = questions.filter(q=>q.catalogItemId.includes('-a-')), right = questions.filter(q=>q.catalogItemId.includes('-b-'));
    assert.equal(left.length,10); assert.equal(right.length,10);
    stats.catalogPairs++;
    if (legacy(left,right).equivalent) stats.legacyAccepted++;
    const strict = check(left,right,spec);
    if (strict.equivalent) stats.strictDeclaredPairs++;
    const complete = await edit({...spec,questions:left},command,{candidatePool:right});
    if (complete.comparison?.equivalent) {
      stats.generatedFull++;
      if (!stats.example) {
        const viaWorker = await post({draft:{...spec,sections:[{id:'sec_1',items:left}]},command});
        assert.equal(viaWorker.comparison.equivalent,true);
        stats.example = {gradeId,subjectId,semester,questionsPerForm:left.length};
      }
    }
    // Feasibility only: find compatible slots, then require the real command
    // to regenerate the chosen short test without changing the original A.
    const subset = left.filter((q,i)=>check([q],[right[i]],spec).equivalent);
    let length = 0;
    if (subset.length) {
      const selected = await edit({...spec,questions:subset},command,{candidatePool:right});
      if (selected.comparison?.equivalent) length = subset.length;
    }
    if (length>=5) stats.generatedAtLeastFive++;
    stats.declaredPairsByLength[length] = (stats.declaredPairsByLength[length] || 0) + 1;
  }
  assert.equal(stats.catalogPairs,index.totalCoveredSemesterPools);
  assert.ok(stats.strictDeclaredPairs<=stats.legacyAccepted);
  assert.ok(stats.generatedFull>0 && stats.generatedAtLeastFive>=stats.generatedFull);
  console.log(JSON.stringify({passed:true,...stats},null,2));
} finally { await mf.dispose(); }
