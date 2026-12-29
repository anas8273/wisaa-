// After a local build: node scripts/check-wisaa-bank-reserve-v18.mjs
// Also use --http http://127.0.0.1:PORT with the local draft for the live matrix.
// Pins, structure and arithmetic checks do not certify curricular alignment.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join,basename} from 'node:path';
import {PRIVATE_BANK_ASSET_ROOT,isPrivateBankAssetPath} from '../cloudflare/published81/wisaa/private-bank-assets.mjs';
import {MODELS,normAr} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {TF_ROWS} from '../cloudflare/published81/wisaa/catalog-tf-reserve.mjs';
import {RESERVE_ROWS} from '../cloudflare/published81/wisaa/catalog-reserve-index.mjs';
import {readQuestionReserve} from '../cloudflare/published81/wisaa/catalog-pack-loader.mjs';
import {validateQuestionRecord} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {validateQuestionItem,normalizeGenerationSpec} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {bankCandidates} from '../cloudflare/published81/wisaa/catalog-reserve.mjs';
import {generateWisaaQuestions} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';

const root=resolve(import.meta.dirname,'..'), privateDir=join(root,'dist/public-draft/assets',PRIVATE_BANK_ASSET_ROOT);
const asset=file=>readFileSync(join(privateDir,file));
const sha=data=>createHash('sha256').update(data).digest('hex');
const env={ASSETS:{fetch:async r=>new Response(asset(basename(new URL(r.url).pathname)))}};
const origin=process.argv[2]==='--http'?process.argv[3]:null;
if(process.argv[2]==='--http') assert.match(origin||'',/^http:\/\/127\.0\.0\.1:\d{2,5}$/);
async function generate(body){
  if(!origin)return generateWisaaQuestions(env,body);
  const response=await fetch(origin+'/api/wisaa/content/generate',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  assert.equal(response.status,200,JSON.stringify(body));
  return response.json();
}

// Independently pin the eight training-only scopes. A full count alone must
// never mark those mixed or unassigned packs ready for teacher review.
const reviewScopes=new Set(['s3-biology-1','s3-biology-2','s2-business-1','s2-business-2',
  's3-business-1','s3-business-2','s2-chemistry-2','s3-chemistry-2']);
const tfEntries=new Map(),tfScopes=new Map(),tfSeen=new Set();
for(const [grade,digest,bytes,count,subjects] of TF_ROWS) {
  const file='tf18-'+grade+'.json',data=asset(file),path=PRIVATE_BANK_ASSET_ROOT+'/'+file;
  assert.ok(isPrivateBankAssetPath(path));
  if(origin)assert.equal((await fetch(origin+path)).status,404);
  assert.deepEqual(data,readFileSync(join(root,'cloudflare/published81/wisaa/bank-packs/v8-1447h',file)));
  assert.equal(data.length,bytes);assert.equal(sha(data),digest);
  const pack=JSON.parse(data);assert.equal(pack.items.length,count);
  for(const q of pack.items) {
    const key=[grade,q.subject,q.semester].join('-');
    if(!tfScopes.has(key))tfScopes.set(key,[]);
    tfScopes.get(key).push(q);assert.equal(tfEntries.has(q.id),false);tfEntries.set(q.id,q);
  }
  assert.equal(count,20*subjects.length);
  assert.deepEqual([...new Set(pack.items.map(q=>q.subject))].sort(),[...subjects].sort());
}
for (const items of tfScopes.values()) {
  assert.equal(items.length,10);assert.equal(items.filter(q=>q.value).length,5);
  assert.equal(new Set(items.map(q=>normAr(q.q))).size,10);
}
const rows=new Map(),stems=new Set(),seen=new Set(),vectors=new Set();
assert.equal(RESERVE_ROWS.length,12);
for(const [gradeId,digest,bytes,count] of RESERVE_ROWS) {
  const file='reserve18-'+gradeId+'.json', path=PRIVATE_BANK_ASSET_ROOT+'/'+file;
  assert.ok(isPrivateBankAssetPath(path));
  if(origin) assert.equal((await fetch(origin+path)).status,404);
  const data=asset(file);
  assert.deepEqual(data,readFileSync(join(root,'cloudflare/published81/wisaa/bank-packs/v8-1447h',file)));
  assert.equal(data.length,bytes);
  assert.equal(sha(data),digest);
  const pack=await readQuestionReserve(env,gradeId);
  assert.equal(pack.items.length,count);
  assert.equal(pack.gradeId,gradeId);
  for(const item of pack.items) {
    assert.ok(!rows.has(item.id)&&!stems.has(normAr(item.q)),item.id);
    assert.equal(new Set(item.o.map(normAr)).size,4,item.id);
    rows.set(item.id,item);
    stems.add(normAr(item.q));
    vectors.add(item.c);
  }
}
assert.equal(vectors.size,4);
assert.equal(rows.size,889);
let bad=true;
const corrupt={ASSETS:{fetch:async r=>{
  const data=asset(basename(new URL(r.url).pathname));
  if(bad)data[10]^=1;
  return new Response(data);
}}};
await assert.rejects(()=>readQuestionReserve(corrupt,'p4'),e=>e.code==='catalog_pack_integrity_failed');
bad=false;
assert.equal((await readQuestionReserve(corrupt,'p4')).gradeId,'p4');
assert.equal(await readQuestionReserve(corrupt,'../../manifest'),null);

const courses=[...new Set(MODELS.filter(m=>m.examType==='final').map(m=>m.gradeId+'-'+m.subject))];
assert.equal(courses.length,84);
const mix={easy:30,medium:50,hard:20};
const tests={mcq20:{},balance5:{difficultyMix:mix,count:5},balance10:{difficultyMix:mix,count:10},balance20:{difficultyMix:mix},
  mcq21:{count:21},hard:{difficulty:'hard'},mixedTypes:{types:['mcq','true_false'],typeQuotas:{mcq:10,true_false:10}},nextEdition:{edition:'1448'}};
const stats=Object.fromEntries(Object.keys(tests).map(k=>[k,{complete:0,partial:0,empty:0,questions:0}]));
for(const code of courses)for(const semester of [1,2]){
  const [gradeId,subjectId]=code.split('-');
  const common={mode:'bank',gradeId,subjectId,semester,examType:'final',types:['mcq'],edition:'1447',count:20};
  const body={...common,count:30};
  const all=await generate(body);
  assert.equal(all.ok,true);
  const originals=new Map(all.questions.filter(q=>!rows.has(q.catalogItemId)).map(q=>[q.catalogItemId,q]));
  assert.equal(originals.size,20,code);
  assert.equal(new Set(all.questions.map(q=>normAr(q.stem))).size,all.questions.length);
  assert.ok(all.questions.length>20,code);
  assert.equal(all.exportReady,false);
  const spec=normalizeGenerationSpec(body);
  // Editorial difficulty metadata now lets some originals fill balanced slots.
  // Verify every reserve item in the raw pool too, including those outside the
  // 30-question limit, independently of both selected plans.
  const pool=await bankCandidates(env,body,spec);
  assert.ok(pool.questions.every(q=>q.gradeId===gradeId && q.subject===subjectId && q.semester===semester));
  const balanced=await generate({...common,difficultyMix:mix});
  assert.equal(balanced.questions.length,20,code);
  const union=new Map([...pool.questions,...all.questions,...balanced.questions].map(q=>[q.catalogItemId,q]));
  assert.equal(new Set([...union.values()].map(q=>normAr(q.stem))).size,union.size);
  for(const q of union.values()) {
    const item=rows.get(q.catalogItemId);
    if(!item)continue;
    const anchor=originals.get(item.anchor);
    assert.ok(anchor&&!seen.has(item.id),item.id);
    seen.add(item.id);
    for(const key of ['gradeId','semester','subject','edition','examType','lessonId','lessonAr','unitId','semesterStatus'])assert.equal(q[key],anchor[key],item.id+' '+key);
    assert.equal(q.lessonAnchorId,item.anchor);
    assert.equal(q.classificationStatus,'unclassified');
    assert.equal(q.eligibleForSkillAnalysis,false);
    assert.equal(q.lessonAnchorSkillId,anchor.skillId);
    assert.equal(q.stem,item.q);
    assert.equal(q.explanation,item.e);
    assert.equal(q.difficulty,item.difficulty);
    assert.equal(q.difficultyCalibration,'editorial_estimate_only');
    assert.equal(q.humanExpertVerified,false);
    assert.equal(q.isOfficialExam,false);
    assert.equal(q.needsHumanSmeSignoff,true);
    assert.equal(q.sourceSha256,RESERVE_ROWS.find(r=>r[0]===gradeId)[1]);
    assert.equal(q.answerKey,item.o[item.c]);
    assert.equal(q.correctIndex,item.c);
    assert.equal(q.options[q.correctIndex].id,q.correctOptionId);
    assert.deepEqual(q.options.map(o=>o.text),item.o);
    const core=validateQuestionRecord(q),check=validateQuestionItem(q,spec);
    assert.ok(core.valid,item.id+' '+core.errors);
    assert.ok(check.valid,item.id+' '+check.criticalErrors);
  }
  for(const [test,extra] of Object.entries(tests)){
    const request={...common,...extra}, r=test==='balance20'?balanced:await generate(request), n=r.questions.length;
    assert.ok(r.ok && r.source==='catalog_bank' && r.provider.liveCallExecuted===false && r.exportReady===false);
    assert.equal(n,r.matchedCount);
    assert.equal(r.deficit,request.count-n);
    const disputed=reviewScopes.has(code+'-'+semester);
    const expectedCount = test==='nextEdition'?0:request.count;
    if(expectedCount!==null)assert.equal(n,expectedCount,code+' '+semester+' '+test);
    assert.equal(r.quality.countSufficient,n===request.count);
    assert.equal(r.complete,n===request.count&&!disputed);
    if(disputed && n){
      assert.equal(r.quality.practiceOnly,true);
      assert.equal(r.quality.readyForReview,false);
      assert.equal(r.curriculumReview.status,'semester_conflict');
      assert.ok(r.curriculumReview.warning && r.note.includes(r.curriculumReview.warning));
      assert.equal(r.coverageGapStatus,'PARTIAL');
    }
    assert.equal(r.coverageSufficient,r.complete);
    assert.equal(r.draft.missingCount,r.deficit);
    assert.equal(r.quality.acceptedCriticalErrors.length,0);
    assert.equal(new Set(r.questions.map(q=>q.catalogItemId)).size,n);
    for(const q of r.questions){
      assert.equal(q.gradeId,gradeId);assert.equal(q.subject,subjectId);assert.equal(q.semester,semester);
      assert.equal(q.examType,request.examType);assert.ok(request.types.includes(q.type));
      if(test==='mcq20')assert.ok(originals.has(q.catalogItemId));
      if(test==='hard')assert.equal(q.difficulty,'hard');
    }
    if(test==='hard'){
      const parts=new Set(), independent=r.questions.filter(q=>q.sourceVersion!=='compound-v29');
      const combined=r.questions.filter(q=>q.sourceVersion==='compound-v29');
      assert.equal(independent.length+combined.length,20);
      assert.ok(independent.length>=4 && combined.length>0 && r.note.includes('تحديًا مركّبًا'));
      assert.deepEqual(r.challengeCoverage,{compound:combined.length,independent:independent.length,calibrated:false});
      for (const q of independent) parts.add(q.catalogItemId);
      for (const q of combined) {
        assert.equal(q.challengeParts.length,2);
        assert.equal(q.humanExpertVerified,false);
        assert.equal(q.difficultyCalibration,'editorial_estimate_only');
        for (const id of q.challengeParts) { assert.ok(!parts.has(id)); parts.add(id); }
      }
    }
    if(test==='mixedTypes'){
      assert.equal(tfScopes.has(code+'-'+semester),true,code);
      assert.equal(r.questions.filter(q=>q.type==='true_false').length,10);
      assert.equal(!r.complete,reviewScopes.has(code+'-'+semester),code);
      assert.equal(Boolean(r.curriculumReview.warning),!r.complete);
      assert.equal(r.questions.filter(q=>q.type==='mcq').length,10);
      for(const q of r.questions.filter(q=>q.type==='true_false')){
        const item=tfEntries.get(q.catalogItemId);
        assert.ok(item && originals.has(item.anchor) && !tfSeen.has(item.id));
        assert.equal(q.correctIndex,item.value?0:1);assert.equal(q.answerKey,item.value?'صواب':'خطأ');
        assert.equal(q.stem,item.q);assert.equal(q.lessonId,originals.get(item.anchor).lessonId);
        assert.equal(q.humanExpertVerified,false);
        tfSeen.add(item.id);
      }
    }
    if(r.complete && request.difficultyMix) {
      for(const [key,quota] of Object.entries(r.questionPlan.difficultyQuotas))assert.equal(r.questions.filter(q=>q.difficulty===key).length,quota);
    }
    if(test==='nextEdition')assert.equal(n,0);
    const row=stats[test];
    row.questions+=n;row[r.complete?'complete':n?'partial':'empty']++;
  }
}
assert.equal(seen.size,rows.size);assert.equal(tfEntries.size,tfSeen.size);assert.equal(tfScopes.size,168);assert.equal(tfEntries.size,1680);
for(const code of courses)for(const semester of [1,2]){
  const [gradeId,subjectId]=code.split('-');
  const group=[...rows.values()].filter(q=>q.id.startsWith('ws-extra18-'+code+'-s'+semester+'-'));
  assert.ok(group.length);
  // The six legacy pools have no calibrated difficulty labels. A balanced
  // request there must be possible without re-labelling a single original.
  if(['m3-math','p5-english','p5-science'].includes(code)){
    for(const [level,target] of Object.entries({easy:6,medium:10,hard:4}))assert.equal(group.filter(q=>q.difficulty===level).length,target,gradeId+' '+subjectId+' '+semester);
  }
}
const allowed=168-reviewScopes.size;
const expected={mcq20:allowed,balance5:allowed,balance10:allowed,balance20:allowed,mcq21:allowed,hard:allowed,mixedTypes:allowed,nextEdition:0};
for(const [test,num] of Object.entries(expected))assert.equal(stats[test].complete,num,test);

// Independent calculations for representative keys, including distractors
// that capture common errors in multi-step reasoning.
const answer=short=>{const q=rows.get('ws-extra18-'+short);assert.ok(q,short);return q.o[q.c];};
const arabic=value=>String(value).replace(/\d/g,n=>'٠١٢٣٤٥٦٧٨٩'[n]);
for(const [id,num] of [
  ['p1-math-s1-01',5+2-3],['p3-math-s1-01',4*6-7],['p4-math-s2-02',Math.ceil(95/8)],
  ['p6-math-s2-01',24*3/(1+3)],['p6-math-s2-02',3.5/0.25-2],
  ['m1-digital-s2-01',[1,2,3].reduce(n=>2*n+1,2)],['m1-math-s2-01',5*14-4*15],
  ['m2-math-s2-01',9+2*(9-3)/(4-1)],['m3-math-s2-01',6*5-6*5/2],
  ['s2-digital-s1-01',(10+20+60)/3],['s2-math-s2-01',11-2*(23-11)/4],
  ['s3-math-s1-01',Math.log2(4*2**3)],
  ['p1-math-s1-02',(8+10)/2],['p1-math-s1-03',7-5],['p1-math-s1-04',4-0],
  ['p1-math-s2-04',10-7],['p1-math-s2-08',(3-1+2)*10],
  ['p2-math-s1-04',(Math.round(32/10)+Math.round(49/10))*10],
  ['p2-math-s1-05',8-4],['p2-math-s1-06',18-7+2],['p2-math-s2-07',10-3-2],
  ['p2-math-s2-08',125*2+30],['p3-math-s1-03',26+14-14],
  ['m1-math-s2-05',(4/2)**3],['m3-math-s1-14',Math.abs(-5-2)],
  ['m3-math-s1-15',(-3)**2-1],['m3-math-s1-20',5+6+7],['m3-math-s2-11',3+2],
  ['m3-math-s2-14',6-2],['m3-math-s2-15',9-1],['m3-math-s2-16',0**2+6],
  ['m3-math-s2-19',(-2)**2-4*2*(-12)],['m3-math-s2-20',7*6*5/2]
])assert.equal(answer(id),arabic(num),id);
assert.equal(answer('m3-math-s2-18'),arabic(Math.hypot(9,12))+' مترًا');
assert.equal(answer('s3-physics-s2-01'),arabic(240*2/60)+' أمبير');
assert.equal(answer('p4-reading-s2-01'),'المريض بالضمة والطبيب بالفتحة');
assert.equal(answer('p6-english-s2-01'),'isn’t he, did he');
console.log(JSON.stringify({mode:origin?'local_http':'isolated_binding',rows:rows.size,binaryRows:tfEntries.size,scopes:168,matrixRequests:1344,stats,
  additionalFullPoolRequests:168,officialApproval:false,humanDifficultyCalibration:false}));
