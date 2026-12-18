import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import {review81Statements} from './generate-review81-schema.mjs';
import {createSkillActivity} from '../cloudflare/published81/skill-activity.mjs';
import {catalogContract,gradeThreePracticeModes} from './catalog-contract.mjs';
const root=path.resolve(import.meta.dirname,'..'),origin='https://native-review.test',checks=[];
const assets=path.join(root,'dist/client'),mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf','.woff2':'font/woff2'};
const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:await fs.readFile(path.join(root,'dist/server/index.js'),'utf8'),compatibilityDate:'2026-05-22',d1Databases:{DB:'public81-entire-review-integration'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:'owner@example.test'},serviceBindings:{ASSETS:async request=>{let name=decodeURIComponent(new URL(request.url).pathname);if(name.endsWith('/'))name+='index.html';if(!path.extname(name))name+='.html';const file=path.resolve(assets,'.'+name);if(!file.startsWith(assets+path.sep))return new Response('Not found',{status:404});try{return new Response(await fs.readFile(file),{headers:{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}});}catch{return new Response('Not found',{status:404});}}}});
const db=await mf.getD1Database('DB');
const user={uid:'review-owner-contract',email:'owner@example.test',name:'مالك اختبار خاص'};
async function req(url,{method='GET',data,csrf,cookie,identity=user}={}){
 const h={Origin:origin,'Sec-Fetch-Site':'same-origin',...(identity?{'oai-authenticated-user-id':identity.uid,'oai-authenticated-user-email':identity.email,'oai-authenticated-user-full-name':encodeURIComponent(identity.name),'oai-authenticated-user-full-name-encoding':'percent-encoded-utf-8'}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),...(cookie?{Cookie:cookie}:{})};
 // Assert the initial API/page response rather than a followed redirect.
 const response=await mf.dispatchFetch(origin+url,{method,headers:h,redirect:'manual',...(data!==undefined?{body:JSON.stringify(data)}:{})});const text=await response.text();let body;try{body=JSON.parse(text);}catch{body=text;}return {status:response.status,body,headers:response.headers};
}
const expect=async(promise,status)=>{const r=await promise;assert.equal(r.status,status,JSON.stringify(r.body).slice(0,1000));return r;};
try{
 for(const sql of (await review81Statements({includeSeeds:true})).statements)await db.prepare(sql).run();
 await db.prepare('CREATE TABLE classroom_teachers(id TEXT PRIMARY KEY,sentinel TEXT)').run();await db.prepare("INSERT INTO classroom_teachers VALUES('old-private-data','keep')").run();
 await expect(req('/',{identity:null}),401);
 for(const route of ['/brand/nafs.svg','/fonts/arabic-600.woff2']){
  await expect(req(route,{identity:null}),401);
  const resource=await mf.dispatchFetch(origin+route,{headers:{'oai-authenticated-user-id':user.uid,'oai-authenticated-user-email':user.email}});
  assert.equal(resource.status,200);assert.equal(resource.headers.get('Cache-Control'),'private, no-store');assert.equal(resource.headers.get('Set-Cookie'),null);
  assert.deepEqual(Buffer.from(await resource.arrayBuffer()),await fs.readFile(path.join(assets,'__review81_static__',route)));
  const head=await expect(req(route,{method:'HEAD'}),200);assert.equal(head.body,'');
 }
 assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM review81_native_accounts').first()).n,0);
 assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM review81_classroom_sessions').first()).n,0);
 checks.push('Bundled brand/font bytes and HEAD responses require native identity but do not create accounts or sessions; private caching and no-cookie response are preserved');
 const home=await expect(req('/'),200);assert(home.body.includes('نافس للتدريب والاختبارات'));
 assert(!home.body.includes('مساحة دعم مستقلة. التدريبات غير رسمية'));
 for(const asset of ['/review-mobile-layout.css','/review-mobile-layout.js','/review-teacher-workspace.css','/review-teacher-workspace.js'])assert(home.body.includes(asset),'Integrated HTML includes '+asset);
 assert(home.body.includes('href="#improvement">تدرّب على مهارة'));
 assert.equal((home.body.match(/id="nafs-quick-form"/g)||[]).length,1);
 assert.equal((home.body.match(/class="review-home-paths"/g)||[]).length,1);
 const roleNavigation=home.body.match(/<nav class="review-home-paths"[^>]*>(.*?)<\/nav>/s)?.[1]||'';
 assert.match(roleNavigation,/href="\/classroom"/);
 assert.match(roleNavigation,/href="\/easy-school"/);
 assert.doesNotMatch(roleNavigation,/href="\/admin"/);
 assert(!home.body.includes('ماذا تريد أن تنجز أيضًا؟'));assert(!home.body.includes('تعلّم بثقة.'));assert(home.body.includes('/review-journey-search.js'));assert(home.body.includes('/review81-native.js'));
 const create=await expect(req('/create-test?start=1&grade=g3&subject=math&count=10'),200);assert(create.body.includes('easy-client.js'));assert(create.body.includes('review-learning-followup.js'));
 const embedded=await expect(req('/create-test?grade=g3&subject=math&count=30&start=1'),200);
 assert(!embedded.body.includes('لا تُرسل للطباعة خارج جهازك.'));
 assert(embedded.body.includes('دون حفظ نسخة على الخادم'));
 for(const page of [embedded,await expect(req('/classroom'),200)]){
  const csp=page.headers.get('Content-Security-Policy')||'';
  assert.deepEqual(csp.split(';').map(part=>part.trim()).filter(part=>part.startsWith('frame-ancestors')),["frame-ancestors 'self' https://chatgpt.com"]);
  assert(csp.includes("script-src 'self'"));
  assert.equal(page.headers.get('X-Frame-Options'),null);
  assert.equal(page.headers.get('Referrer-Policy'),'same-origin');
 }
 assert.equal((await expect(req('/create-test?grade=g3&subject=math&count=30&start=1',{identity:null}),401)).headers.get('X-Nafs-Review-Scope'),null);
 checks.push('Android 30-question route and classroom HTML permit the private ChatGPT frame, preserve script restrictions and still require signed-in access');
 for(const route of ['/classroom','/easy-school','/easy-reports','/easy-help']){const html=await expect(req(route),200);assert(html.body.includes('<html'));assert(!html.body.includes('This page could not be found.'));}
 const canonical=await expect(req('/classroom.html'),307);assert.equal(canonical.headers.get('Location'),'/classroom');
 for(const route of ['/review-journey-search.js','/review-journey-search.css','/review-learning-followup.js','/review-learning-followup.css','/review-teacher.js','/review-teacher.css','/easy-weekly-reports.js'])assert((await expect(req(route),200)).body.length>100);
 checks.push('The built private entry renders the actual public81 quick-test home and pages, not the old Sites23 home; additive scripts and original period report load through isolated native identity');
 const context=(await expect(req('/review-context'),200)).body,me=(await expect(req('/api/classroom/me'),200)).body;assert.equal(context.csrf,me.csrf);assert.equal(me.teacher.admin,true);
 const pdfBytes=await fs.readFile(path.join(root,'docs/pdf-current-checks/engine-smoke-only.pdf'));
 async function submitPdf(identity=user,sourceOrigin=origin){
  const form=new FormData();
  for(const [key,value] of Object.entries({csrf:context.csrf,scope:context.scope,mode:context.reviewMode}))form.append(key,value);
  form.append('pdf',new Blob([pdfBytes],{type:'application/pdf'}),'اختبار تنزيل.pdf');
  const encoded=new Request(origin,{method:'POST',body:form});
  return mf.dispatchFetch(origin+'/api/review/pdf',{method:'POST',redirect:'manual',headers:{Origin:sourceOrigin,'Sec-Fetch-Site':'same-origin','Content-Type':encoded.headers.get('Content-Type'),...(identity?{'oai-authenticated-user-id':identity.uid,'oai-authenticated-user-email':identity.email}:{})},body:await encoded.arrayBuffer()});
 }
 assert.equal((await submitPdf(null)).status,401);
 assert.equal((await submitPdf(user,'null')).status,403);
 assert.equal((await submitPdf(user,'https://foreign.test')).status,403);
 const nonDefaultPort=await mf.dispatchFetch('https://native-review.test:8443/api/classroom/me',{
  headers:{'oai-authenticated-user-id':user.uid,'oai-authenticated-user-email':user.email}
 });
 assert.equal(nonDefaultPort.status,200);
 assert.equal((await nonDefaultPort.json()).teacher.admin,true);
 const pdfResponse=await submitPdf();assert.equal(pdfResponse.status,200);
 assert.equal(pdfResponse.headers.get('Content-Type'),'application/pdf');
 assert.equal(pdfResponse.headers.get('Cache-Control'),'private, no-store');
 assert.equal(decodeURIComponent(pdfResponse.headers.get('Content-Disposition').split("UTF-8''")[1]),'اختبار تنزيل.pdf');
 assert.deepEqual(Buffer.from(await pdfResponse.arrayBuffer()),pdfBytes);
 assert.equal((await submitPdf({uid:'pdf-other-account',email:'pdf-other@example.test'})).status,403);
 checks.push('Built native gateway accepts a same-account PDF form and returns every byte as an attachment without R2; unauthenticated and cross-account form submissions are rejected');
 const catalog=(await expect(req('/journey-catalog.json'),200)).body;assert.equal(catalog.questions.length,catalogContract.questions);assert.equal(catalog.units.length,catalogContract.activityUnits);assert.equal(catalog.resources.length,77);assert.equal(catalog.videos.length,111);assert(catalog.questions.every(q=>!Object.hasOwn(q,'correct')&&!Object.hasOwn(q,'options')&&!Object.hasOwn(q,'explanation')));assert(catalog.questions.filter(q=>q.id.startsWith('gen26-')).length===256);assert(catalog.questions.filter(q=>q.id.startsWith('fresh28-')).length===646);assert(catalog.questions.some(q=>q.skillId));
 for(const [id,mode] of Object.entries(gradeThreePracticeModes)){
  const rows=catalog.units.filter(unit=>unit.id===id);
  assert.equal(rows.length,1,'Independent practice missing or duplicated: '+id);
  assert.equal(rows[0].grade,'g3');
  assert.equal(rows[0].subject,'math');
  assert.deepEqual(rows[0].modes,[mode]);
  const questions=id==='quiz-g3-plane-shapes'
   ? ['test-g3-math-32','expand-test-g3-math-32-a','fresh28-gap-test-g3-math-32-right-corners']
   : [];
  assert.deepEqual(rows[0].questionIds,questions);
 }
 const reviewedVideoTargets={
  'math-g3-place-value':['match-g3-math','number-g3'],
  'math-g3-multiplication-arrays':['error-g3-equal-groups'],
  'math-g3-equivalent-fractions':['order-g3-equivalent-fractions'],
  'math-g3-plane-shapes':['quiz-g3-plane-shapes'],
 };
 for(const [id,targets] of Object.entries(reviewedVideoTargets)){
  assert.deepEqual(catalog.videos.find(video=>video.id===id)?.activityIds,targets);
 }
 const official=await expect(req('/learning-sources.json'),200);assert.equal(official.body.grades.flatMap(g=>g.forms).length,6);
 const publicJs=await expect(req('/easy-client.js'),200);assert(publicJs.body.includes('mountPaperControls'));assert(publicJs.body.includes('mountTeacherControls'));assert(publicJs.body.includes('easy-variety-note'));assert(publicJs.body.includes('اختبار تدريبي في'));
 assert(!publicJs.body.includes('تدريبات أصلية من بنك المنصة'));
 checks.push('Integrated private HTML includes the current mobile and teacher assets, and the two requested explanatory paragraphs are absent from the served page/client');
 assert(publicJs.body.includes('mountPracticeWorkspace'));assert(publicJs.body.includes("step(mode==='teacher'?3:2)"));assert(publicJs.body.includes("root.querySelector('.exam-head')?.remove()"));assert(publicJs.body.includes('nafs-saved-practice-v1'));
 const learning=await expect(req('/easy-learning.js'),200);assert(learning.body.includes("action==='pause'&&learn.active?.focus"));assert(learning.body.includes("action==='pause'){go('home')"));
 const classroomJs=await expect(req('/classroom.js'),200);
 assert(classroomJs.body.includes('class="dashboard-summary"'));
 assert(!classroomJs.body.includes('class="teacher-workflow"'));
 const activitiesJs=await expect(req('/easy-activities-v3.js'),200);
 assert(home.body.includes('/easy-improvement.js?v=81r18'));
 assert(publicJs.body.includes('NafsReviewContext.signIn()'));
 assert(!publicJs.body.includes("if(window.NafsReviewContext){location.assign('/classroom');return;}"));
 assert(publicJs.body.includes('queueQuickTrialResult'));
 assert(learning.body.includes('await importQuickTrialResults()'));
 assert(classroomJs.body.includes('target="_top">تسجيل الدخول باستخدام ChatGPT</a>'));
 const classroomHtml=(await expect(req('/classroom'),200)).body;
 assert(classroomHtml.includes('src="/classroom.js?v=81r26"'));
 assert(classroomHtml.includes('src="/easy-report.js?v=81r17"'));
 const smartSrc=[...classroomHtml.matchAll(/<script[^>]+src="([^"]+)"/g)].map(match=>match[1]).find(src=>src.split('?')[0]==='/easy-smart.js');
 assert.equal(smartSrc,'/easy-smart.js?v=81r26');
 const loadedSmart=(await expect(req(smartSrc),200)).body;
 parse(loadedSmart,{ecmaVersion:'latest'});
 assert(loadedSmart.includes('smartStatusRetry'));
 const aiState=(await expect(req('/api/classroom/ai/status'),200)).body;
 assert.equal(aiState.available,false);assert.equal(aiState.unavailableReason,'subscription_required');
 checks.push('The actual classroom HTML loads the recovered assistant alias; native teacher sign-in returns to the saved draft, and unconfigured AI explains its availability without fabricated generation');
 const planJs=await expect(req('/easy-improvement.js'),200);
 const outcomeJs=await expect(req('/easy-outcome.js'),200);
 for(const code of [classroomJs.body,publicJs.body,learning.body,activitiesJs.body,planJs.body,outcomeJs.body])parse(code,{ecmaVersion:'latest'});
 assert(classroomJs.body.includes("if(!hasChoice()||questionIndex>=d.questions.length-1)return;"));
 assert(publicJs.body.includes("if(trialIndex>=selected.length-1||!hasAnswer(selected[trialIndex]))return;"));
 assert(learning.body.includes("if(action==='next'&&!s.timing&&!s.responses[s.ids[s.index]]?.locked)return;"));
 assert(home.body.includes('/easy-learning.js?v=81r20'));
 assert(!learning.body.includes("إنهاء وإظهار النتيجة</button>"));
 assert(planJs.body.includes('skillUnit?.(anchor.id)'));
 assert(activitiesJs.body.includes('ارجع إلى خطة المهارة'));
 assert(outcomeJs.body.includes("activityURL:'/#activity/skill-'"));
 const multiply=catalog.questions.find(q=>q.id==='test-g3-math-26');
 const focused=createSkillActivity({questions:catalog.questions},multiply);
 assert.equal(focused.id,'skill-test-g3-math-26');
 assert.equal(focused.questionIds[0],multiply.id);
 assert(focused.questionIds.every(id=>catalog.questions.find(q=>q.id===id).skillId===multiply.skillId));
 const selectedJs=await expect(req('/easy-selection.js'),200);assert(selectedJs.body.includes('nafs-question-rotation-v2'));
 const extra=(await expect(req('/easy-practice-v2.json'),200)).body.questions.filter(q=>q.id.startsWith('gen27-'));assert.equal(extra.length,512);for(const q of extra.filter(q=>q.stimulus?.type==='image').slice(0,2))await expect(req('/'+q.stimulus.src),200);
 const fixed=(await expect(req('/questions.json'),200)).body.questions.find(q=>q.id==='test-g6-math-31');assert.equal(fixed.options[3],'3/5');assert(publicJs.body.includes('تسليم الاختبار وإظهار النتيجة'));assert(publicJs.body.includes('trialAnswers'));assert(publicJs.body.includes('NafsSelection'));
 checks.push(`Unified catalog joins all ${catalogContract.questions} real questions/${catalogContract.activityUnits} activities/77 resources/111 videos without answer keys and retains 646 authored fresh28 additions, generated bank, skill IDs and original deferred-submit/rotation client`);
 const questionCatalog=(await expect(req('/api/classroom/catalog?grade=g3&subject=math'),200)).body;
 const ids=questionCatalog.questions.slice(0,2).map(q=>q.id),payload={title:'فحص ربط كامل',className:'الثالث أ',grade:'g3',subject:'math',kind:'test',questionIds:ids,activities:[],students:[],joinMode:'name',dueAt:null,requestId:'a'.repeat(32)};
 const created=(await expect(req('/api/classroom/assignments',{method:'POST',data:payload,csrf:context.csrf}),201)).body;assert(created.url.startsWith(origin));const share=created.url.split('/').at(-1);
 const detail=(await expect(req('/api/classroom/assignments/'+created.id),200)).body;
 const guest=(await expect(req('/api/classroom/join/'+share),200)).body;assert(Array.isArray(guest.preview.questions));assert.equal(guest.preview.questions.length,2);assert(!Object.hasOwn(guest,'reviewPreview'));
 const joined=await expect(req('/api/classroom/join',{method:'POST',data:{shareCode:share,name:'طالب تجريبي',attemptToken:'b'.repeat(64)}}),200),cookie=joined.headers.get('Set-Cookie').split(';')[0];
 const omitted=await expect(req('/api/classroom/student/submit',{method:'POST',data:{answers:{[detail.questions[0].id]:{choice:0}}},csrf:joined.body.csrf,cookie}),400);
 assert.equal(omitted.body.error,'answers_incomplete');
 assert(!(await expect(req('/api/classroom/student',{cookie}),200)).body.submission);
 checks.push('The actual test API rejects skipped answers, leaves the attempt open, and serves the three guarded browser flows');
 const answers=Object.fromEntries(detail.questions.map(q=>[q.id,{choice:q.correct}]));
 await expect(req('/api/classroom/student/submit',{method:'POST',data:{answers},csrf:joined.body.csrf,cookie}),200);
 const before=(await expect(req('/api/classroom/assignments/'+created.id),200)).body;
 assert.equal(before.students.find(s=>s.id===joined.body.student.id).score,2);
 checks.push('The whole built stack creates an isolated test, preserves guest-preview questions, joins with a UID-bound student cookie, submits through the original scorer and returns the stored grade');
 await expect(req('/api/classroom/assignments/'+created.id+'/archive',{method:'PATCH',data:{archived:true},csrf:context.csrf}),200);
 const archived=(await expect(req('/api/classroom/archive?view=archived'),200)).body;assert(archived.assignments.some(a=>a.id===created.id));
 await expect(req('/api/classroom/join/'+share),404);
 await expect(req('/api/classroom/assignments/'+created.id+'/archive',{method:'PATCH',data:{archived:false},csrf:context.csrf}),200);
 const after=(await expect(req('/api/classroom/assignments/'+created.id),200)).body;assert.deepEqual(after.students,before.students);assert.deepEqual(after.questions,before.questions);
 checks.push('New archive UI/API and original student/report contracts work together: public entry pauses while archived and restores exactly the prior students, question snapshot and grades');
 await expect(req('/api/content-review',{method:'PUT',csrf:context.csrf,data:{questionId:ids[0],revision:0,status:'draft',proposal:'صياغة مراجعة تربوية للاختبار فقط',notes:'ملاحظة اختبار',subjectReviewer:'',languageReviewer:'',confirmSubjectReview:false,confirmLanguageReview:false,withdrawn:true}}),200);
 const searchAfter=(await expect(req('/journey-catalog.json'),200)).body;assert(!searchAfter.questions.some(q=>q.id===ids[0]));
 assert.deepEqual(searchAfter.units.filter(u=>!u.questionIds.length).map(u=>u.id),catalog.units.filter(u=>!u.questionIds.length).map(u=>u.id),'Independent activities stay available');
 for(const unit of catalog.units.filter(u=>u.questionIds.some(id=>!searchAfter.withdrawnQuestionIds.includes(id))))assert(searchAfter.units.some(u=>u.id===unit.id));
 const denied=await expect(req('/api/classroom/assignments',{method:'POST',csrf:context.csrf,data:{...payload,requestId:'c'.repeat(32)}}),409);assert.equal(denied.body.error,'content_withdrawn');
 const anchor='test-g3-reading-1';
 const practiceBefore=(await expect(req('/easy-practice-v2.json'),200)).body;
 const variants=practiceBefore.questions.filter(q=>q.referenceQuestionId===anchor);
 assert(variants.length>0);
 await expect(req('/api/content-review',{method:'PUT',csrf:context.csrf,data:{questionId:anchor,revision:0,status:'draft',proposal:'',notes:'اختبار سحب السؤال الأساسي',subjectReviewer:'',languageReviewer:'',confirmSubjectReview:false,confirmLanguageReview:false,withdrawn:true}}),200);
 const paths=['/questions.json','/easy-supplemental-v2.json','/reassessment.json','/easy-practice-v2.json'];
 const bankData=await Promise.all(paths.map(async route=>(await expect(req(route),200)).body));
 assert(bankData[0].questions.length<180);
 for(const {questions} of bankData)assert(!questions.some(q=>[q.id,q.baseQuestionId,q.referenceQuestionId].includes(anchor)));
 const factory=parse(learning.body,{ecmaVersion:'latest'}).body.find(node=>node.expression?.callee?.body)?.expression.callee;
 const merge=factory.body.body.find(node=>node.id?.name==='mergeBanks');
 const hydrate=vm.runInNewContext('('+learning.body.slice(merge.start,merge.end)+')',{gradeIds:['g3','g6','g9'],subjectNames:{reading:'القراءة',math:'الرياضيات',science:'العلوم'}});
 const hydrated=hydrate(...bankData);
 assert(hydrated.questions.length>1000);
 assert.equal(new Set(hydrated.questions.map(q=>q.grade+'|'+q.subject)).size,8);
 const linkedDenied=await expect(req('/api/classroom/assignments',{method:'POST',csrf:context.csrf,data:{...payload,questionIds:[variants[0].id],requestId:'d'.repeat(32)}}),409);
 assert.equal(linkedDenied.body.error,'content_withdrawn');
 checks.push('A withdrawn base question and linked variants are excluded while the actual browser bank still hydrates all eight paths');
 const savedAfter=(await expect(req('/api/classroom/assignments/'+created.id),200)).body;assert.deepEqual(savedAfter.students,before.students);assert.deepEqual(savedAfter.questions,before.questions);
 const oversized=await expect(Promise.race([req('/api/classroom/assignments',{method:'POST',csrf:context.csrf,data:{questionIds:[],padding:'x'.repeat(34000)}}),new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('Oversize tee body hung')),2000);timer.unref();})]),413);assert.equal(oversized.body.error,'request_too_large');
 const contentPage=await expect(req('/content-review'),200);assert(contentPage.headers.get('content-security-policy'));assert(contentPage.body.includes('content-review.js'));
 checks.push('Content withdrawal is enforced in the integrated creator and search catalog while earlier saved grades and snapshots stay intact; owner review page retains its CSP');
 const other={uid:'another-native-user',email:'other@example.test',name:'مراجع آخر'};
 await expect(req('/api/classroom/assignments/'+created.id,{identity:other}),404);await expect(req('/api/classroom/student',{identity:other,cookie}),401);await expect(req('/api/content-review',{identity:other}),403);
 assert.deepEqual((await db.prepare('SELECT * FROM classroom_teachers').all()).results,[{id:'old-private-data',sentinel:'keep'}]);
 checks.push('Full-stack ownership and student scope reject another native account; legacy private23 rows remain untouched beside the review81_ database namespace');
 const evidence={passed:true,groups:checks.length,checks,publicProductBase:81,originalRuntime:'actual recovered modules with generated guarded AI/task patches',identity:'synthetic trusted gateway accounts in an isolated local private-review adapter',physicalMobileTested:false,productionWrites:false,realHostedSignInTested:false};
 if(process.argv[2])await fs.writeFile(process.argv[2],JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence));
}finally{await mf.dispose();}
