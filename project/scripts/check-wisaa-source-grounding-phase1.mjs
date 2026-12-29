import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import {createSource,reviewSource,updateSource,getSource,resolveSourceContext,revokeSource} from '../cloudflare/published81/wisaa/wisaa-source-registry.mjs';
import {resolveRegisteredGenerationInput,getRegisteredSourceContext,revalidateQuestionSourceEvidence} from '../cloudflare/published81/wisaa/source-generation.mjs';
import {annotateQuestionSourceEvidence,questionSourceBindingHash} from '../cloudflare/published81/wisaa/source-grounding.mjs';
import {createLibraryItem,updateLibraryItem,getLibraryItem,publishLibraryItem,exportLibraryDocx,copyLibraryItem} from '../cloudflare/published81/wisaa/wisaa-library.mjs';
import {studentBundleQuestion} from '../cloudflare/published81/wisaa/collection-bundle.mjs';
import {copyQuestionRecord} from '../cloudflare/published81/wisaa/question-plan.mjs';
import {sha256Hex} from '../cloudflare/published81/wisaa/wisaa-http.mjs';
import {verifyExamSourceQuestions} from '../cloudflare/published81/wisaa/exam-source-boundary.mjs';

const root=path.resolve(import.meta.dirname,'..'),out=path.resolve(process.argv[2]||path.join(root,'../../phase1-implementation-evidence/source-grounding'));
await fs.mkdir(out,{recursive:true});const checks=[];
async function check(name,fn){try{checks.push({name,passed:true,facts:await fn()});console.log('PASS '+name);}catch(error){checks.push({name,passed:false,error:String(error.stack||error)});console.log('FAIL '+name+'\n'+error.stack);}}
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("original synthetic source fixture")}}',compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},d1Databases:{DB:'phase1-source-grounding'},d1Persist:false,outboundService:async()=>new Response('No external calls in synthetic check',{status:503})});
const actor={scopeId:'school:source-grounding',teacherId:'original-fixture-author',schoolId:'source-grounding',role:'teacher'},peer={...actor,teacherId:'other-fixture-teacher'},now=Date.now();
const text='هذا نص أصلي مصطنع للفحص فقط. في الحديقة التجريبية ثلاثة أحواض. يزرع الفريق بذرتين في كل حوض. يصبح مجموع البذور في الأحواض الستةَ عند اكتمال الزراعة.';
const data={title:'كتاب مصطنع لفحص إسناد السؤال — ليس منهجًا رسميًا',kind:'authored',rightsKind:'original',rightsNote:'نص أصلي كتبه فريق الفحص الآلي لهذه الحالة، ولم يؤخذ من كتاب خارجي.',text,curriculum:{bookId:'synthetic-book',bookTitle:'كتاب اختبار تقني مصطنع',edition:'fixture-1',gradeId:'p2',subjectId:'math',semester:1,unitId:'fixture-unit',lessonId:'fixture-lesson',learningOutcomeIds:['fixture-outcome']},pageSpans:[{page:7,start:0,end:text.length,unitId:'fixture-unit',lessonId:'fixture-lesson'}],fileSha256:await sha256Hex('Synthetic fixture bytes, not a real school book')};
let source,context,question,item;
try{
  const db=await mf.getD1Database('DB');
  const schema=await fs.readFile(path.join(root,'cloudflare/migrations/0013_wisaa_complete.sql'),'utf8');
  for(const sql of schema.slice(schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_library_items'),schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_teacher_records')).split(';').filter(s=>s.trim()))await db.prepare(sql).run();
  for(const filename of ['0017_wisaa_library_versions_shares.sql','0021_wisaa_source_registry.sql'])for(const sql of (await fs.readFile(path.join(root,'cloudflare/migrations',filename),'utf8')).split('--> statement-breakpoint').filter(s=>s.trim()))await db.prepare(sql).run();
  await check('Stored curriculum and page anchors are versioned teacher declarations, never official approval',async()=>{
    source=(await createSource(db,actor,data,now)).source;
    assert.equal(source.curriculum.status,'teacher_declared');assert.deepEqual(source.pageSpans.map(s=>s.page),[7]);assert.equal(source.fileSha256,data.fileSha256);assert.equal(source.review,null);
    await reviewSource(db,actor,source.id,{expectedVersion:1,contentReviewed:true,rightsConfirmed:true,note:'راجعت هذه العينة التقنية المصطنعة وحق استخدامها.'},now+1);
    context=await resolveRegisteredGenerationInput(db,actor,{sourceRegistry:{sourceId:source.id,version:1,chunkIds:['c1']},gradeId:'p2',subject:'math',semester:1},now+2);
    assert.ok(getRegisteredSourceContext(context));assert.equal(getRegisteredSourceContext({...context}),null);
    return {sourceId:source.id,version:1,page:7,reviewKind:context.sourceReference.reviewKind||'teacher_self_review'};
  });
  await check('Client flags and copied JSON do not create an authorized grounding context',async()=>{
    const forged=await resolveRegisteredGenerationInput(null,null,{sourceText:'نص مستقل',sourceGroundingContext:{verified:true},sourceVerified:true},now);
    assert.equal(forged.sourceVerified,undefined);assert.equal(forged.sourceGroundingContext,undefined);assert.equal(getRegisteredSourceContext(forged),null);
    await assert.rejects(resolveRegisteredGenerationInput(db,peer,context,now),e=>e.status===404);
    await assert.rejects(resolveRegisteredGenerationInput(db,actor,{sourceRegistry:context.sourceReference.registrySelection,gradeId:'p3'},now),e=>e.code==='source_curriculum_scope_mismatch');
    await assert.rejects(createSource(db,actor,{...data,pageSpans:[{page:7,start:0,end:text.length+1}]},now),e=>e.code==='source_page_range_invalid');
  });
  await check('Every question receives a verified literal quote with source revision/hash/page/scope',async()=>{
    question=await annotateQuestionSourceEvidence({id:'synthetic-q1',type:'mcq',stem:'كم بذرة يزرع الفريق في كل حوض؟',options:['بذرة واحدة','بذرتين','أربع بذور'],correctIndex:1,answerKey:'بذرتين',points:2,sourceEvidence:{segmentId:'c1',quote:'يزرع الفريق بذرتين في كل حوض.'}},getRegisteredSourceContext(context));
    const e=question.sourceEvidence;assert.equal(e.status,'quote_verified');assert.equal(e.sourceId,source.id);assert.equal(e.version,1);assert.equal(e.segmentSha256,source.chunks[0].sha256);assert.equal(e.quoteSha256,await sha256Hex(e.quote));assert.deepEqual(e.pages,[7]);assert.equal(e.curriculum.lessonId,'fixture-lesson');assert.equal(e.officialCurriculumVerified,false);assert.equal(e.humanExpertVerified,false);assert.equal(question.needsHumanReview,true);assert.equal(copyQuestionRecord(question).sourceEvidence.quote,e.quote);
  });
  await check('A wrong answer never gains semantic approval from a matching quote',async()=>{
    const wrong=await annotateQuestionSourceEvidence({...question,answerKey:'أربع بذور',correctIndex:2,teacherApproved:true,humanExpertVerified:true},getRegisteredSourceContext(context),{checkBinding:true});
    assert.equal(wrong.sourceEvidence.status,'quote_verified');assert.equal(wrong.sourceEvidence.answerSupport,'requires_teacher_review');assert.equal(wrong.sourceEvidence.bindingChanged,true);assert.equal(wrong.humanExpertVerified,false);assert.equal(wrong.teacherApproved,undefined);
    const checked=await revalidateQuestionSourceEvidence(db,actor,wrong,now+3);assert.equal(checked.sourceValid,true);assert.equal(checked.needsHumanReview,true);
  });
  await check('Exam export requires an explicit current review or a server-validated saved snapshot',async()=>{
    await assert.rejects(verifyExamSourceQuestions(db,actor,[question],{now:now+3}),e=>e.code==='source_answer_review_required');
    const explicit=await verifyExamSourceQuestions(db,actor,[question],{acknowledge:true,now:now+3});assert.equal(explicit[0].teacherReview.kind,'teacher_self_review');assert.equal(explicit[0].teacherReview.humanExpertVerified,false);
    const prior=await verifyExamSourceQuestions(db,actor,[question],{priorReviewCurrent:true,now:now+3});assert.equal(prior[0].humanReviewed,true);assert.equal(prior[0].teacherReview,undefined);
    assert.equal(await questionSourceBindingHash({...question,teacherReview:{kind:'teacher_self_review'},humanReviewed:true}),await questionSourceBindingHash(question));
  });
  await check('A source claim cannot be forced through final export with invented quotation or a review checkbox',async()=>{
    const forged={...question,sourceEvidence:{...question.sourceEvidence,quote:'هذا اقتباس مختلق لم يذكره المصدر التجريبي.'}};
    for(const options of [{acknowledge:true},{priorReviewCurrent:true}])await assert.rejects(verifyExamSourceQuestions(db,actor,[forged],{...options,now:now+3}),e=>e.code==='source_evidence_invalid');
    const draft=await verifyExamSourceQuestions(db,actor,[forged],{final:false,now:now+3});assert.equal(draft[0].sourceEvidence.status,'unverified');
  });
  await check('Invented quotes, wrong source identity and unknown segments cannot be verified',async()=>{
    for(const change of [{quote:'يتكون الكتاب من نص لم يرد في المصدر.'},{segmentId:'c8'},{sourceId:'src_someone_else'},{snapshotHash:'0'.repeat(64)}]){
      const q=await annotateQuestionSourceEvidence({...question,sourceEvidence:{...question.sourceEvidence,status:'verified',...change}},getRegisteredSourceContext(context));assert.equal(q.sourceEvidence.status,'unverified');
    }
  });
  await check('A composite child must have its own quote; parent evidence is not inherited',async()=>{
    const composite={...question,subQuestions:[{id:'synthetic-child',type:'short_answer',stem:'اذكر ما يزرعه الفريق.',answerKey:'بذور',points:1}]};
    const result=await revalidateQuestionSourceEvidence(db,actor,composite,now+3);assert.equal(result.sourceValid,false);assert.equal(result.question.subQuestions[0].sourceEvidence.status,'unverified');
  });
  await check('Edited content invalidates the old binding without rejecting a real quote forever',async()=>{
    const changed={...question,difficulty:'hard'},result=await revalidateQuestionSourceEvidence(db,actor,changed,now+3);
    assert.equal(result.sourceValid,true);assert.equal(result.bindingChanged,true);assert.notEqual(result.evidence.questionHash,question.sourceEvidence.questionHash);
    assert.equal(await questionSourceBindingHash({...question,reviewWarnings:['cosmetic review note']}),await questionSourceBindingHash(question));
  });
  const provenance={licenseStatus:'original',sourceName:'مادة أصلية للفحص',ownerName:'مؤلف العينة',permissionScope:'copy_and_adapt',declarationAccepted:true};
  await check('Draft save recomputes source evidence and drops forged SME / previous review claims',async()=>{
    item=await createLibraryItem(db,actor,{kind:'form',title:'ورقة اصطناعية مرتبطة بمصدر',provenance,payload:{questions:[{...question,teacherApproved:true,humanExpertVerified:true,sourceEvidence:{...question.sourceEvidence,status:'verified',humanExpertVerified:true}}],sourceReview:{reviewerId:'forged',version:1,evidenceHash:'fake'}}},now+4);
    assert.equal(item.payload.sourceReview,undefined);assert.equal(item.payload.questions[0].sourceEvidence.status,'quote_verified');assert.equal(item.payload.questions[0].humanExpertVerified,false);
    const copy=await copyLibraryItem(db,peer,item.id,now+5).catch(error=>error);assert.equal(copy.code,'library_item_not_found');
  });
  await check('Publish requires explicit current content/key review; repeated export reuses server review',async()=>{
    await assert.rejects(publishLibraryItem(db,actor,item.id,{visibility:'school'},now+5),e=>e.code==='source_content_review_required');
    item=await publishLibraryItem(db,actor,item.id,{visibility:'school',review:{version:1,contentReviewed:true,answerKeysChecked:true}},now+6);
    assert.equal(item.payload.sourceReview.kind,'teacher_self_review');assert.equal(item.payload.sourceReview.reviewerId,actor.teacherId);
    const student=await exportLibraryDocx(db,actor,item.id),key=await exportLibraryDocx(db,actor,item.id,{mode:'key'});assert.ok(student.bytes.length>100);assert.ok(key.bytes.length>100);
    const copy=await copyLibraryItem(db,peer,item.id,now+7);assert.equal(copy.payload.sourceReview,undefined);assert.equal(copy.payload.questions[0].sourceEvidence.status,'unverified');assert.equal(copy.payload.questions[0].sourceEvidence.reason,'source_not_found');
    await assert.rejects(exportLibraryDocx(db,peer,copy.id),e=>e.code==='library_source_evidence_invalid');
  });
  await check('A changed draft needs a new review, and an explicit export review is persisted once',async()=>{
    item=await updateLibraryItem(db,actor,item.id,{expectedVersion:1,changeReason:'تعديل صعوبة السؤال في العينة',payload:{...item.payload,questions:[{...item.payload.questions[0],difficulty:'medium'}]}},now+8);
    assert.equal(item.payload.sourceReview,undefined);
    await assert.rejects(exportLibraryDocx(db,actor,item.id),e=>e.code==='source_content_review_required');
    await exportLibraryDocx(db,actor,item.id,{review:{version:2,contentReviewed:true,answerKeysChecked:true}});
    await exportLibraryDocx(db,actor,item.id);const saved=await getLibraryItem(db,actor,item.id);assert.equal(saved.payload.sourceReview.version,2);
  });
  await check('Student projection excludes private source identifiers, quotes and answer keys recursively',()=>{
    const child={...question,id:'child'},student=studentBundleQuestion({...question,subQuestions:[child]});
    const json=JSON.stringify(student);assert.equal(json.includes(source.id),false);assert.equal(json.includes(question.sourceEvidence.quote),false);assert.equal(json.includes('sourceEvidence'),false);assert.equal(json.includes('answerKey'),false);
  });
  await check('Metadata-only revisions retain anchors; changed text clears stale page/file anchors',async()=>{
    const revised=(await updateSource(db,actor,source.id,{...data,curriculum:undefined,pageSpans:undefined,fileSha256:undefined,title:data.title+' — تعديل عنوان',expectedVersion:1},now+9)).source;
    assert.equal(revised.curriculum.bookId,'synthetic-book');assert.deepEqual(revised.pageSpans.map(p=>p.page),[7]);assert.equal(revised.fileSha256,data.fileSha256);assert.notEqual(revised.snapshotHash,source.snapshotHash);
    await assert.rejects(revalidateQuestionSourceEvidence(db,actor,question,now+10),e=>e.code==='source_version_conflict');
    const changed=(await updateSource(db,actor,source.id,{...data,text:data.text+' أُضيفت جملة اختبارية.',curriculum:undefined,pageSpans:undefined,fileSha256:undefined,expectedVersion:2},now+11)).source;
    assert.deepEqual(changed.pageSpans,[]);assert.equal(changed.fileSha256,null);assert.equal(changed.curriculum.bookId,'synthetic-book');
  });
  await check('Revocation blocks export despite stored teacher approval but does not lose draft citations',async()=>{
    await revokeSource(db,actor,source.id,{expectedVersion:3,reason:'سحب المصدر المصطنع بعد اكتمال حالة الفحص.'},now+12);
    await assert.rejects(exportLibraryDocx(db,actor,item.id),e=>e.code==='library_source_evidence_invalid');
    const saved=await updateLibraryItem(db,actor,item.id,{expectedVersion:2,changeReason:'حفظ مسودة بعد إبطال المرجع'},now+13);assert.equal(saved.payload.questions[0].sourceEvidence.status,'unverified');assert.equal(saved.payload.questions[0].sourceEvidence.sourceId,source.id);assert.equal(saved.payload.questions[0].sourceEvidence.reason,'source_revoked');
  });
  await check('Expired permission and corrupted stored text are rejected at the actual registry lookup',async()=>{
    const second=(await createSource(db,actor,{...data,grantExpiresAt:now+1000},now)).source;
    await reviewSource(db,actor,second.id,{expectedVersion:1,contentReviewed:true,rightsConfirmed:true,note:'مراجعة عينة انتهاء الإذن فقط دون مصدر خارجي.'},now+1);
    const selection={sourceId:second.id,version:1,chunkIds:['c1']};
    const current=await resolveRegisteredGenerationInput(db,actor,{sourceRegistry:selection},now+2);
    const expiring=await annotateQuestionSourceEvidence({...question,sourceEvidence:{segmentId:'c1',quote:question.sourceEvidence.quote}},getRegisteredSourceContext(current));
    await assert.rejects(verifyExamSourceQuestions(db,actor,[expiring],{priorReviewCurrent:true,now:now+1001}),e=>e.code==='source_grant_expired');
    await assert.rejects(resolveSourceContext(db,actor,selection,now+1001),e=>e.code==='source_grant_expired');
    await db.prepare('UPDATE wisaa_source_versions SET text_body=? WHERE source_id=?').bind(data.text+' تحريف.',second.id).run();
    await assert.rejects(resolveSourceContext(db,actor,selection,now+2),e=>e.code==='source_integrity_failed');
  });
  await check('Library download UI never posts approval until both current-version acknowledgements are checked',async()=>{
    const code=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/wisaa-client.js'),'utf8'),ast=parse(code,{ecmaVersion:'latest',sourceType:'script'});let fn;
    const visit=node=>{if(!node||typeof node!=='object'||fn)return;if(node.type==='FunctionDeclaration'&&node.id?.name==='libraryDocxButton'){fn=code.slice(node.start,node.end);return;}for(const value of Object.values(node))if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);};visit(ast);assert.ok(fn);
    const requests=[],downloads=[];const h=(tag,attrs={},...children)=>({tag,...attrs,attrs,children,checked:false,disabled:Boolean(attrs.disabled),listeners:{},addEventListener(event,listener){this.listeners[event]=listener;}});
    const scope=vm.createContext({h,JSON,encodeURIComponent,libraryEditorIdentity:()=>actor.teacherId,busy:(b,v)=>{b.disabled=v;},show:(host,...children)=>{host.children=children;},alertBox:s=>s,fail:r=>r.data.messageAr,download:(...a)=>downloads.push(a),api:async(url,opts={})=>{requests.push({url,opts});if(opts.method==='POST')return {ok:true,blob:'synthetic-docx'};if(url.includes('/export.docx'))return {ok:false,data:{error:'source_content_review_required',messageAr:'يلزم إقرار المراجعة'}};return {ok:true,data:{item:{id:'fixture',title:'عينة',version:4},authoring:{questions:[question]}}};}});
    vm.runInContext(fn+';globalThis.result=libraryDocxButton("fixture","تنزيل");',scope);const result=scope.result;await result.children[0].onclick();const panel=result.children[2],inputs=[];let approve;
    const find=node=>{if(!node||typeof node!=='object')return;if(node.tag==='input')inputs.push(node);if(node.tag==='button')approve=node;(node.children||[]).flat().forEach(find);};find(panel);assert.equal(inputs.length,2);assert.ok(inputs.every(i=>!i.checked));assert.equal(approve.disabled,true);await approve.onclick();assert.equal(requests.filter(r=>r.opts.method==='POST').length,0);
    inputs[0].checked=true;inputs[0].listeners.change();assert.equal(approve.disabled,true);inputs[1].checked=true;inputs[1].listeners.change();assert.equal(approve.disabled,false);await approve.onclick();assert.equal(downloads.length,1);const post=requests.find(r=>r.opts.method==='POST');assert.equal(post.opts.body.review.version,4);assert.equal(post.opts.body.review.contentReviewed,true);assert.equal(post.opts.body.review.answerKeysChecked,true);
  });
}finally{await mf.dispose();}
const receipt={at:new Date().toISOString(),scope:'Local D1 + original synthetic fixtures; no real textbook, provider, browser or model training',liveProvider:false,total:checks.length,passed:checks.filter(c=>c.passed).length,checks};
await fs.writeFile(path.join(out,'source-grounding-checks.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify({total:receipt.total,passed:receipt.passed,out}));if(receipt.passed!==receipt.total)process.exitCode=1;
