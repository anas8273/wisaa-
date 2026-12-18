import {parse} from 'acorn';

// Additive UI patch. The recovered modules and their server-side authentication
// remain unchanged. Public self-study still carries its public answer bank;
// this separates teacher tools, rather than claiming exam-content secrecy.
function teacherControlsRuntime() {
 let teacherAccountState='checking',teacherCheckSerial=0,teacherVerifiedSession='',teacherAccountCheck=null,bootAccountPending=false,bootAccountSerial=0,bootAccountPromise=null;
 function hasTeacherAccount(){return teacherAccountState==='signed-in'&&typeof account?.teacher?.id==='string'&&account.teacher.id.length>0&&typeof csrf==='string'&&csrf.length>0;}
 // Keep the last confirmed identity during an in-flight recheck so the PDF
 // delivery watch does not revoke a valid download on a slow network. Every
 // delivery still awaits authorizeTeacherKey; known invalidation clears it.
 function teacherSessionKey(){return teacherVerifiedSession;}
 function refreshTeacherControls(){
  const panel=$('#easy-teacher-tools');if(!panel)return;
  panel.setAttribute('aria-busy',String(teacherAccountState==='checking'));
  const allowed=hasTeacherAccount(),body=$('#easy-teacher-tools-body'),login=$('#easy-teacher-signin'),note=$('#easy-teacher-tools-note');
  body.hidden=!allowed;login.hidden=allowed;login.disabled=teacherAccountState==='checking';
  login.textContent=teacherAccountState==='checking'?'جارٍ التحقق من الحساب…':'تسجيل الدخول كمعلم';
  note.textContent=allowed?'مفتاح الإجابة للمعلم فقط. ورقة الطالب وورقة التظليل لا تعرضان الحلول.':teacherAccountState==='checking'?'نتحقق من حساب المعلم. يمكنك متابعة التدريب وتنزيل ورقة الطالب.':teacherAccountState==='unavailable'?'تعذّر التحقق من الحساب. أعد تسجيل الدخول لفتح أدوات المعلم؛ التدريب وورقة الطالب متاحان.':'سجّل الدخول لتنزيل مفتاح الإجابة وإنشاء رابط يجمع نتائج الطلاب. التدريب الفردي وورقة الطالب متاحان دون حساب.';
  $('#easy-key').hidden=!allowed;$('#easy-key').disabled=!allowed||exporting;
  $('#easy-share').hidden=!allowed;$('#easy-share').disabled=!allowed||saving||!!draft?.url;
  if(allowed&&!draft?.url)$('#easy-share').textContent=account.teacher.active?'إنشاء رابط للطلاب':account.teacher.freeTrialAvailable?'إنشاء رابط مجاني — مرة واحدة':'استعادة رابط هذا النموذج إن وُجد';
  $('#easy-link-result').hidden=!allowed||!draft?.url||draft.teacherAccountId!==account?.teacher?.id;
  // An ordinary recheck must not dismiss the report-profile form midway
  // through saving. Lost identity or a hidden-page transition still closes it.
  if(!allowed&&(!teacherVerifiedSession||teacherAccountState!=='checking'))$('#easy-profile-panel').hidden=true;
 }
 function mountTeacherControls(){
  if($('#easy-teacher-tools'))return;
  $('#easy-edit').textContent='تعديل الإعدادات';
  $('#easy-key').textContent='مفتاح الإجابة للمعلم PDF';
  const host=$('#easy-preview .easy-panel'),panel=document.createElement('section');
  panel.id='easy-teacher-tools';panel.className='easy-teacher-tools no-print';panel.setAttribute('aria-labelledby','easy-teacher-tools-title');
  panel.innerHTML='<h3 id="easy-teacher-tools-title">أدوات المعلم</h3><p id="easy-teacher-tools-note" class="easy-small"></p><button type="button" id="easy-teacher-signin">تسجيل الدخول كمعلم</button><div id="easy-teacher-tools-body" hidden><div class="easy-actions" id="easy-teacher-key-actions"></div></div>';
  host.append(panel);
  $('#easy-teacher-key-actions').append($('#easy-key'));
  const shareBlock=$('#easy-share').closest('.easy-divider');
  $('#easy-teacher-tools-body').append(shareBlock,$('#easy-link-result'),$('#easy-profile-panel'));
  $('#easy-teacher-signin').onclick=teacherSignIn;
  document.addEventListener('visibilitychange',()=>{teacherCheckSerial++;bootAccountPending=false;bootAccountPromise=null;teacherVerifiedSession='';teacherAccountState='checking';refreshTeacherControls();if(!document.hidden)void loadAccount();});
  window.addEventListener('focus',()=>{if(!document.hidden)void loadAccount();});
  window.addEventListener('pageshow',event=>{if(event.persisted)void loadAccount(true);});
  refreshTeacherControls();bootAccountPromise=loadAccount();bootAccountSerial=teacherCheckSerial;bootAccountPending=true;
 }
 async function teacherSignIn(){
  remember();try{sessionStorage.setItem('nafs-easy-return','1');}catch{}
  const button=$('#easy-teacher-signin');if(button)button.disabled=true;
  try{
   if(document.querySelector('meta[name="nafs-review-scope"]')){status('أعد فتح حساب المعاينة للتحقق من جلسة المعلم. اختبارك محفوظ.',true);location.assign('/classroom');return;}
   status('جارٍ فتح تسجيل دخول المعلم. إعدادات تدريبك محفوظة.');
   const result=await request('/auth/start',{method:'POST',body:'{}'});
   if(typeof result.url!=='string')throw Error('auth_unavailable');
   location.assign(result.url);
  }catch{status('تعذّر بدء تسجيل الدخول. حاول مرة أخرى؛ يمكنك متابعة التدريب وطباعته.',true);}
  finally{if(button)button.disabled=false;}
 }
 async function authorizeTeacherKey(expected){
  await loadAccount();
  if(!hasTeacherAccount()){status('سجّل الدخول كمعلم لتنزيل مفتاح الإجابة. ورقة الطالب متاحة دون حساب.',true);return false;}
  if(expected&&teacherSessionKey()!==expected){status('تغيّر حساب المعلم أو جلسته. أعد تجهيز مفتاح الإجابة من حسابك الحالي.',true);return false;}
  return true;
 }
}

function loadTeacherAccount(){
 function loadAccount(force=false){
  // Sharing, profile saves, focus and PDF authorization can arrive together.
  // They must await the same check instead of treating a superseded response
  // as a signed-out account while the newer request is still pending.
  if(!force&&bootAccountPending&&bootAccountSerial===teacherCheckSerial){
   const reused=bootAccountPromise;
   bootAccountPending=false;bootAccountPromise=null;
   return reused||Promise.resolve(account);
  }
  if(!force&&teacherAccountCheck?.serial===teacherCheckSerial)return teacherAccountCheck.promise;
  bootAccountPending=false;bootAccountPromise=null;
  const attempt=++teacherCheckSerial;teacherAccountState='checking';refreshTeacherControls();
  const pending=(async()=>{
  try{
   const response=await request('/me');if(attempt!==teacherCheckSerial)return null;
   if(!response?.teacher||typeof response.teacher.id!=='string'||!response.teacher.id||typeof response.csrf!=='string'||!response.csrf)throw Error('invalid_teacher_account');
   if(account?.teacher?.id&&account.teacher.id!==response.teacher.id){$('#easy-profile-panel').hidden=true;$('#easy-profile-name').value='';$('#easy-profile-school').value='';}
   account=response;csrf=response.csrf;teacherAccountState='signed-in';const t=account.teacher;teacherVerifiedSession=t.id+'|'+csrf;
   if(draft?.url&&draft.teacherAccountId!==t.id){delete draft.url;delete draft.assignmentId;delete draft.teacherAccountId;remember();}
   $('#easy-account').textContent=t.active?'حساب المعلم مفعّل · روابط الطلاب متاحة':t.freeTrialAvailable?'حساب معلم مجاني · رابط اختبار واحد مجانًا':t.trialAssignmentId?'حساب معلم مجاني · استُخدم الرابط المجاني؛ مفتاح الإجابة وورقة الطالب متاحان':'حساب معلم · الروابط الإلكترونية تتطلب تفعيلًا';
   refreshTeacherControls();return account;
  }catch(error){
   if(attempt!==teacherCheckSerial)return null;
   account=null;csrf='';teacherVerifiedSession='';teacherAccountState=error.code==='login_required'?'guest':'unavailable';
   $('#easy-account').textContent=teacherAccountState==='guest'?'التدريب وورقة الطالب مجانًا دون تسجيل دخول':'التدريب وورقة الطالب متاحان؛ تعذّر التحقق من حساب المعلم';
   refreshTeacherControls();return null;
  }finally{if(teacherAccountCheck?.serial===attempt)teacherAccountCheck=null;}
  })();
  teacherAccountCheck={serial:attempt,promise:pending};
  return pending;
 }
}

function teacherProfileRuntime(){
 async function saveProfile(event){
  event.preventDefault();if(profileSaving||!draft)return;
  const name=$('#easy-profile-name').value.trim(),school=$('#easy-profile-school').value.trim();
  if(!name||!school){status('اكتب اسم المعلم والمدرسة لإكمال بيانات التقرير.',true);return;}
  const profileRequestId=draft.requestId,profileTeacherId=account?.teacher?.id;
  profileSaving=true;const button=$('#easy-profile-save');button.disabled=true;
  try{
   await loadAccount();
   if(!hasTeacherAccount())throw Error('انتهت الجلسة. سجّل الدخول مجددًا؛ اختبارك محفوظ.');
   if(account.teacher.id!==profileTeacherId||draft?.requestId!==profileRequestId)throw Error('تغيّر حساب المعلم أو النموذج. افتح أدوات المعلم للنموذج الحالي وأعد المحاولة.');
   await request('/profile',{method:'PUT',body:JSON.stringify({name,school})});
   if(!hasTeacherAccount()||account.teacher.id!==profileTeacherId||draft?.requestId!==profileRequestId){status('حُفظت البيانات في حساب المعلم الذي أرسلها. لم ننشئ رابطًا لأن الحساب أو النموذج تغيّر.',true);return;}
   if(!draft.teacher)draft.teacher=name;if(!draft.school)draft.school=school;
   $('#easy-teacher').value=draft.teacher;$('#easy-school').value=draft.school;
   remember();$('#easy-profile-panel').hidden=true;updatePreview();await share();
  }catch(e){status(e.message||'تعذّر حفظ البيانات. حاول مرة أخرى.',true);}
  finally{profileSaving=false;button.disabled=false;}
 }
}

const inner=fn=>fn.toString().slice(fn.toString().indexOf('{')+1,fn.toString().lastIndexOf('}'));
export const TEACHER_CONTROLS_STYLE=`
.easy-teacher-tools{margin-top:22px;padding-top:20px;border-top:1px solid #d1e1dd}html[data-theme="dark"] .easy-teacher-tools{border-top-color:rgba(185,225,231,.18)}.easy-teacher-tools h3{font-size:20px;margin:0 0 8px;color:#17454c}.easy-teacher-tools .easy-small{line-height:1.8}.easy-teacher-tools [hidden]{display:none!important}.easy-teacher-tools .easy-divider{border-top:0;margin-top:12px;padding-top:8px}.easy-teacher-tools button{min-height:48px}.easy-teacher-tools .easy-actions{gap:12px}#easy-key:not(#easy-teacher-tools #easy-key),#easy-share:not(#easy-teacher-tools #easy-share){visibility:hidden}@media(max-width:540px){.easy-teacher-tools h3{font-size:19px}.easy-teacher-tools .easy-actions{grid-template-columns:minmax(0,1fr)}}
`;

function walk(node,visit){if(!node||typeof node!=='object')return;if(typeof node.type==='string')visit(node);for(const value of Object.values(node)){if(Array.isArray(value))value.forEach(child=>walk(child,visit));else if(value&&typeof value==='object')walk(value,visit);}}
function replaceOnce(source,before,after,label){if(source.split(before).length!==2)throw Error('teacher_controls_boundary_changed:'+label);return source.replace(before,()=>after);}
function replaceFunction(source,name,replacement){const found=[];walk(parse(source,{ecmaVersion:'latest'}),node=>{if(node.type==='FunctionDeclaration'&&node.id?.name===name)found.push(node);});if(found.length!==1)throw Error('teacher_controls_function_changed:'+name);return source.slice(0,found[0].start)+replacement+source.slice(found[0].end);}
function transformFunction(source,name,transform){const found=[];walk(parse(source,{ecmaVersion:'latest'}),node=>{if(node.type==='FunctionDeclaration'&&node.id?.name===name)found.push(node);});if(found.length!==1)throw Error('teacher_controls_function_changed:'+name);const fn=found[0];return source.slice(0,fn.start)+transform(source.slice(fn.start,fn.end))+source.slice(fn.end);}

export function patchTeacherControlsClient(source){
 if(source.includes('function mountTeacherControls'))throw Error('teacher_controls_already_patched');
 let code=replaceFunction(source,'loadAccount',inner(loadTeacherAccount).trim());
 code=replaceFunction(code,'saveProfile',inner(teacherProfileRuntime).trim());
 code=replaceOnce(code,'function promptProfile(){',inner(teacherControlsRuntime)+'\nfunction promptProfile(){','runtime');
 code=replaceOnce(code,"const form=$('#easy-form');if(!form)return;","const form=$('#easy-form');if(!form)return;mountTeacherControls();",'mount');
 code=replaceOnce(code,"step(2);$('#easy-preview').focus({preventScroll:true});","step(2);refreshTeacherControls();$('#easy-preview').focus({preventScroll:true});",'preview');
 code=replaceOnce(code,"if(!account){remember();sessionStorage.setItem('nafs-easy-return','1');status('سجّل الدخول بحساب Google لحفظ الرابط والنتائج. اختبارك محفوظ.');const r=await request('/auth/start',{method:'POST',body:'{}'});location.assign(r.url);return;}","if(!hasTeacherAccount()){await teacherSignIn();return;}",'share-login');
 code=replaceOnce(code,'if(saving||draft?.url)return;saving=true;',"if(saving||!draft||draft.url)return;const requestedDraftId=draft.requestId,requestedTeacherId=account?.teacher?.id;saving=true;",'share-intent');
 code=transformFunction(code,'share',body=>replaceOnce(body,'await loadAccount();',"await loadAccount();if(draft?.requestId!==requestedDraftId||(requestedTeacherId&&account?.teacher?.id&&account.teacher.id!==requestedTeacherId)){status('تغيّر الحساب أو النموذج أثناء التحقق. أعد إنشاء الرابط للنموذج الحالي.',true);return;}",'share-intent-check'));
 // The original endpoint resolves requestId before checking the one-link trial.
 // A response may be lost after a successful commit; a client-side trial gate
 // would then prevent recovery of that exact link. Keep creation limits on the
 // server, which still rejects a different requestId for an exhausted account.
 code=replaceOnce(code,"if(!account.teacher.active&&!account.teacher.freeTrialAvailable){status(account.teacher.trialAssignmentId?'استخدمت الرابط المجاني. يمكنك طباعته أو فتح نتائجه؛ الروابط الإضافية تتطلب اشتراكًا.':'إنشاء الرابط يتطلب تفعيل الاشتراك. الطباعة مجانية ومتاحة.',true);$('#easy-manage').hidden=false;return;}",'','share-idempotent-recovery');
 code=replaceOnce(code,"status('جارٍ إنشاء الرابط…');const result=await request", "const shareTeacherId=account.teacher.id,shareRequestId=draft.requestId;status(!account.teacher.active&&!account.teacher.freeTrialAvailable?'جارٍ التحقق من رابط محفوظ لهذا النموذج؛ لن يُنشأ رابط إضافي دون تفعيل.':'جارٍ إنشاء الرابط…');const result=await request",'share-snapshot');
 code=replaceOnce(code,'draft.url=result.url;draft.assignmentId=result.id;remember();',"if(!hasTeacherAccount()||account.teacher.id!==shareTeacherId||draft?.requestId!==shareRequestId){status('حُفظ الرابط في حساب المعلم الذي أنشأه. افتح لوحة المعلم لعرضه؛ تغيّرت جلسة الصفحة أو نموذجها.',true);return;}draft.url=result.url;draft.assignmentId=result.id;draft.teacherAccountId=shareTeacherId;remember();",'share-owner');
 code=replaceOnce(code,"status('تم إنشاء الرابط. انسخه وأرسله للطلاب؛ يكتب الطالب اسمه وتظهر النتيجة في لوحة المعلم.');","status(result.reused?'استعدنا رابط هذا النموذج المحفوظ دون إنشاء اختبار إضافي.':'تم إنشاء الرابط. انسخه وأرسله للطلاب؛ يكتب الطالب اسمه وتظهر النتيجة في لوحة المعلم.');",'share-recovered-status');
 code=replaceOnce(code,"status(labels[e.code]||'تعذّر إنشاء الرابط. اختبارك محفوظ؛ حاول مجددًا.',true);","if(['free_trial_used','subscription_required'].includes(e.code))$('#easy-manage').hidden=false;status(labels[e.code]||'تعذّر إنشاء الرابط. اختبارك محفوظ؛ حاول مجددًا.',true);",'share-limit-action');
 code=replaceOnce(code,"finally{saving=false;button.disabled=!!draft?.url;}","finally{saving=false;button.disabled=!!draft?.url;refreshTeacherControls();}",'share-finally');
 code=transformFunction(code,'exportFile',body=>{
  body=replaceOnce(body,"try{status('جارٍ تجهيز '+(answer?'نموذج الإجابة':'ورقة الاختبار')+'…');","try{if(answer&&!await authorizeTeacherKey())return;const teacherIdentity=answer?teacherSessionKey():'';status('جارٍ تجهيز '+(answer?'مفتاح الإجابة للمعلم':'ورقة الاختبار')+'…');",'key-before-prepare');
  body=replaceOnce(body,"styles:['/question-visuals.css'],current:()=>!!draft&&","styles:['/question-visuals.css'],authorize:answer?()=>authorizeTeacherKey(teacherIdentity):undefined,current:()=>!!draft&&(!answer||teacherSessionKey()===teacherIdentity)&&",'key-delivery');
  return replaceOnce(body,"finally{exporting=false;document.querySelectorAll('[data-export]').forEach(b=>b.disabled=false);}","finally{exporting=false;document.querySelectorAll('[data-export]').forEach(b=>b.disabled=false);refreshTeacherControls();}",'export-finally');
 });
 code=replaceOnce(code,"status('عدّل الاختيارات ثم اضغط «جهّز الاختبار».');","status('عدّل الصف والمادة وعدد الأسئلة ثم اضغط «جهّز الاختبار».');",'settings-label');
 parse(code,{ecmaVersion:'latest'});return code;
}

export function patchTeacherControls(source){
 const ast=parse(source,{ecmaVersion:'latest',sourceType:'module'}),edits=[];
 walk(ast,node=>{if(node.type!=='Property'||node.key?.value!=='/easy-client.js')return;const body=node.value.properties?.find(property=>(property.key?.name||property.key?.value)==='body');if(body?.value?.type!=='Literal'||typeof body.value.value!=='string')throw Error('teacher_controls_asset_changed');edits.push({start:body.value.start,end:body.value.end,value:JSON.stringify(patchTeacherControlsClient(body.value.value))});});
 walk(ast,node=>{if(node.type!=='Property'||node.key?.value!=='/easy-interactive.css')return;const body=node.value.properties?.find(property=>(property.key?.name||property.key?.value)==='body');if(body?.value?.type!=='Literal'||typeof body.value.value!=='string')throw Error('teacher_controls_style_changed');edits.push({start:body.value.start,end:body.value.end,value:JSON.stringify(body.value.value+TEACHER_CONTROLS_STYLE)});});
 if(edits.length!==2)throw Error('teacher_controls_assets_not_unique');
 let code=source;for(const edit of edits.sort((a,b)=>b.start-a.start))code=code.slice(0,edit.start)+edit.value+code.slice(edit.end);
 return {code,manifest:{version:'teacher-tools-v1',publicPractice:true,publicBlankPaper:true,keyRequiresTeacherSession:true,shareServerAuthPreserved:true,downloadSessionRechecked:true,publicAnswerBankNotConfidential:true}};
}
