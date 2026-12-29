// Browser-only adapter for the v1 interchange contract. No Google call at export.
// https://developers.google.com/apps-script/reference/forms/form-app#create(String,Boolean)
// https://developers.google.com/apps-script/reference/forms/form
// https://developers.google.com/apps-script/reference/forms/multiple-choice-item
// https://developers.google.com/apps-script/reference/forms/choice
const fail = message => { throw new Error(message); };
const sized = (rows, n) => Array.isArray(rows) && rows.length === n;
const visible = v => typeof v === 'string' && !!v.replace(/[\s\p{Cf}]/gu, '') &&
  !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\ud800-\udfff]/u.test(v);
const comparable = v => v.normalize('NFC').replace(/\p{Cf}/gu, '').replace(/\s+/gu, ' ').trim();
const hasExtras = o => ['passage','passageId','media','svg','img','image','audio','video','subQuestions','items','targets','nodes','labelBank','cells']
  .some(k => Array.isArray(o?.[k]) ? o[k].length : !!o?.[k]);

// Same v2 snapshot as wisaa-forms-bridge.mjs. This detects stale copies,
// not authorization. The server and the teacher's review remain authoritative.
function snapshot(row) {
  const source = JSON.stringify([row.questionId, row.subQuestionId || null, row.type, row.formsHeader,
    row.options ?? null, row.answerKey ?? null, row.answerKeyText ?? null, row.points, row.version,
    row.acceptedAnswers ?? null, row.unit ?? null, row.tolerance ?? null, row.rubric ?? null]);
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < source.length; i++) {
    const c = source.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ (c + (i + 1) * 31), 0x85ebca6b) >>> 0;
  }
  return 'fqs2_' + a.toString(16).padStart(8,'0') + b.toString(16).padStart(8,'0');
}

function keyIndex(row, reject) {
  const raw = row.answerKey;
  const choices = row.options;
  if (typeof raw === 'boolean' && row.type === 'true_false') {
    // Match the actual Arabic label, including shuffled options. Never guess its position.
    const labels = choices.map(o => ['صواب','صح','صحيح','true'].includes(o.text.toLowerCase()) ? true :
      ['خطأ','خطا','false'].includes(o.text.toLowerCase()) ? false : null);
    if (labels.includes(null) || new Set(labels).size !== 2 || row.answerKeyText !== String(raw))
      reject('تعذّر تحديد الصواب والخطأ من البدائل.');
    return labels.indexOf(raw);
  }
  if (!(visible(raw) || Number.isFinite(raw))) reject('أدخل مفتاح اختيار واحدًا.');
  const matches = choices.filter(o => o.id === String(raw) || o.text === String(raw));
  if (matches.length !== 1 || matches[0].text !== row.answerKeyText)
    reject('مفتاح الإجابة مفقود أو ملتبس بين رقم الخيار ونصّه.');
  return choices.indexOf(matches[0]);
}

// Optional original request protects fields which the interchange map never includes.
function compareOriginal(q, row, reject) {
  if (!q || hasExtras(q) || q.options?.some?.(hasExtras))
    reject('لا يمكن نقل نص مشترك أو وسائط أو بنود فرعية بهذه الطريقة.');
  if ((q.type || q.qtype) !== row.type || String(q.stem ?? '').trim() !== row.formsHeader ||
      (q.questionId || q.id) && String(q.questionId || q.id).trim() !== row.questionId ||
      Number(q.points) !== row.points || q.answerKey !== row.answerKey)
    reject('تغيّر نص السؤال أو مفتاحه أو درجته. أعد تجهيز النموذج.');
  if (row.type === 'true_false' && !q.options?.length) return;
  if (!sized(q.options, row.options.length) || row.options.some((o, i) => {
    const original = q.options[i];
    return String(original?.text ?? original).trim() !== o.text ||
      String(original?.id || ('opt_' + (i + 1))).trim() !== o.id;
  })) reject('اختلفت البدائل الأصلية أو ترتيبها عن خريطة التصدير.');
}

function checkedData(manifest, request) {
  const m = manifest, n = m?.questionMap?.length, c = m?.counts, impact = m?.pointsImpact;
  if (m?.schemaVersion !== 'wisaa-forms-interchange-v1' || m.audience !== 'teacher_only' ||
      !visible(m.title) || !/^fv1_[a-f0-9]{16}$/.test(m.questionsVersion) ||
      !Array.isArray(m.questionMap) || !n || n > 200)
    fail('يلزم ملف اختبار وساع صالح للمعلم بين سؤال واحد و٢٠٠ سؤال.');
  if (m.includeKey !== true || !m.containsAnswerKeys || request?.includeKey === false)
    fail('يلزم إظهار مفتاح التصحيح للمعلم قبل تجهيز ملف المعلم. لا ترسل الكود إلى الطلاب.');
  if (m.checkFractionalPoints !== false)
    fail('تحتاج ملف المعلم درجات صحيحة. عدّل الأوزان بنفسك، فلن تُقرّب أي درجة.');
  if (m.exportStatus !== 'full_direct' || m.partialExport !== false || m.teacherDecisionRequired !== false ||
      !sized(m.exportableDirect, n) || !sized(m.convertedWithReview, 0) || !sized(m.excludedWithNotice, 0) ||
      !sized(m.itemIds?.direct,n) || !sized(m.itemIds?.excluded,0) || !sized(m.itemIds?.converted,0) ||
      !sized(m.supplementaryMappingTable,n) || c?.totalInput !== n || c.formsQuestionsEmitted !== n ||
      c.exportableDirect !== n || c.convertedWithReview !== 0 || c.excludedWithNotice !== 0 ||
      impact?.excludedPoints !== 0 || impact.convertedPoints !== 0 || impact.missingPoints !== 0 ||
      impact.lossPercent !== 0 || impact.autoReweighted !== false)
    fail('لمنع فقد أسئلة أو درجات، استخدم اختبارًا كاملًا من الاختيار والصواب والخطأ دون تحويل أو مرفقات.');
  if (request && (!sized(request.questions, n) || ['title','formCode','subject','grade'].some(
      k => request[k] && String(request[k]).trim() !== m[k])))
    fail('اختلفت بيانات النموذج عن نسخة التصدير. أعد تجهيز الاختبار.');
  const ids = new Set();
  const questions = Array.from(m.questionMap, (row, i) => {
    const pos = i + 1, direct = m.exportableDirect[i], ref = m.supplementaryMappingTable[i];
    const reject = message => fail('السؤال ' + pos + ' — ' + message);
    if (!row || !visible(row.questionId) || ids.has(row.questionId) || row.formsIndex !== pos ||
        direct?.sourceIndex !== pos || row.formsHeader !== direct.stem || row.formsType !== direct.formsType ||
        m.itemIds.direct[i] !== row.questionId || ref?.channel !== 'forms_quick_import' || ref.reviewRequired !== false ||
        [direct,ref].some(v => v.formsIndex !== pos || v.questionId !== row.questionId || v.points !== row.points || v.type !== row.type))
      reject('تعارض في الترتيب أو المعرف أو الدرجة.');
    ids.add(row.questionId);
    if (!['mcq','true_false'].includes(row.type) || row.formsType !== 'Choice' ||
        row.reviewRequired !== false || row.parentType || row.subQuestionId || row.rubric?.length ||
        row.tolerance != null || row.acceptedAnswers?.length || hasExtras(row))
      reject('المتاح اختيار بإجابة واحدة أو صواب وخطأ نصّي دون تحويل.');
    if (!Number.isSafeInteger(row.points) || row.points < 1 || row.points > 2147483647)
      reject('أدخل درجة صحيحة موجبة، فلن تُقرّب الدرجات.');
    if (!visible(row.formsHeader) || !Array.isArray(row.options) || row.options.length < 2 ||
        row.options.length > 100 || row.type === 'true_false' && row.options.length !== 2 ||
        Array.from(row.options).some(o => !visible(o?.text) || !visible(o.id) || hasExtras(o)) ||
        ['id','text'].some(k => new Set(row.options.map(o => comparable(o[k]))).size !== row.options.length))
      reject('راجع نص السؤال والبدائل الفارغة أو المتكررة ومعرفاتها.');
    const key = keyIndex(row, reject);
    if (request) compareOriginal(request.questions[i], row, reject);
    if (row.snapshotSchema !== 'wisaa.forms-question-snapshot.v2' || row.snapshotFingerprint !== snapshot(row))
      reject('تغيّرت خريطة الإجابات بعد التصدير. أعد تجهيز النموذج.');
    return {title: row.formsHeader, options: row.options.map(o => o.text), key, points: row.points};
  });
  const points = questions.reduce((s,row) => s + row.points, 0);
  if (!['totalPoints','directPoints','originalPoints','remainingPoints','exportedPoints'].every(k => impact[k] === points))
    fail('لا يطابق مجموع الدرجات الاختبار الأصلي. راجع الأوزان قبل التصدير.');
  const description = [m.subject, m.grade, m.formCode && 'النموذج ' + m.formCode].filter(Boolean).join(' · ');
  const data = {title:m.title, description, questions, points, slot:'wisaa.v19.' + m.questionsVersion + '.' + (m.formCode || '')};
  return data;
}
export function microsoftTeacherFile(manifest,request) {
  const {title,description,questions,points}=checkedData(manifest,request);
  return {schema:'wisaa.ms.teacher.v23',title,description,questions,totalPoints:points,formCode:manifest.formCode,liveVerified:false,teacherReviewRequired:true};
}
export function buildPrivateGoogleDraft(manifest,request) {
  return privateScript17(checkedData(manifest,request));
}
function privateScript17(data) {
  const n=data.questions.length, points=data.points;
  // Serialize only the allow-listed data as one JS string. Never interpolate question content into program text.
  const literal = JSON.stringify(JSON.stringify(data)).replace(/[<>&\u2028\u2029\p{Cf}]/gu,
    c => c.split('').map(u => '\\u' + u.charCodeAt(0).toString(16).padStart(4,'0')).join(''));
  const script = `// للمعلم وحده. يتضمن مفاتيح الإجابة. استخدم مشروع Apps Script خاصًا جديدًا.
// شغّل buildWisaaDraft بنفسك مرة واحدة، ثم افتح المسودة في Drive وراجع عرض العربية والرموز.
// إعادة التشغيل تتحقق من المسودة الموجودة فقط. عند الانقطاع افحص Drive قبل المحاولة مجددًا.
function buildWisaaDraft() {
  const data = JSON.parse(${literal});
  const ensure = (value, reason) => { if (!value) throw new Error(reason); };
  function requirePrivate(f) {
    ensure(f.supportsAdvancedResponderPermissions() === true && f.isPublished() === false &&
      f.isAcceptingResponses() === false, 'توقف الفحص لتعذر إثبات إغلاق المسودة وعدم نشرها.');
  }
  const lock = LockService.getUserLock();
  ensure(lock.tryLock(3000), 'هناك عملية قيد التنفيذ. انتظر حتى تنتهي.');
  try {
    const store = PropertiesService.getUserProperties();
    let id = store.getProperty(data.slot);
    const pending = 'pending-create';
    ensure(id !== pending, 'انقطع إنشاء سابق قبل حفظ المعرّف. افحص Drive أولًا لتجنّب مسودة مكررة.');
    if (!id) {
      // The create call can succeed and time out before the id reaches the script.
      store.setProperty(data.slot, pending);
      // Explicitly create unpublished. Never fall back to the one-argument overload.
      const draft = FormApp.create(data.title, false);
      id = draft.getId();
      store.setProperty(data.slot, id);
      ensure(draft.supportsAdvancedResponderPermissions() === true, 'تعذّر التحقق من إعدادات النشر. راجع Drive.');
      draft.setPublished(false);
      draft.setAcceptingResponses(false);
      requirePrivate(draft);
      draft.setIsQuiz(true);
      draft.setShuffleQuestions(false);
      draft.setDescription(data.description);
      requirePrivate(draft);
      data.questions.forEach((q,i) => {
        if (q.png) {
          const picture = draft.addImageItem();
          picture.setImage(Utilities.newBlob(Utilities.base64Decode(q.png),'image/png','Q'+(i+1)+'.png'));
          picture.setTitle('صورة السؤال '+(i+1));
        }
        const item = draft.addMultipleChoiceItem();
        item.setTitle(q.title);
        item.setChoices(q.options.map((text, i) => item.createChoice(text, i === q.key)));
        item.setRequired(true);
        item.setPoints(q.points);
      });
    }
    // Read back from the provider, including order, every label and every key bit.
    const saved = FormApp.openById(id);
    requirePrivate(saved);
    const items = saved.getItems();
    const imageCount = data.questions.filter(q=>!!q.png).length;
    ensure(saved.isQuiz() && !saved.getShuffleQuestions() && saved.getTitle() === data.title &&
      saved.getDescription() === data.description && items.length === data.questions.length + imageCount,
      'تختلف بيانات المسودة أو عدد أسئلتها. افحصها في Drive. لم تُنشأ نسخة بديلة.');
    let sum = 0, cursor = 0;
    const checks = data.questions.map((expected, i) => {
      if (expected.png) {
        const image = items[cursor].asImageItem();
        ensure(image.getIndex() === cursor && image.getTitle() === 'صورة السؤال '+(i+1) &&
          Utilities.base64Encode(image.getImage().getBytes()) === expected.png,
          'تعذّرت مطابقة صورة السؤال '+(i+1)+' بايتًا ببايت. قد يكون المزود غيّر الترميز. افحص الصورة يدويًا قبل الاستعمال.');
        cursor++;
      }
      const item = items[cursor].asMultipleChoiceItem();
      const options = item.getChoices(), value = item.getPoints();
      ensure(item.getIndex() === cursor && item.getTitle() === expected.title && value === expected.points &&
        item.isRequired() && !item.hasOtherOption() && options.length === expected.options.length &&
        options.every((o, j) => o.getValue() === expected.options[j] && o.isCorrectAnswer() === (j === expected.key)),
        'فشل فحص الترتيب أو النص أو الدرجة أو المفتاح في السؤال ' + (i + 1) + '. راجع المسودة الخاصة في Drive.');
      cursor++;
      sum += value;
      return {order:i+1, points:value, choices:options.length, orderVerified:true, keyVerified:true};
    });
    ensure(sum === data.points, 'مجموع الدرجات لا يطابق الاختبار.');
    requirePrivate(saved);
    const receipt = {unpublished:true, acceptingResponses:false, count:checks.length, images:imageCount, points:sum, checks:checks};
    console.log('اكتمل فحص مسودة Drive الخاصة. الأسئلة ' + checks.length + '، الدرجات ' + sum);
    for (let i=0; i<checks.length; i+=20) console.log(JSON.stringify(checks.slice(i,i+20)));
    return receipt;
  } finally {
    lock.releaseLock();
  }
}
`;
  return {script, count:n, points, entrypoint:'buildWisaaDraft', liveVerified:false};
}

// Only the teacher export screen calls the dedicated local companion.
// Idempotency belongs to the service. Never persist a key or a share link here.

// V28. The server sees an opaque rendezvous and ciphertext only.
// Device pairing is per tab, bound to the current teacher and school.
const utf8=new TextEncoder(), delay28=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const bytes28=n=>crypto.getRandomValues(new Uint8Array(n));
function b6428(bytes){
  let s='';
  for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(s).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
function raw28(s){
  if(!/^[a-zA-Z0-9_-]+$/.test(s))throw Error('بيانات الربط غير صالحة.');
  return Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),x=>x.charCodeAt(0));
}
const hash28=async input=>b6428(new Uint8Array(await crypto.subtle.digest('SHA-256',input))).slice(0,32);
async function channel28(code,api,owner){
  if(!owner()||!crypto.subtle||!isSecureContext)throw Error('سجّل الدخول إلى حساب المعلّم عبر اتصال HTTPS آمن.');
  if(!/^[\w-]{43}$/.test(code)||b6428(raw28(code))!==code)throw Error('تحقّق من رمز الربط.');
  const room=await hash28(raw28(code)),who=owner();
  const key=await crypto.subtle.importKey('raw',raw28(code),'AES-GCM',false,['encrypt','decrypt']);
  function valid(){if(!who||who!==owner())throw Error('تغيّر حساب المعلّم أو المدرسة. أعد الربط.');}
  const call=async(op,args={})=>{
    valid();
    const res=await api('/api/wisaa/forms/relay',{op,room,...args},{signal:AbortSignal.timeout(25000)});
    valid();
    if(!res.ok)throw Object.assign(Error(res.status===409?'توجد مهمة سابقة قيد المتابعة. راجع المسودات قبل إعادة الإرسال.':res.status===401||res.status===403?'تحقّق من تسجيل الدخول بحساب المعلّم نفسه.':res.status===404?'انتهت الجلسة. راجع مسودات Microsoft ثم أعد الربط.':'انقطع الاتصال بوساع. راجع حالة المهمة قبل إعادة الإرسال.'),{status:res.status});
    return res.data;
  };
  const params=(iv,id,type)=>({name:'AES-GCM',iv,additionalData:utf8.encode(['forms-v28',room,id,type].join(':'))});
  async function seal(obj,id,type){
    const iv=bytes28(12), plain=utf8.encode(JSON.stringify(obj));
    if(plain.length>16777216)throw Error('يتجاوز الملف ١٦ ميغابايت. قلّل حجم الصور.');
    const box=new Uint8Array(await crypto.subtle.encrypt(params(iv,id,type),key,plain));
    const full=new Uint8Array(12+box.length);full.set(iv);full.set(box,12);
    return b6428(full);
  }
  async function open(data,id,type){
    const box=raw28(data);
    const plain=await crypto.subtle.decrypt(params(box.slice(0,12),id,type),key,box.subarray(12));
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plain));
  }
  return {room,call,seal,open,valid};
}

let receiver28=null;
const statusPair='تفعيل أداة الهاتف أو الربط مع الكمبيوتر';
// Each prepared draft keeps its stable source fingerprint in memory. No source
// identifiers are attached to downloads or exposed to the web server.
const teacherSources35 = new WeakMap();
export function mobile28(api,owner,{teacherPhone=false,teacherTools35=false,pairedOnly=false}={}){
  const name=()=> 'wisaa-forms28:'+encodeURIComponent(owner()||'')+(teacherTools35?':teacher35':teacherPhone?':teacher34':'');
  let epoch=0,expiryTimer;
  // The wizard can mount more than one panel. Refresh only this adapter's
  // connected panels, without retaining detached views or sending a job.
  const panels=new WeakMap();
  function refreshPanels(){
    if(!teacherTools35)return;
    for(const el of document.querySelectorAll('.cw-ms-pair'))panels.get(el)?.();
  }
  function saveSession(entry){
    sessionStorage.setItem(name(),JSON.stringify(entry));
    refreshPanels();
  }
  function checkPhone(){
    if(!teacherPhone&&!teacherTools35)return;
    clearTimeout(expiryTimer);
    const entry=read();
    refreshPanels();
    if(!entry)return;
    if((entry.private34||entry.teacher35||((!teacherPhone||teacherTools35)&&!entry.here&&entry.code))&&entry.until>Date.now()){
      expiryTimer=setTimeout(checkPhone,Math.min(7200000,entry.until-Date.now()));return;
    }
    disconnect();
    document.querySelectorAll('.cw-ms-pair').forEach(el=>{
      el.querySelector('summary').textContent='انتهى ربط أداة الهاتف';
      el.querySelector('[role="status"]').textContent='أعد الربط بعد مراجعة مسودات Microsoft.';
      el.querySelector('input').value='';
      el.querySelector('input').hidden=false;
      el.querySelector('[data-phone-activate]').hidden=false;
      el.querySelector('[data-phone-leave]').hidden=true;
      el.querySelector('p').hidden=false;
      if(!teacherTools35)for(const btn of el.querySelectorAll('[data-pair-desktop]'))btn.hidden=false;
      el.querySelector('[data-receipt]')?.replaceChildren();
      const lookup=el.querySelector('[data-lookup]');if(lookup)lookup.hidden=true;
    });
  }
  if(teacherPhone||teacherTools35){
    window.addEventListener('pageshow',checkPhone);
    document.addEventListener('visibilitychange',checkPhone);
    checkPhone();
  }
  function read(){
    let obj;
    try{obj=JSON.parse(sessionStorage.getItem(name())||'null');}
    catch{return {expired:true};}
    if(obj&&obj.until<Date.now())return {expired:true};
    return obj;
  }
  function erase(){try{sessionStorage.removeItem(name());}catch{}}
  const deskId=()=>name()+':previous';
  async function pair(code){
    if(receiver28||read()?.here||read()?.tag&&!read().complete)throw Error('أنهِ الربط السابق أولًا.');
    const gen=++epoch;
    const ch=await channel28(code,api,owner);
    if(!(await ch.call('check')).online)throw Error('تأكد أن جلسة Microsoft متصلة وأن حساب وِساع والمدرسة متطابقان.');
    if(gen!==epoch)throw Error('أُلغي طلب الربط.');
    if(read()?.code!==code)saveSession({code,until:Date.now()+7200000});
  }
  function disconnect(){
    epoch++;
    document.getElementById('cw-ms-result')?.replaceChildren();
    if(receiver28)try{sessionStorage.removeItem(deskId());}catch{}
    if(receiver28){receiver28.stop();receiver28=null;}
    erase();
    refreshPanels();
  }
  async function listen(show){
    if(receiver28)throw Error('أوقف جلسة الربط الحالية أولًا.');
    if(location.protocol!=='https:'||['localhost','127.0.0.1','[::1]'].includes(location.hostname))throw Error('استخدم رابط وِساع عبر HTTPS لبدء الجلسة السحابية.');
    const gen=++epoch,code=b6428(bytes28(32)),ch=await channel28(code,api,owner);
    const companion=teacherTools35?read():null;
    if(teacherTools35){
      if(!companion?.here||!companion.teacher35||companion.tag&&!companion.complete)
        throw Error('فعّل أداة المعلّم على الكمبيوتر وأنهِ الطلب السابق قبل استقبال الاختبارات.');
      const local=await channel28(companion.code,api,owner);
      const ping=await deviceCall(local,{op:'bind'});
      if(!ping.teacher35||ping.version!==31||read()?.code!==companion.code)throw Error('راجع ربط أداة المعلّم على الكمبيوتر.');
    }else{
      const ping=await localForms28('/health');
      if(ping.version!==28)throw Error('شغّل أداة وساع المحدّثة واربطها بعنوان هذا الموقع.');
    }
    const previous=sessionStorage.getItem(deskId());
    if(previous&&/^[\w-]{32}$/.test(previous)){
      await api('/api/wisaa/forms/relay',{op:'close',room:previous},{signal:AbortSignal.timeout(10000)});
    }
    if(gen!==epoch)throw Error('أُلغي طلب الربط.');
    await ch.call('open');
    if(gen!==epoch){ch.call('close').catch(()=>{});throw Error('أُلغي طلب الربط.');}
    sessionStorage.setItem(deskId(),ch.room);if(!companion)erase();
    const start=Date.now(),until=Math.min(start+7200000,companion?.until??Infinity);
    const state={code,active:true,show,stop(){this.active=false;ch.call('close').catch(()=>{});}};
    receiver28=state;refreshPanels();
    state.show=show;
    const pending=new Map();
    const guard=()=>{ch.valid();if(!state.active||Date.now()>=until||gen!==epoch||companion&&read()?.code!==companion.code)throw Error('توقف الربط.');};
    async function work({id,count}){
      if(!/^[\w-]{32}$/.test(id)||!Number.isInteger(count)||count<1||count>46)throw Error();
      state.show('وصل اختبار من جوالك. نتحقق من الصور والأسئلة…');
      let data='';
      for(let index=0;index<count;index++){
        const part=await ch.call('get',{id,index});guard();
        if(!part.data||part.data.length>524288)throw Error();
        data+=part.data;
      }
      const packet=await ch.open(data,id,'request');
      const draft=companion?packet.draft:packet;
      guard();
      if(draft.schema!=='wisaa.ms.teacher.v25'||typeof draft.createTemplate!=='boolean')throw Error();
      if(companion){
        if(typeof packet.sourceId!=='string'||!/^[\w-]{32}$/.test(packet.sourceId))throw Error();
        teacherSources35.set(draft,packet.sourceId);
      }
      const first=companion?await onDevice(draft,()=>{guard();return true;},state.show,read(),gen,false):await localForms28('/jobs',draft);
      if(!/^[\w-]{32}$/.test(first.id))throw Error();
      state.show('يُنشأ الاختبار في Microsoft. أكمل تسجيل الدخول في نافذة الخدمة إن ظهرت.');
      const deadline=Date.now()+1200000;
      while(Date.now()<deadline){
        guard();
        const job=companion?await first.status():await localForms28('/jobs/'+first.id);
        if(job.id!==first.id||!['queued','running','ready'].includes(job.status))throw Error();
        if(job.status==='ready')return {id,status:'ready',editUrl:job.editUrl,duplicateUrl:draft.createTemplate?job.duplicateUrl:null};
        await delay28(2000);
      }
      throw Error();
    }
    async function loop(){
      while(state.active&&Date.now()<until&&gen===epoch){
        try{
          const job=await ch.call('ping');guard();
          if(job.id){
            const {id}=job;
            // Reserve before any downstream call. A retry can deliver the same
            // encrypted receipt, but can never create a second MS draft.
            if(!pending.has(id))pending.set(id,work(job).catch(()=>({id,status:'failed'})).then(r=>ch.seal(r,id,'result')));
            const data=await pending.get(id);guard();
            await ch.call('finish',{id,data});
            state.show('انتهت المعالجة. راجع النتيجة على الجوال. الربط ما زال يعمل.');
          }else if(state.disrupted){state.disrupted=false;state.show('عاد الاتصال. جاهز لاستقبال الاختبار.');}
        }catch(e){
          if(!state.active)break;
          if([401,403,404].includes(e.status)||owner()!==state.owner)break;
          state.disrupted=true;state.show('انقطع الاتصال مؤقتًا. نتابع المهمة دون إعادة إنشائها.');
        }
        await delay28(3500);
      }
      if(state.active){state.active=false;state.show('انتهت جلسة الربط. أنشئ رمزًا جديدًا.');}
      if(receiver28===state){receiver28=null;refreshPanels();}
    }
    state.owner=owner();loop();return code;
  }
  // V31. Same-device mode is explicit. No probing the phone's ports on load.
  // Only authenticated envelopes go to loopback, including the job receipt.
  async function deviceCall(ch,msg,id=b6428(bytes28(24)),check=ch.valid){
    ch.valid();
    const ownerId=await hash28(utf8.encode(owner()));
    const data=await ch.seal({...msg,owner:ownerId},id,'phone31-request');
    ch.valid();
    let result;
    check();
    try{result=await localForms28('/device31',{id,data});}
    catch(e){
      if(e===410)throw Object.assign(Error('انتهت جلسة أداة الهاتف. راجع المسودات ثم شغّل الأداة من جديد.'),{expired:true});
      if(e===409&&msg.op==='submit')throw Object.assign(Error('سبق قبول طلب لهذا الاختبار. حدّث الصفحة لاستعادة الإيصال والإذن الأصلي من دون إنشاء نسخة أخرى.'),{priorRequest:true});
      if(e===429||e===422)throw e;
      // Query permission only after an explicit connection attempt fails.
      // Older browsers may not expose the loopback permission at all.
      let blocked=false;
      for(const name of ['loopback-network','local-network-access']){
        try{if((await globalThis.navigator?.permissions?.query({name}))?.state==='denied'){blocked=true;break;}}catch{}
      }
      if(blocked)throw Error('منع المتصفح الاتصال بأداة الهاتف. إذا شغّلت الأداة بنفسك، راجع إذن الاتصال المحلي لوِساع في إعدادات الموقع. راجع مسودات Microsoft قبل إعادة الطلب.');
      throw Error('تعذر التحقق من أداة الهاتف. تأكد من رمزها واتصالها المحلي، ثم راجع المسودات قبل تكرار الطلب.');
    }
    ch.valid();
    if(result?.id!==id||typeof result.data!=='string'||result.data.length>(msg.op==='science32'?320000:32768))throw 409;
    return ch.open(result.data,id,'phone31-receipt');
  }
  function teacherReceipt34(entry,reply,started) {
    if(!(reply.private34===true||reply.teacher35===true)|| !Number.isSafeInteger(reply.remainingMs)||reply.remainingMs<=0||reply.remainingMs>7200000)
      throw Error('انتهى ربط أداة المعلّم. راجع مسودات Microsoft.');
    entry.until=Math.min(entry.until,started+reply.remainingMs);
    if(reply.teacher35===true)entry.teacher35=true;
    else entry.private34=true;
    const prev=reply.previous;
    if(!prev)return;
    if(!/^[A-Za-z0-9_-]{32}$/.test(prev.id)||!/^[A-Za-z0-9_-]{32}$/.test(prev.tag)||typeof prev.template!=='boolean')
      throw Error('تعذّر التحقق من إيصال المعلّم. راجع مسودات Microsoft.');
    if(entry.teacher35){
      if(typeof prev.complete!=='boolean'||(prev.sourceId!=null&&!/^[a-zA-Z0-9_-]{32}$/.test(prev.sourceId)))
        throw Error('تعذّر التحقّق من آخر طلب على الهاتف.');
      entry.sourceId=prev.sourceId;entry.complete=prev.complete;
    }
    Object.assign(entry,{tag:prev.tag,id:prev.id,template32:prev.template});
    delete entry.requestId;
  }
  async function here(code){
    if(receiver28||read()?.code)throw Error('أنهِ الربط السابق أولًا.');
    const gen=++epoch,ch=await channel28(code,api,owner);
    const started=Date.now(),reply=await deviceCall(ch,{op:'bind'});
    ch.valid();
    if(gen!==epoch||reply.version!==31)throw Error('تعذر تفعيل أداة هذا الجهاز.');
    const entry={code,until:Date.now()+7200000,here:true};
    if(teacherTools35&&reply.teacher35!==true)throw Error('استخدم أداة المعلّم من رابط التنزيل في هذا المحرّر.');
    if(!teacherTools35&&teacherPhone&&!reply.private34)throw Error('استخدم أداة هاتف المعلّم V34 لهذا المحرّر.');
    if(reply.private34||reply.teacher35)teacherReceipt34(entry,reply,started);
    sessionStorage.setItem(name(),JSON.stringify(entry));checkPhone();
  }
  async function onDevice(draft,current,say,entry,gen,restoreOnly){
    const ch=await channel28(entry.code,api,owner);
    const active=()=>{
      ch.valid();const session=read();
      if(!current()||gen!==epoch||session?.code!==entry.code||!session.here)
        throw Error('تغيّر الحساب أو انتهت جلسة الجوال. راجع المسودات قبل إعادة المحاولة.');
    };
    const tag=await hash28(utf8.encode(JSON.stringify(draft)));
    const save=()=>{active();saveSession(entry);};
    active();
    const latest=read();
    if(latest?.tag!==entry.tag || latest?.requestId!==entry.requestId || latest?.id!==entry.id)
      throw Error('تجري متابعة المهمة نفسها في هذا التبويب.');
    if(restoreOnly&&(entry.tag!==tag||(!entry.id&&!entry.requestId)))throw Error('تعذر مطابقة الطلب المحفوظ. راجع مسوداتك في Microsoft. لم نرسل طلب إنشاء آخر.');
    const sourceId=teacherSources35.get(draft);
    if(entry.teacher35&&!sourceId)throw Error('تعذّر تحديد نسخة الأسئلة. راجع الاختبار مجددًا.');
    if((entry.private34||entry.teacher35&&entry.sourceId===sourceId)&&entry.tag&&entry.tag!==tag)
      throw Error('تختلف الأسئلة أو الأوصاف أو إذن التكرار عن طلبك السابق. استعد اختياراتك الأصلية لمتابعته. لم ننشئ اختبارًا آخر.');
    if(entry.tag!==tag){
      if(entry.tag&&!entry.complete)throw Error('راجع المهمة السابقة قبل تغيير الأسئلة أو إعداد رابط التكرار.');
      delete entry.id;
      delete entry.requestId;
    }
    if(!entry.id){
      let job;
      if(!entry.requestId){
        const requestId=b6428(bytes28(24));
        Object.assign(entry,{tag,requestId,complete:false,template32:draft.createTemplate===true});
        if(entry.teacher35)entry.sourceId=sourceId;
        save(); // A tab reload must recover, not repeat the submit.
        say('نقل الأسئلة والصور إلى أداة الهاتف…');
        try{job=await deviceCall(ch,entry.teacher35?{op:'submit',sourceId,draft}:{op:'submit',draft},requestId,active);}
        catch(e){
          active();
          if(e===429||e===422){
            delete entry.requestId;delete entry.tag;
            save();throw e;
          }
          if(e?.priorRequest&&(entry.private34||entry.teacher35)){
            // Another tab won the race. Recover only its original, approved
            // request. Different contents or permissions must never leak URLs.
            const started=Date.now(),reply=await deviceCall(ch,{op:'bind'},undefined,active);
            if(!reply.previous)throw e;
            teacherReceipt34(entry,reply,started);save();
            if(entry.tag!==tag)throw Error('سبق قبول طلب في تبويب آخر باختيارات مختلفة. ارجع إليه لمراجعة الإيصال.');
            job={id:entry.id,status:'queued'};
          }else if(e?.expired||e?.priorRequest)throw e;
        }
      }
      if(!job){
        active();
        say('نستعيد إيصال المهمة من هذا الهاتف دون إعادة إرسال الأسئلة…');
        try {job=await deviceCall(ch,{op:'recover',requestId:entry.requestId},undefined,active);}
        catch(e){
          if(e?.expired)throw e;
          throw Error('لم يصل إيصال الإنشاء. أبقِ الأداة مفتوحة واضغط الزر مجددًا للاستعلام فقط. راجع مسودات Microsoft قبل إنهاء الربط.');
        }
      }
      active();
      if(!/^[\w-]{32}$/.test(job.id)||!['queued','running','ready','failed'].includes(job.status))throw 409;
      entry.id=job.id;delete entry.requestId;save();
    }
    return {id:entry.id,active,async status(){
      let job;
      for(let attempt=0;attempt<3;attempt++){
        active();
        try{job=await deviceCall(ch,{op:'status',id:entry.id},undefined,active);break;}
        catch(e){
          active();
          if(e?.expired||typeof e==='number'||attempt===2)throw e;
          say('انقطع الاتصال. نستعلم عن حالة المسودة نفسها…');
          await delay28(500*(attempt+1));
        }
      }
      active();
      if(job.id!==entry.id)throw 409;
      if(job.status==='ready'||job.status==='failed'){entry.complete=true;save();}
      return job;
    }};
  }
  async function remote(draft,current,say,restoreOnly=false){
    const gen=epoch,entry=read();
    if(pairedOnly&&!teacherReady())throw Error('اربط جهاز المعلّم قبل الإرسال. لم تُرسل الأسئلة.');
    if(teacherPhone&&!(teacherTools35&&entry?.code&&!entry.here)&&(!(teacherTools35?entry?.teacher35:entry?.private34)||!entry.here))throw Error('فعّل أداة المعلّم على هذا الهاتف أولًا. لم تُرسل الأسئلة.');
    if(entry?.here)return onDevice(draft,current,say,entry,gen,restoreOnly);
    if(restoreOnly)throw Error('انتهت جلسة المتابعة. لم نرسل طلب إنشاء آخر.');
    if(!entry){
      if(teacherTools35||pairedOnly)throw Error('اربط أداة المعلّم أولًا. لم تُرسل الأسئلة.');
      if(!receiver28 && (navigator.userAgentData?.mobile===true || matchMedia('(pointer: coarse) and (max-width: 960px)').matches)){
        throw Error('اربط حساب Microsoft من المسار السحابي أعلاه، أو استخدم Google Forms أو اختبار وِساع الإلكتروني مباشرة من الجوال.');
      }
      return null;
    }
    if(entry.expired)throw Error('انتهى الربط. ألغِ الجلسة ثم أعد تفعيل الأداة.');
    const ch=await channel28(entry.code,api,owner);
    const tag=await hash28(utf8.encode(JSON.stringify(draft)));
    const active=()=>{ch.valid();if(gen!==epoch||!current()||read()?.code!==entry.code)throw Error('تغيّر الربط أو محتوى الاختبار. راجع حسابك قبل إعادة الإرسال.');};
    const save=()=>{active();saveSession(entry);};
    active();
    if(entry.id&&entry.tag!==tag){
      if(!entry.complete)throw Error('توجد مهمة قيد المتابعة لنسخة أخرى. راجع المسودات قبل تغيير الربط.');
      delete entry.id;
    }
    if(!entry.id){
      if(!(await ch.call('check')).online)throw Error('الكمبيوتر غير متصل. افتح تبويب الربط في وِساع على جهازك.');
      const sourceId=teacherSources35.get(draft);
      if(teacherTools35&&!sourceId)throw Error('تعذّر تحديد نسخة الأسئلة. أعد مراجعة الاختبار.');
      const id=b6428(bytes28(24)),data=await ch.seal(teacherTools35?{draft,sourceId}:draft,id,'request');
      const size=512*1024,count=Math.ceil(data.length/size);
      try{
        for(let index=0;index<count;index++){
          active();
          say('نقل الاختبار والصور إلى جهازك • '+(index+1)+' / '+count);
          await ch.call('put',{id,index,count,data:data.slice(index*size,(index+1)*size)});
        }
        Object.assign(entry,{id,tag,count,complete:false,committed:false});save();
      }catch(e){await ch.call('cancel',{id}).catch(()=>{});throw e;}
    }
    if(!entry.complete&&!entry.committed){
      active();
      try{await ch.call('commit',{id:entry.id,count:entry.count});}
      catch(e){
        active();
        if(!(await ch.call('result',{id:entry.id})).data){
          active();await ch.call('commit',{id:entry.id,count:entry.count});
        }
      }
      entry.committed=true;save();
    }
    return {id:entry.id,active,async status(){
      active();const r=await ch.call('result',{id:entry.id});active();
      if(!r.data)return {id:entry.id,status:'running'};
      const job=await ch.open(r.data,entry.id,'result');
      entry.complete=true;save();
      return job;
    }};
  }
  function mount(host,qr){
    const node=(t,text)=>Object.assign(document.createElement(t),{textContent:text||''});
    const prompt='ربط جلسة Microsoft Forms';
    const details=node('details'),summary=node('summary',prompt);
    const help=node('p','اربط جلسة Microsoft Forms الآمنة لحساب المعلم نفسه. لا يلزم تنزيل ملف أو الانتقال إلى جهاز آخر في المسار السحابي المعتمد.');
    const status=node('p'),box=node('div'),actions=node('div');
    const input=node('input');input.type='password';input.dir='ltr';input.autocomplete='off';input.maxLength=43;input.placeholder='رمز الربط الخاص';input.setAttribute('aria-label',input.placeholder);
    const show=text=>{status.textContent=text;};
    status.setAttribute('role','status');
    const btn=(text,fn)=>{
      const b=node('button',text);b.type='button';b.className='cw-btn';
      b.onclick=async()=>{
        if(b.disabled)return;
        for(const item of actions.querySelectorAll('button'))item.disabled=true;
        try{await fn();}
        catch(e){show(b===phone||b===lookup?(e===422?'تحقق من رمز الربط.':e?.message&&/[ء-ي]/.test(e.message)?e.message:'تعذّر التحقق من الجلسة. راجع مسودات Microsoft قبل التكرار.') : e instanceof TypeError||typeof e==='number'?'تعذّر تأكيد الاتصال بالجلسة. تحقّق من تطابق حساب المعلّم والمدرسة.':e.message||'تعذّر الربط.');}
        finally{for(const item of actions.querySelectorAll('button'))item.disabled=false;}
      };return b;
    };
    let lastReceipt;
    const sync=()=>{
      const value=read();
      // Never leave the previous edit or template URL visible for a new
      // owner, device session or job, including the pre-acknowledgment phase.
      const identity=JSON.stringify([name(),value?.code,value?.id,value?.requestId,value?.tag]);
      if(lastReceipt!==identity){
        receipt.replaceChildren();
        if(lastReceipt!==undefined){status.textContent='';input.value='';}
        lastReceipt=identity;
      }
      help.hidden=!!(receiver28||value?.code);
      summary.textContent=receiver28?'الجلسة تستقبل الاختبار':value?.here?'حساب Microsoft مرتبط':value?.code?'جلسة Microsoft مرتبطة':prompt;
      if(!receiver28)box.replaceChildren();
      lookup.hidden=!(value?.teacher35&&value.here&&(value.id||value.requestId));
      if(lookup.hidden)receipt.replaceChildren();
      phone.hidden=input.hidden=join.hidden=listenBtn.hidden=!!(receiver28||value?.code);
      if(teacherTools35)listenBtn.hidden=!!receiver28||!value?.teacher35||!value.here||!!(value.tag&&!value.complete);
      leave.hidden=!(receiver28||value);
      if(receiver28)receiver28.show=show;
      if(value?.expired)show('انتهى الربط. ألغِ الجلسة قبل البدء من جديد.');
    };
    const join=btn('ربط الجلسة',async()=>{const code=input.value.trim();input.value='';await pair(code);sync();show('تم الربط. اضغط «إنشاء اختبار في Microsoft Forms» بعد المراجعة.');});
    const display=async code=>{
      const field=node('input');field.readOnly=true;field.dir='ltr';field.value=code;field.setAttribute('aria-label','رمز الربط');
      const hide=btn('إخفاء الرمز',()=>{box.replaceChildren();});
      box.replaceChildren(node('p','استخدم رمز الربط في جلستك الموثوقة فقط. لا تشاركه مع أحد.'),field,hide);
      const matrix=await qr(location.origin+'/wisaa/create?forms=pair#ms28='+code),n=matrix.getModuleCount();
      const canvas=node('canvas');canvas.width=canvas.height=(n+8)*6;canvas.setAttribute('aria-label','رمز ربط جلسة المعلّم');
      const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#0c3040';
      for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(matrix.isDark(r,c))ctx.fillRect((c+4)*6,(r+4)*6,6,6);
      if(receiver28?.code===code&&field.isConnected)box.prepend(canvas);
    };
    const listenBtn=btn('عرض رمز الربط',async()=>{const code=await listen(show);sync();show('جاهز لاستقبال الاختبار.');await display(code);});
    const leave=btn('إنهاء الربط',()=>{disconnect();box.replaceChildren();sync();show('انتهى الربط في هذه الجلسة.');});
    const phone=btn('تأكيد رمز الربط',async()=>{
      const code=input.value.trim();input.value='';
      await here(code);sync();
      const entry=read();
      show((entry?.private34||entry?.teacher35)&&entry.id?'يوجد طلب سابق. استعد خيارات الأسئلة والأوصاف نفسها ثم اضغط «نتحقق من حالة الطلب».':'تم تفعيل الجلسة. راجع الاختبار ثم اضغط «إنشاء اختبار في Microsoft Forms».');
    });
    // A reader only. Recovering a pending or completed job never calls submit.
    const receipt=node('div');receipt.dataset.receipt='1';
    const lookup=btn('نتحقق من حالة الطلب',async()=>{
      const entry=read(),gen=epoch;
      receipt.replaceChildren();
      if(!entry?.teacher35||!entry.here||!(entry.id||entry.requestId))throw Error('لا يوجد إيصال مرتبط بهذه الجلسة.');
      const ch=await channel28(entry.code,api,owner);
      const active=()=>{
        ch.valid();const current=read();
        if(gen!==epoch||!details.isConnected||current?.code!==entry.code||current.id!==entry.id||
          current.requestId!==entry.requestId||current.tag!==entry.tag)
          throw Error('تغيّرت جلسة المعلّم. أعد التحقق من الإيصال.');
      };
      active();
      const query=entry.id?{op:'status',id:entry.id}:{op:'recover',requestId:entry.requestId};
      const result=await deviceCall(ch,query,undefined,active);
      active();
      if(!/^[a-zA-Z0-9_-]{32}$/.test(result.id)||(entry.id&&result.id!==entry.id)||
        !['ready','queued','running','failed'].includes(result.status))throw Error('تعذّر التحقق من الإيصال.');
      entry.id=result.id;delete entry.requestId;
      entry.complete=['failed','ready'].includes(result.status);
      saveSession(entry);
      if(!entry.complete){show('جارٍ الإنشاء — ما زال طلبك قيد التنفيذ. أعد التحقق بعد قليل.');return;}
      if(result.status==='failed'){show('لم يكتمل الطلب السابق. راجع مسودات Microsoft قبل البدء من جديد.');return;}
      const edit=microsoftLink29(result.editUrl);
      const link=(url,title)=>Object.assign(node('a',title),{href:url.href,rel:'noopener noreferrer',target:'_blank',className:'cw-btn'});
      show('تم التحقق من المسودة السابقة.');
      receipt.append(link(edit,'فتح الاختبار'));
    });
    lookup.dataset.lookup='1';lookup.hidden=true;
    join.dataset.pairDesktop=listenBtn.dataset.pairDesktop='1';
    phone.dataset.phoneActivate='1';
    leave.dataset.phoneLeave='1';
    if(teacherPhone&&teacherTools35)actions.append(input,join,phone);
    else actions.append(input,phone);
    if(!teacherPhone)actions.append(join,listenBtn);
    if(teacherTools35)actions.append(lookup);
    actions.append(leave);
    details.className='cw-ms-pair';details.append(summary,help,actions,status,box);
    if(teacherTools35){
      panels.set(details,sync);
      details.classList.add('cw-ms-tools');
      details.append(receipt);
    }
    host.append(details);sync();
    if(receiver28){
      const reveal=btn('إظهار رمز الربط',()=>receiver28&&display(receiver28.code));
      actions.append(reveal);leave.addEventListener('click',()=>reveal.remove());
    }
  }
  async function science32(){
    const entry=read(), gen=epoch;
    if(!entry?.here)throw Error('فعّل الأداة على هذا الهاتف.');
    const ch=await channel28(entry.code,api,owner);
    const active=()=>{if(epoch!==gen||read()?.code!==entry.code)throw Error('انتهت الجلسة.');};
    const startedAt=Date.now();
    const response=await deviceCall(ch,{op:'science32'},undefined,active);
    active();
    const prev=response.previous;
    if(prev){
      if(!/^[\w-]{32}$/.test(prev.id)||!/^[\w-]{32}$/.test(prev.tag)||typeof prev.template!=='boolean')
        throw Error('تعذّر التحقق من إيصال الاختبار السابق. راجع مسودات Microsoft.');
      Object.assign(entry,{tag:prev.tag,id:prev.id,template32:prev.template});
      delete entry.requestId;
    }
    if(Number.isSafeInteger(response.remainingMs))entry.until=Math.min(entry.until,startedAt+response.remainingMs);
    if(entry.until<=Date.now())throw Error('انتهت مدة الربط. راجع مسودات Microsoft.');
    sessionStorage.setItem(name(),JSON.stringify(entry));
    return {questions:response.questions,started:!!entry.tag,complete:!!entry.complete,template:entry.template32===true,until:entry.until};
  }
  function teacherReady(){
    checkPhone();
    const entry=read();
    if(pairedOnly&&(!owner()||!entry?.code||!Number.isSafeInteger(entry.until)||entry.until<=Date.now()))return false;
    if(pairedOnly&&!teacherTools35&&!teacherPhone)return true;
    return !!(entry?.here?(teacherTools35 ? entry.teacher35 : entry.private34):teacherTools35&&entry?.code&&entry.until>Date.now());
  }
  return {remote,mount,pair,here,disconnect,science32,teacherReady,teacherTools35,pairedOnly,version:()=>epoch};
}

async function localForms28(path,body){
  const res=await fetch('http://127.0.0.1:8765'+path,{method:body?'POST':'GET',cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000),headers:{'X-Wisaa-Client':'forms-v24',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  if(!res.ok)throw res.status;
  return res.json();
}

export const MS_FORMS_STATES=Object.freeze({
  connect:'ربط حساب Microsoft',
  ready:'إنشاء اختبار في Microsoft Forms',
  creating:'جارٍ الإنشاء',
  checking:'نتحقق من حالة الطلب',
  open:'فتح الاختبار',
});

export async function sendToForms(draft,out,current,devices){
  const say=message=>{if(current()&&out.textContent!==message)out.textContent=message;};
  const link=microsoftLink29;
  const node=(tag,label)=>{let e=document.createElement(tag);e.textContent=label;return e;};
  try{
    devices?.onState?.('creating');
    say(MS_FORMS_STATES.creating+'…');
    const title=draft.title+(draft.formCode?' • نموذج '+draft.formCode:'');
    if(title.length>90||(draft.description||'').length>1700)throw Error('اختصر عنوان الاختبار إلى ٩٠ محرفًا شاملًا رمز النموذج والوصف إلى ١٧٠٠ محرف.');
    const remote=await devices?.remote(draft,current,say);
    if(!current())return;
    if(!remote&&(!devices||devices.pairedOnly||devices.teacherTools35))throw Error('تعذّر تأكيد الربط. لم تُرسل الأسئلة.');
    const first=remote||await localForms28('/jobs',draft),id=first.id;
    if(typeof id!=='string'||!/^[\w-]{32}$/.test(id))throw 409;
    const started=Date.now();
    while(current()){
      const job=remote?await remote.status():await localForms28('/jobs/'+id);
      if(!current())return;
      if(remote)remote.active();
      if(job.id!==id||!['ready','running','queued','failed'].includes(job.status))throw 409;
      if(job.status==='failed')throw 409;
      if(job.status==='ready'){
        const edit=link(job.editUrl);
        const template=!devices?.cloud&&draft.createTemplate&&job.duplicateUrl?link(job.duplicateUrl,true):null;
        if(template&&template.searchParams.get('id')!==edit.searchParams.get('id'))throw 409;
        const open=(url,label)=>Object.assign(node('a',label),{href:url.href,target:'_blank',rel:'noopener noreferrer'});
        let autoOpened=false;
        if(devices?.autoOpen===true&&typeof window!=='undefined'&&typeof window.open==='function'){
          try{const w=window.open(edit.href,'_blank','noopener,noreferrer');autoOpened=Boolean(w&&!w.closed);}catch{}
        }
        devices?.onState?.('open',{editUrl:edit.href,id,autoOpened,questions:draft.questions.length,totalPoints:draft.totalPoints});
        out.replaceChildren(node('strong','تم التحقق من '+draft.questions.length+' أسئلة • '+draft.totalPoints+' درجة'),open(edit,MS_FORMS_STATES.open));
        if(devices?.autoOpen===true&&!autoOpened){
          out.append(node('span','منع المتصفح الفتح التلقائي — اضغط «فتح الاختبار» لفتح مسودتك.'));
        }
        if(template){
          out.append(node('p','تنبيه: كل حامل لرابط التكرار يمكنه نسخ الاختبار بمفتاحه. إلغاء الاختيار لا يوقف الرابط السابق. قد تفتح Microsoft قبول الاستجابات تلقائيًا في النسخة الجديدة؛ أغلقها فورًا وراجع حقلي الاسم والصف وإيقاف إظهار النتائج تلقائيًا. أرسل للطلاب رابط الإجابة فقط.'));
          let btn=node('button','نسخ رابط التكرار للمعلم');btn.type='button';btn.id='cw-ms-copy';
          const msg=node('span','');
          btn.onclick=async()=>{
            if(!current())return;
            if(remote){try{remote.active();}catch{return;}}
            try{await navigator.clipboard.writeText(template.href);msg.textContent='نُسخ رابط التكرار للمعلم.';}
            catch{let field=node('input','');field.readOnly=true;field.value=template.href;field.setAttribute('aria-label','رابط التكرار للنسخ اليدوي');msg.replaceChildren(field);field.select();}
          };
          out.append(btn,open(template,'فتح صفحة التكرار'),msg);
        }else if(draft.createTemplate)out.append(node('span','حُفظ الاختبار كمسودة خاصة دون إصدار رابط تكرار تلقائي.'));
        return;
      }
      if(Date.now()-started>1200000){
        devices?.onState?.('checking',{id});
        say(MS_FORMS_STATES.checking+' — انتهت فترة المتابعة. قد تستمر المهمة. راجع حسابك قبل إعادة المحاولة.');
        return;
      }
      say(MS_FORMS_STATES.creating+'…');
      await new Promise(r=>setTimeout(r,1800));
    }
  }catch(e){
    if(e?.uncertainSubmit)devices?.onState?.('checking',{sourceId:e.sourceId||''});
    say(e?.message&&/[ء-ي]/.test(e.message)?e.message:devices?.cloud?MS_FORMS_STATES.checking+' — تعذّر تأكيد المسودة السحابية. افحص حساب Microsoft قبل إعادة المحاولة.':e===409?'لم تكتمل المطابقة. راجع مسودات Microsoft قبل إعادة المحاولة.':e===422?'راجع الدرجات والخيارات ومفاتيح الإجابة.':e===429?'قائمة المهام ممتلئة. انتظر حتى تنتهي المهمة الحالية.':'تعذّر تأكيد الاتصال بمسار Microsoft. لم تُرسل الأسئلة. راجع مسوداتك قبل إعادة الطلب.');
  }
}

/** Teacher-only projection of an already reviewed wizard selection. */
function ms25Check(ok, message) { if (!ok) throw new Error(message); }
function ms25Text(value, limit=300) {
  ms25Check(typeof value==='string'||Number.isFinite(value),'تأكد من النص والمفتاح.');
  const s=String(value);
  ms25Check([...s].length<=limit && s===s.trim() && /[^\s\p{M}ـ]/u.test(s) && !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(s),'نص فارغ أو طويل أو يتضمن أسطرًا أو محارف خفية.');
  return s;
}
const ms25Sig=s=>s.normalize('NFC').replace(/\s+/gu,' ');
const ms25Present=x=>x!=null&&x!==''&&(!Array.isArray(x)||x.length>0);
function ms25CheckDescription(value) {
  if(!ms25Present(value))return;
  const text=ms25Text(value,1000).normalize('NFKC').replace(/[\p{M}ـ]/gu,'');
  ms25Check(!/(?:الإجابة|الاجابة|الجواب|الحل|answer|solution)(?:\s+(?:الصحيحة|الصحيح|correct|key))?\s*[:=]|[✓✔]/iu.test(text),'أزل تلميح الإجابة من وصف الصورة.');
}
function ms25Source(q) {
  const m=q.media;
  if (ms25Present(m)) ms25Check(typeof m==='object'&&!Array.isArray(m)&&(!m.type||m.type==='image')&&(m.src||m.img||m.image||m.svg),'تحتاج الوسائط إلى صورة واحدة.');
  const sources=[m?.src,m?.img,m?.image,m?.svg,q.image,q.img,q.svg].filter(ms25Present);
  ms25Check(new Set(sources).size<=1&&sources.every(x=>typeof x==='string'),'راجع مصادر صورة السؤال.');
  return sources[0];
}
function ms25Raster(src) {
  ms25Check(src.length<=5592440 && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(src),'الصورة المطلوبة PNG أو JPEG حتى ٤ ميغابايت.');
  const b=src.split(',')[1],raw=atob(b);
  ms25Check(raw.length<=4194304&&btoa(raw)===b&&(src.startsWith('data:image/png;')?raw.startsWith('\x89PNG\r\n\x1a\n'):raw.startsWith('\xff\xd8\xff')),'راجع نوع الصورة وحجمها.');
  return src;
}
function ms25List(list,prefix='opt_') {
  ms25Check(Array.isArray(list)&&list.length>=2&&list.length<=10,'اختر بين بديلين وعشرة.');
  const labels=[],ids=[];
  for (const item of list) {
    if(typeof item==='object')ms25Check(item&&Object.keys(item).every(k=>['id','text'].includes(k)),'البدائل تتطلب نصًا فقط دون صور أو تنسيقات إضافية.');
    labels.push(ms25Text(item?.text??item));
    ids.push(ms25Text(item?.id??prefix+labels.length));
  }
  for(const a of [labels,ids])ms25Check(new Set(a.map(ms25Sig)).size===a.length,'تكرار في البدائل أو المعرّفات.');
  function resolve(k) {
    const s=ms25Sig(ms25Text(k));
    const indexes=ids.map((id,i)=>ms25Sig(id)===s||ms25Sig(labels[i])===s?i:-1).filter(i=>i>=0);
    ms25Check(indexes.length===1,'المفتاح غير موجود أو ملتبس.');
    return indexes[0];
  }
  return {labels,ids,resolve};
}
export function buildMs25(input) {
  ms25Check(input?.includeKey===true,'يلزم اختيار مفتاح المعلم.');
  const {questions:raw,formCode=''}=input;
  const preserveChoiceImages=input.preserveChoiceImages===true||input.runnerProfile==='forms-multi-v2';
  ms25Check(['','أ','ب','ج','د','A','B','C','D'].includes(formCode)&&Array.isArray(raw)&&raw.length&&raw.length<=100,'راجع رمز النموذج وعدد الأسئلة.');
  const title=ms25Text(input.title,preserveChoiceImages?120:90);
  const d=input.description??[input.subject,input.grade,formCode?'نموذج '+formCode:''].filter(ms25Present).join(' • ');
  const description=d===''?'':ms25Text(d,2000);
  const questions=[],seen=new Set(),ids=new Set();
  const maxImgTotal=preserveChoiceImages?15*1024*1024:12582912;
  let totalPoints=0,imageSize=0;
  function append(row){
    const sig=JSON.stringify([ms25Sig(ms25Text(row.title,1000)),row.image||null,row.optionImages||null]);
    ms25Check(!seen.has(sig)&&questions.length<98,'سؤال مكرر أو أكثر من ٩٨ بندًا بعد حجز حقلين لاسم الطالب والصف.');
    seen.add(sig);
    if(row.image) ms25Check((imageSize+=row.image.length)<=maxImgTotal,'تجاوزت الصور الحد الإجمالي.');
    if(Array.isArray(row.optionImages))for(const img of row.optionImages){if(img)ms25Check((imageSize+=img.length)<=maxImgTotal,'تجاوزت صور الخيارات الحد الإجمالي.');}
    questions.push(row);
    totalPoints+=row.points;
  }
  for(const [i,q] of raw.entries())try{
    const warnings=q?.reviewWarnings??[];
    const reviewed=input.reviewed===true;
    const statistics=['answer_key_dominance','answer_key_periodicity','answer_key_run','answer_length_pattern'];
    ms25Check(q&&(!q.needsHumanReview||reviewed)&&Array.isArray(warnings)&&warnings.every(x=>reviewed&&statistics.includes(x))&&!['rejected','blocked'].includes(q.reviewStatus),'أكمل مراجعة السؤال وأزل تنبيهات المحتوى أولًا.');
    if(q.id!=null){const id=ms25Text(q.id);ms25Check(!ids.has(id),'معرّف مكرر.');ids.add(id);}
    const {points,type,answerKey:k}=q;
    ms25Check(Number.isInteger(points)&&points>=1&&points<=100,'يلزم عدد صحيح للدرجة بين ١ و١٠٠.');
    if(type==='multi_select'){
      // gradeResponse defaults to partial credit. A Forms multi key cannot encode that policy.
      const mode=input.policy?.scoringMode??input.scoringMode;
      const credit=input.policy?.partialCredit;
      ms25Check((q.scoringMode==='exact'||mode==='exact'||credit===false)
        &&[q.scoringMode,mode].every(v=>v==null||v==='exact')&&(credit==null||credit===false),
        'لا يضمن Microsoft Forms الدرجة الجزئية في الاختيار المتعدد. أبقِ السؤال في وساع أو اعتمد المطابقة التامة صراحةً قبل النقل.');
    }
    const extra=['audio','subQuestions','nodes','startNode','categories','labelBank','cells','strokeHint','video','images','attachments','mathML','html','table','figure'];
    if(type!=='matching')extra.push('items','targets','matchLeft','matchRight');
    ms25Check(!extra.some(f=>ms25Present(q[f]))&&(!q.passageId||q.passage)&&!q.unit&&!q.tolerance&&!['partial','partial_credit'].includes(q.scoringMode),'لا يمكن نقل المحتوى أو قواعد التصحيح كاملة.');
    const parts=[q.sectionTitle,q.sectionInstructions];
    if(ms25Present(q.sectionWordBank)){
      ms25Check(Array.isArray(q.sectionWordBank),'راجع بنك الكلمات.');
      parts.push(q.sectionWordBank.map(x=>ms25Text(x)).join('، '));
    }
    ms25CheckDescription(q.media?.caption);
    parts.push(q.passage,ms25Text(q.stem,1000),q.media?.caption);
    const stem=ms25Text(parts.filter(ms25Present).map(x=>ms25Text(x,1000)).join(' — '),1000);
    const src=ms25Source(q);
    ms25Check(type!=='image_completion'||src,'أرفق الصورة المطلوبة.');
    const base={title:stem,points,...(src?{image:ms25Raster(src)}:{})};
    const hasOptions=ms25Present(q.options);
    const choice=['mcq','true_false','multi_select'].includes(type)||(['missing_letter','harakat_practice'].includes(type)&&hasOptions);
    if(choice){
      ms25Check(!ms25Present(q.acceptedAnswers),'تتعارض الإجابات النصية مع البدائل.');
      const tf=type==='true_false',multi=type==='multi_select';
      const {labels,resolve,ids:optIds}=ms25List(tf&&!hasOptions?['صواب','خطأ']:q.options);
      let keys;
      if(tf){
        const bool=s=>/^(صواب|صحيح|صح|true)$/iu.test(s)?true:/^(خطأ|خطا|false)$/iu.test(s)?false:null;
        const flags=labels.map(bool);
        ms25Check(flags.length===2&&flags.includes(true)&&flags.includes(false),'راجع عبارتي الصواب والخطأ.');
        keys=[typeof k==='boolean'?flags.indexOf(k):resolve(k)];
      } else if(multi){
        ms25Check(Array.isArray(k)&&k.length>=2,'اختر إجابتين صحيحتين على الأقل.');
        keys=Array.from(k,resolve);
      } else keys=[resolve(k)];
      ms25Check(new Set(keys).size===keys.length&&(q.correctIndex==null||keys.includes(q.correctIndex))&&(q.correctOptionId==null||keys.includes(optIds.indexOf(q.correctOptionId))),'تعارض أو تكرار في مفتاح الإجابة.');
      let optImgs;
      if(preserveChoiceImages&&Array.isArray(q.optionImages)&&q.optionImages.length===labels.length&&q.optionImages.some(Boolean)){
        optImgs=q.optionImages.map(x=>x?ms25Raster(x):null);
      }
      append({...base,type:multi?'multi':'choice',options:labels,key:multi?keys:keys[0],...(optImgs?{optionImages:optImgs}:{})});
      continue;
    }
    ms25Check(!hasOptions&&q.correctIndex==null&&q.correctOptionId==null,'بدائل غير متوقعة.');
    if(type==='matching'){
      ms25Check(input.splitMatching===true,'فعّل تحويل التوصيل إلى أسئلة مستقلة الدرجات.');
      ms25Check((!(q.items&&q.matchLeft)||JSON.stringify(q.items)===JSON.stringify(q.matchLeft))&&(!(q.targets&&q.matchRight)||JSON.stringify(q.targets)===JSON.stringify(q.matchRight))&&!ms25Present(q.acceptedAnswers),'تعارض في بيانات التوصيل.');
      const left=ms25List(q.items??q.matchLeft,'m'),right=ms25List(q.targets??q.matchRight,'t');
      const n=left.labels.length;
      ms25Check(points%n===0&&k&&typeof k==='object'&&!Array.isArray(k)&&Object.keys(k).length===n,'راجع مفتاح التوصيل وقابلية توزيع درجاته بالتساوي.');
      const keys=new Map();
      for(const [a,b] of Object.entries(k))keys.set(left.resolve(a),right.resolve(b));
      ms25Check(keys.size===n&&new Set(keys.values()).size===n,'تكرار في علاقات التوصيل.');
      left.labels.forEach((label,j)=>append({...base,type:'choice',title:stem+' — '+label,options:[...right.labels],key:keys.get(j),points:points/n}));
    }else if(['essay','guided_writing','rewrite'].includes(type)){
      ms25Check(!ms25Present(k)&&!ms25Present(q.acceptedAnswers),'المقال يصحح يدويًا، افصل المفتاح عن السؤال.');
      append({...base,type:'essay',options:[],key:null});
    }else{
      ms25Check(['short_answer','fill_blank','image_completion','missing_letter','numeric','counting'].includes(type),'نوع السؤال غير مدعوم في هذا التحويل.');
      const accepted=q.acceptedAnswers??[];
      ms25Check(Array.isArray(accepted)&&ms25Present(k),'راجع الإجابات المقبولة.');
      const unique=new Map();
      for(const v of [...(Array.isArray(k)?k:[k]),...accepted]){const text=ms25Text(v);unique.set(ms25Sig(text),text);}
      if(['numeric','counting'].includes(type)){
        for(const value of [...unique.values()]){
          const latin=value.replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/٫/g,'.');
          if(!/^-?[0-9]+(?:\.[0-9]+)?$/.test(latin))continue;
          const ar=latin.replace(/[0-9]/g,c=>'٠١٢٣٤٥٦٧٨٩'[c]).replace('.','٫');
          unique.set(latin,latin);unique.set(ar,ar);
        }
      }
      ms25Check(unique.size>=1&&unique.size<=10,'راجع عدد الإجابات المقبولة.');
      append({...base,type:'short',options:[],key:[...unique.values()]});
    }
  }catch(e){throw new Error('السؤال '+(i+1)+' — '+e.message);}
  ms25Check(input.totalPoints==null||input.totalPoints===totalPoints,'مجموع الدرجات غير متطابق.');
  return {schema:'wisaa.ms.teacher.v25',title,description,totalPoints,formCode,teacherReviewRequired:true,liveVerified:false,questions};
}

async function ms25Image(src) {
  if(/^data:image\/(png|jpeg);base64,/.test(src))return ms25Raster(src);
  if(/^\/(?!\/)[A-Za-z0-9/_-]+(?:\.[A-Za-z0-9_-]+)*\.(?:svg|png|jpe?g)$/i.test(src)){
    const response=await fetch(src,{redirect:'error',mode:'same-origin',signal:AbortSignal.timeout(12000)});
    ms25Check(response.ok&&Number(response.headers.get('Content-Length'))<=4194304,'تعذّر تحميل الصورة المحلية.');
    const reader=response.body.getReader(),chunks=[];
    let size=0;
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      if((size+=value.length)>4194304){await reader.cancel();throw new Error('حجم الصورة كبير.');}
      chunks.push(value);
    }
    const blob=new Blob(chunks);
    if(!/\.svg$/i.test(src)){
      const bytes=new Uint8Array(await blob.arrayBuffer());
      let binary='';
      for(let i=0;i<size;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
      return ms25Raster('data:image/'+(/\.png$/i.test(src)?'png':'jpeg')+';base64,'+btoa(binary));
    }
    src=await blob.text();
  }
  ms25Check(src.length<=400000,'الرسم أكبر من الحد المسموح.');
  if(src.startsWith('data:image/svg+xml;base64,'))src=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(src.split(',')[1]),c=>c.charCodeAt(0)));
  const msg='الرسم يتطلب صورة PNG أو JPEG بدلًا من هذا التنسيق.';
  ms25Check(/^\s*<svg\s/.test(src)&&!/<[!?]/.test(src),msg);
  const doc=new DOMParser().parseFromString(src,'image/svg+xml'),root=doc.documentElement;
  ms25Check(root.localName==='svg'&&doc.querySelectorAll('*').length<=2000,msg);
  for(const el of doc.querySelectorAll('*')){
    ms25Check(el.namespaceURI==='http://www.w3.org/2000/svg'&&/^(svg|g|rect|circle|ellipse|line|path|polygon|polyline|text|tspan|title|desc)$/.test(el.tagName),msg);
    for(const {name,value} of el.attributes){
      ms25Check(/^(xmlns|viewBox|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|width|height|d|points|fill|stroke|stroke-width|stroke-linecap|stroke-linejoin|stroke-dasharray|opacity|fill-opacity|transform|font-family|font-size|font-weight|text-anchor|direction|dominant-baseline)$/.test(name)&&!/url|\\/i.test(value),msg);
      if(['fill','stroke'].includes(name))ms25Check(/^(#[a-f\d]{3,8}|[a-z]+)$/i.test(value),msg);
    }
  }
  const dims=(root.getAttribute('viewBox')||'').trim().split(/[\s,]+/).map(Number);
  const [,,w,h]=dims;
  ms25Check(dims.length===4&&dims.every(Number.isFinite)&&w>0&&h>0&&Math.max(w/h,h/w)<=12,msg);
  const canvas=document.createElement('canvas'),scale=1280/Math.max(w,h);
  canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
  root.setAttribute('width',canvas.width);root.setAttribute('height',canvas.height);
  const img=new Image();
  img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(root));
  await img.decode();
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0);
  return ms25Raster(canvas.toDataURL('image/png'));
}
// Bind each image to a visible ordinal in a single question PNG. The labels stay
// attached to their figures when Forms shuffles choices. Never publish private
// alt metadata or IDs. A teacher-authored caption travels as visible text.
async function msChoicePanel(q,stemImage) {
  const original=q.options;
  ms25Check(['mcq','multi_select'].includes(q.type)&&original.length>=2&&original.length<=10,'راجع نوع السؤال وعدد البدائل المصوّرة.');
  const sources=original.map(o=>ms25Source(o));
  const ids=[],labels=[],tiles=[],seen=new Set(),imageOnly=new Set();
  const choices=original.map((o,i)=>{
    if(typeof o==='object')ms25Check(o&&Object.keys(o).every(k=>['id','text','media','img','image','svg'].includes(k)),'تنسيق إضافي في أحد البدائل. راجعه قبل التحويل.');
    const id=ms25Text(o?.id??'opt_'+(i+1));
    const t=typeof o==='object'?o.text:o;
    const text=sources[i]&&(t==null||t==='')?'':ms25Text(t);
    ids.push(id);labels.push(text);
    if(!sources[i])return {id,text};
    const n=String(i+1).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
    ms25CheckDescription(o?.media?.caption);
    if(!text){
      ms25Check(!imageOnly.has(sources[i]),'البديل المصوّر مكرر.');
      imageOnly.add(sources[i]);
    }
    const sig=JSON.stringify([sources[i],ms25Sig(text),o?.media?.caption||'']);
    ms25Check(!seen.has(sig),'البديل المصوّر مكرر.');
    seen.add(sig);
    tiles.push({src:sources[i],n});
    const name='الشكل '+n;
    return {id,text:ms25Text([...new Set([name,text,o?.media?.caption].filter(ms25Present).map(v=>ms25Text(v)))].join(' — '))};
  });
  ms25Check(new Set(ids.map(ms25Sig)).size===ids.length,'معرّف بديل مكرر.');
  function find(key) {
    const s=ms25Sig(ms25Text(key));
    const hits=ids.filter((id,i)=>ms25Sig(id)===s||ms25Sig(labels[i])===s);
    ms25Check(hits.length===1,'حدّد مفتاح البديل المصوّر دون التباس.');
    return hits[0];
  }
  if(q.type==='multi_select'){
    ms25Check(Array.isArray(q.answerKey),'راجع مفتاح الاختيار المتعدد.');
    q.answerKey=q.answerKey.map(find);
  }else{
    const key=ms25Present(q.answerKey)?q.answerKey:(q.correctOptionId??ids[q.correctIndex]);
    q.answerKey=find(key);
    for(const k of [q.key,q.correct,q.c])if(Number.isInteger(k))ms25Check(ids[k]===q.answerKey,'مفتاح الصورة مختلف عن موضع الإجابة.');
  }
  q.options=choices;
  ms25Check(typeof document!=='undefined','البدائل تتطلب نصًا فقط دون صور خارج المتصفح. افتح الاختبار في وساع لتجهيز الصور.');
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
  const cols=tiles.length===1?1:tiles.length<=6?2:3;
  const width=1440,rows=Math.ceil(tiles.length/cols),top=stemImage?620:0;
  const w=width/cols,h=Math.min(620,Math.floor((2048-top)/rows));
  canvas.width=width;canvas.height=top+rows*h;
  ctx.fillStyle='#fff';ctx.fillRect(0,0,width,canvas.height);
  async function paint(src,x,y,a,b) {
    const img=new Image();
    img.src=src;
    try{await img.decode();}catch{throw Error('تعذّر قراءة إحدى الصور. أعد إرفاقها.');}
    const {naturalWidth:u,naturalHeight:v}=img;
    ms25Check(u*v<=12000000&&Math.max(u,v)<=6144,'أبعاد الصورة كبيرة.');
    const k=Math.min(a/u,b/v);
    const dw=Math.round(u*k),dh=Math.round(v*k);
    ms25Check(Math.min(dw,dh)>=12,'راجع أبعاد الصورة لتبقى مقروءة.');
    const dx=Math.round(x+(a-dw)/2),dy=Math.round(y+(b-dh)/2);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(img,dx,dy,dw,dh);
    const pixels=ctx.getImageData(dx,dy,dw,dh).data;
    ms25Check(pixels.some(b=>b<248),'إحدى صور السؤال أو بدائله فارغة.');
  }
  if(stemImage)await paint(stemImage,16,12,width-32,top-24);
  for(const [j,tile] of tiles.entries()){
    const count=Math.min(cols,tiles.length-Math.floor(j/cols)*cols);
    const x=width-(cols-count)*w/2-w*(1+j%cols),y=top+h*Math.floor(j/cols);
    ctx.strokeStyle='#a9c2ca';ctx.lineWidth=3;ctx.strokeRect(x+9,y+9,w-18,h-18);
    ctx.fillStyle='#09685c';ctx.beginPath();ctx.arc(x+w/2,y+54,35,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#fff';ctx.font='bold 45px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(tile.n,x+w/2,y+55,62);
    await paint(await ms25Image(tile.src),x+22,y+99,w-44,h-121);
  }
  return ms25Raster(canvas.toDataURL('image/png'));
}
// Called only for the browser pilot, before recording a write intent.
 // Rasterize locally to strip private metadata and retain every displayed pixel.
 // No cropping, lossy resizing, remote fetch, or automatic split/retry.
async function fitChoicePilot(draft) {
  let pixels=0;
  const titles=new Set();
  for(const [i,q] of draft.questions.entries()){
    const label='السؤال '+(i+1)+' — ';
    ms25Check(q.type==='choice',label+'المشغّل التجريبي يدعم أسئلة اختيار بإجابة واحدة فقط. لم يُرسل الاختبار.');
    const title=q.title.normalize('NFC').replace(/\s+/gu,' ');
    ms25Check(!titles.has(title)&&!/^(?:اسم الطالب(?: الكامل)?|الصف والشعبة|student name)$/iu.test(title),label+'ميّز عنوان السؤال عن بقية الأسئلة وحقول الهوية. لم يُرسل الاختبار.');
    titles.add(title);
    if(!q.image)continue;
    const image=new Image();
    image.src=ms25Raster(q.image);
    try{await image.decode()}catch{throw Error(label+'تعذّرت قراءة الصورة. لم يُرسل الاختبار.')}
    const w=image.naturalWidth,h=image.naturalHeight;
    pixels+=w*h;
    ms25Check(w>0&&h>0&&Math.max(w,h)<=6144&&w*h<=12000000&&pixels<=24000000,
      label+'تجاوزت أبعاد الصور حدّ التجربة. استخدم صورة أصغر. لم يُرسل الاختبار.');
    const canvas=document.createElement('canvas');
    try{
      canvas.width=w;canvas.height=h;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(image,0,0);
      const png=canvas.toDataURL('image/png');
      ms25Check(png.startsWith('data:image/png;base64,'),label+'تعذّر تحويل الصورة. لم يُرسل الاختبار.');
      q.image=png;
    }finally{canvas.width=canvas.height=1}
  }
  // Include the gateway's two fixed ASCII identifiers and UTF-8 Arabic text.
  const wire={id:'0'.repeat(64),sourceId:'0'.repeat(32),draft:{...draft,createTemplate:false}};
  ms25Check(utf8.encode(JSON.stringify(wire)).length<=700000,
    'تجاوز حجم الطلب ٧٠٠ ألف بايت بعد تحويل الصور. استخدم صورًا أصغر أو قسّم الاختبار. لم يُرسل أي سؤال.');
}

export async function prepareMs25(input) {
  ms25Check(input?.includeKey===true&&Array.isArray(input.questions)&&input.questions.length<=100,'تحقق من مفتاح المعلم والأسئلة.');
  const snapshot=structuredClone(input);
  let size=0;
  for(const [i,q] of snapshot.questions.entries())try{
    // Only copy descriptions reviewed explicitly for students. Never send
    // source, page numbers, filenames or other teacher-only image metadata.
    if(input.studentImageDescriptions===true){
      const labels=new Set();
      for(const item of [q,...(Array.isArray(q.options)?q.options:[])]){
        if(!item?.media||!ms25Source(item))continue;
        const m=item.media;
        const alt=ms25Text(String(m.alt||m.caption||'').trim(),240);
        ms25CheckDescription(alt);
        if(item!==q&&!String(item.text||'').trim()){
          const label=alt.normalize('NFKC').replace(/[\p{M}ـ]/gu,'').toLowerCase().replace(/\s+/g,' ');
          ms25Check(!labels.has(label),'ميّز أوصاف البدائل المصوّرة.');
          labels.add(label);
        }
        m.caption=[...new Set([m.caption,alt].filter(ms25Present))].join(' — ');
      }
    }
    const src=ms25Source(q);
    const panel=Array.isArray(q.options)&&q.options.some(o=>o&&ms25Source(o));
    const preserveChoice=input.runnerProfile==='forms-multi-v2'||input.preserveChoiceImages===true;
    if(src||panel){
      const first=src&&await ms25Image(src);
      if(panel&&preserveChoice){
        const optionImages=[];
        q.options=await Promise.all(q.options.map(async(o,j)=>{
          const oSrc=o&&ms25Source(o);
          const id=ms25Text(o?.id??'opt_'+(j+1));
          const rawText=typeof o==='object'?o.text:o;
          const caption=o?.media?.caption;
          const label=(rawText==null||String(rawText).trim()==='')?('الخيار '+(j+1)):ms25Text(rawText);
          const text=caption?ms25Text(label+' — '+caption):label;
          if(oSrc){
            const imgData=await ms25Image(oSrc);
            ms25Check((size+=imgData.length)<=15*1024*1024,'مجموع أحجام صور الخيارات كبير.');
            optionImages.push(imgData);
          }else optionImages.push(null);
          return {id,text};
        }));
        q.optionImages=optionImages;
        if(first){
          ms25Check((size+=first.length)<=15*1024*1024,'مجموع أحجام الصور كبير.');
          q.media={type:'image',src:first,caption:q.media?.caption};
        }else delete q.media;
        delete q.image; delete q.img; delete q.svg;
      }else{
        const image=panel?await msChoicePanel(q,first):first;
        ms25Check((size+=image.length)<=12582912,'مجموع أحجام الصور كبير.');
        q.media={type:'image',src:image,caption:q.media?.caption};
        delete q.image; delete q.img; delete q.svg;
      }
    }
  }catch(e){throw new Error('السؤال '+(i+1)+' — '+e.message);}
  const prepared=buildMs25(snapshot);
  if(input.teacherTools35===true&&input.runnerProfile==='synthetic-choice-png-v1')await fitChoicePilot(prepared);
  if(input.teacherTools35===true){
    // Deliberately leave visual-description and duplication permissions out.
    // Changing one of these preferences must not create a second quiz.
    // Canonicalize JSON key order so semantically identical drafts keep one sourceId.
    const {title,subjectId,gradeId,formCode,questions}=input;
    const sourceId=await hash28(utf8.encode(canonicalJson25({title,subjectId,gradeId,formCode,questions})));
    teacherSources35.set(prepared,sourceId);
  }
  return prepared;
}
function canonicalJson25(v){
  if(Array.isArray(v))return '['+v.map(canonicalJson25).join(',')+']';
  if(v&&typeof v==='object'){
    const keys=Object.keys(v).filter(k=>v[k]!==undefined).sort();
    return '{'+keys.map(k=>JSON.stringify(k)+':'+canonicalJson25(v[k])).join(',')+'}';
  }
  return JSON.stringify(v);
}
export function ms25SourceId(draft){
  return teacherSources35.get(draft)||'';
}

// The teacher opens a previously issued template on Microsoft directly.
// Do not store, send to the Wisaa server or attach the link to the student sheet.
export function microsoftLink29(raw, template=false) {
  if(typeof raw!=='string'||raw.length>4096||/[\s\\#\u0000-\u001f]/u.test(raw))throw 409;
  let u;try{u=new URL(raw);}catch{throw 409;}
  const query=new Map();
  for(const [k,v] of u.searchParams){
    const name=k.toLowerCase();
    if(query.has(name)||!v||!['id',...(template?['sharetoken']:['subpage','origin'])].includes(name))throw 409;
    query.set(name,v);
  }
  const legal=v=>typeof v==='string'&&/^[A-Za-z0-9_.~-]{1,512}={0,2}$/.test(v);
  if(!['https://forms.cloud.microsoft','https://forms.office.com'].includes(u.origin)||u.username||u.password||
     u.pathname.toLowerCase()!==(template?'/pages/shareformpage.aspx':'/pages/designpagev2.aspx')||
     !legal(query.get('id'))||(template&&!legal(query.get('sharetoken'))))throw 409;
  const clean=new URL(template?'/Pages/ShareFormPage.aspx':'/Pages/DesignPageV2.aspx',u.origin);
  clean.searchParams.set('id',query.get('id'));
  if(template)clean.searchParams.set('sharetoken',query.get('sharetoken'));
  else if(query.has('subpage'))clean.searchParams.set('subpage','design');
  return clean;
}
export function formsHome29(host,devices,qr,only=false){
  const node=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text||''});
  const el=node(only?'section':'details');el.className='cw-f29';
  const title=node(only?'h2':'summary','Microsoft Forms');
  title.append(node('small','استعمل قالبًا جاهزًا أو أنشئ اختبارًا جديدًا'));
  const body=node('div'),tabs=node('div'),copy=node('div'),compose=node('div');
  el.append(title,body);body.append(tabs,copy,compose);
  tabs.className='cw-f29-choices';
  const use=node('button','تكرار قالب جاهز'),create=node('button','اختبار جديد');
  use.type=create.type='button';tabs.append(use,create);
  const label=node('label','رابط التكرار من Microsoft Forms');
  const field=node('input');
  field.type='url';field.autocomplete='off';field.spellcheck=false;field.dir='ltr';field.maxLength=4096;
  field.placeholder='https://forms.cloud.microsoft/Pages/ShareFormPage.aspx…';
  field.setAttribute('aria-label',label.textContent);
  const open=node('button','فتح القالب في Microsoft'),notice=node('p'),help=node('p','من الجوال مباشرة. الصق رابط التكرار الذي أرسله المعلّم، ثم اختر «تكرار» في Microsoft. تبقى مسودتك الحالية كما هي.');
  const privacy=node('aside','راجع «قبول الاستجابات» في النسخة الجديدة فورًا. قد يكون مفتوحًا حتى لو أُغلق في الأصل. لا ترسل رابط القالب للطلاب، فهو يتضمن مفتاح الإجابة.');
  notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
  open.className='cw-btn cw-btn--main';open.type='button';
  copy.append(help,label,field,open,notice,privacy);
  const clear=()=>{field.value='';notice.textContent='';};
  field.oninput=()=>{notice.textContent='';};
  field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();open.click();}};
  open.onclick=()=>{
    let link;
    try{link=microsoftLink29(field.value.trim(),true);}
    catch{notice.textContent='استخدم رابط «مشاركة كقالب» من Microsoft. روابط التحرير والإجابة والتعاون غير مقبولة هنا.';field.focus();return;}
    clear();
    const a=node('a');a.href=link.href;a.target='_blank';a.rel='noopener noreferrer';a.referrerPolicy='no-referrer';
    a.click();notice.textContent='اختر «تكرار» في صفحة Microsoft، ثم راجع الاسم والصف والدرجات والصور وحالة الردود في نسختك.';
  };
  el.addEventListener('toggle',()=>{if(!only&&!el.open)clear();});
  const choose=isCopy=>{
    clear();copy.hidden=!isCopy;compose.hidden=isCopy;
    use.setAttribute('aria-pressed',String(isCopy));create.setAttribute('aria-pressed',String(!isCopy));
    if(!isCopy){
      const d=compose.querySelector('details');
      if(d)d.open=new URLSearchParams(location.search).get('forms')==='pair';
    }
  };
  use.onclick=()=>choose(true);create.onclick=()=>choose(false);
  compose.append(node('p','أنشئ اختبارك من أسئلتك وصورك وراجعه، ثم اضغط «إنشاء اختبار في Microsoft Forms» دون الحاجة لتنزيل أداة أو الانتقال إلى جهاز آخر.'));
  if(devices.teacherTools35){
    title.querySelector('small').textContent='أنشئ اختبارًا من أسئلتك وصورك في أي مادة';
    tabs.prepend(create);
  }
  const more=node('button','متابعة إعداد الاختبار');more.type='button';more.className='cw-btn';
  more.onclick=()=>{if(only)el.remove();else el.open=false;document.getElementById('cw-title')?.focus({preventScroll:true});host.scrollIntoView({block:'start'});};
  compose.append(more);
  if(devices.teacherTools35){
    const sample=node('a','تجربة المحرّر بعينة علوم مصوّرة');
    sample.className='cw-sample35';sample.href='/wisaa/create?sample=science34';
    compose.append(sample,node('small','تفتح العينة في مسودة منفصلة داخل وِساع. ستبقى مسودتك الحالية محفوظة.'));
  }
  const intent=new URLSearchParams(location.search).get('forms');
  choose(devices.teacherTools35?intent==='copy':intent!=='pair');
  host.append(el);
}


// Manual, local Quick Import for teachers without a companion. Reuse the
// direct path's validation and image layout. No keys, cloud calls or template.
export async function mobileImport37(input,buildZip) {
  return (await teacherTransfer17(input,buildZip)).pack;
}
// The audit contains teacher answers. Never pass it into student documents or the ZIP.
export async function teacherTransfer17(input,buildZip) {
  ms25Check(input?.reviewed===true && input.teacherTools35===true,'راجع الأسئلة في محرّر المعلّم أولًا.');
  const draft=await prepareMs25(input);
  const images=[],paras=[];
  function paragraph(text,bold=false){
    const rtl=/[\u0600-\u06ff]/.test(text);
    const safe=text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    paras.push('<w:p><w:pPr>'+(rtl?'<w:bidi/>':'')+'<w:spacing w:after="120"/></w:pPr><w:r><w:rPr>'+
      (bold?'<w:b/><w:bCs/>':'')+(rtl?'<w:rtl/>':'')+'</w:rPr><w:t xml:space="preserve">'+safe+'</w:t></w:r></w:p>');
  }
  paragraph(draft.title,true);
  for(const [i,q] of draft.questions.entries()){
    // Quick Import does not guarantee multi-select or rubric transfer.
    ms25Check(q.type==='choice'||q.type==='short','استخدم التصدير التفصيلي للأسئلة المقالية أو متعدّدة الإجابات. لم يُحذف أي سؤال.');
    const ordinal=i+1;
    paragraph(ordinal+'. '+q.title,true);
    q.options.forEach((v,j)=>paragraph(String.fromCharCode(65+j)+'. '+v));
    if(q.image){
      const blob=await sanitizedPanel17(q.image,ordinal);
      ms25Check(blob&&blob.size+images.reduce((size,v)=>size+v.blob.size,0)<=24*1024*1024,'حجم الصور كبير. قسّم الاختبار ثم أعد المحاولة.');
      images.push({ordinal,blob,name:'Wisaa-'+(draft.formCode||'1')+'-Q'+String(ordinal).padStart(2,'0')+'.png'});
    }
  }
  const mime='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const word=buildZip([
    {name:'[Content_Types].xml',content:'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="'+mime+'.main+xml"/></Types>'},
    {name:'_rels/.rels',content:'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'},
    {name:'word/document.xml',content:'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paras.join('')+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>'}
  ]);
  ms25Check(word.byteLength>0&&word.byteLength<=10*1024*1024,'ملف Word أكبر من حد الاستيراد.');
  const pack={word:new Blob([word],{type:mime}),images,count:draft.questions.length,total:draft.totalPoints};
  const audit=draft.questions.map((q,i)=>({
    ordinal:i+1, title:q.title, points:q.points, image:!!q.image,
    correct:q.type==='choice'?String.fromCharCode(65+q.key)+' · '+q.options[q.key]:q.key.join(' أو ')
  }));
  return {pack,audit};
}

// The import archive is a strict allow-list. It contains no teacher manifest or answer key.
export async function mobileBundle17(pack,buildZip,readZip) {
  const files=[{name:'Wisaa.docx',content:new Uint8Array(await pack.word.arrayBuffer())}];
  for(const image of pack.images)files.push({name:image.name,content:new Uint8Array(await image.blob.arrayBuffer())});
  const bytes=buildZip(files);
  const disk=await readZip(bytes,{maxTotalBytes:36*1024*1024});
  ms25Check(disk.size===files.length&&files.every(f=>{
    const data=disk.get(f.name);
    return data?.length===f.content.length&&data.every((b,i)=>b===f.content[i]);
  }),'لم تجتز الحزمة فحص اكتمال الملفات. نزّل الملفات المنفردة.');
  return new Blob([bytes],{type:'application/zip'});
}

// Separate allow-list for illustrated teacher drafts.
// When direct=true (Google Forms REST API v1), supports question images,
// choice images (without composite substitution), repeated images, multi-select, and short answer.
export async function illustratedGoogle17(input, direct=false) {
  ms25Check(input?.reviewed===true&&input.teacherTools35===true&&input.includeKey===true,
    'فعّل مراجعة المعلم والمفتاح قبل تجهيز الصور.');
  const raw=structuredClone(input);
  const allowed=direct?['mcq','true_false','multi_select','short_answer','fill_blank']:['mcq','true_false'];
  ms25Check(Array.isArray(raw.questions)&&raw.questions.length>0&&raw.questions.every(q=>
    allowed.includes(q?.type)&&!ms25Present(q.rubric)&&(direct||!ms25Present(q.acceptedAnswers))),
    'يتطلب تصدير الصور إلى Google اختيارًا بإجابة واحدة أو صوابًا وخطأ فقط. لم يُحذف أي بند.');
  if(direct)raw.preserveChoiceImages=true;
  const draft=await prepareMs25(raw);
  const questions=[];
  let bytes=0, images=0, choiceImages=0;
  const maxBytes=direct?16*1024*1024:2*1024*1024;
  const seenBlobs=new Map();
  const toPngB64=async(src,label)=>{
    if(seenBlobs.has(src))return seenBlobs.get(src);
    let b64;
    if(typeof document==='undefined'&&src.startsWith('data:image/png;base64,')){
      b64=src.split(',')[1];
      ms25Check((bytes+=Math.floor(b64.length*0.75))<=maxBytes,'تجاوزت الصور الحدّ المسموح.');
    }else{
      const blob=await sanitizedPanel17(src,label);
      ms25Check((bytes+=blob.size)<=maxBytes,direct?'تجاوزت الصور الحدّ المسموح ١٦ ميغابايت.':'تجاوزت الصور حدّ المعاينة الداخلي ٢ ميغابايت. صغّر الصور قبل إعادة التصدير.');
      b64=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(String(reader.result).split(',')[1]);
        reader.onerror=()=>reject(Error('تعذّرت قراءة صورة السؤال '+label));
        reader.readAsDataURL(blob);
      });
    }
    ms25Check(b64?.length>0,'تعذّرت معالجة صورة السؤال '+label);
    seenBlobs.set(src,b64);
    return b64;
  };
  for(const [i,q] of draft.questions.entries()) {
    let row;
    if(q.type==='short'){
      row={type:'short',title:q.title,acceptedAnswers:q.key,points:q.points};
    }else if(q.type==='multi'){
      row={type:'multi',title:q.title,options:q.options,keys:q.key,points:q.points};
    }else{
      row={title:q.title, options:q.options, key:q.key, points:q.points};
      ms25Check(q.type==='choice'&&Number.isInteger(q.key)&&!!q.options[q.key],
        'تعذّر مطابقة المفتاح مع البدائل في السؤال '+(i+1));
    }
    if(q.image){
      row.png=await toPngB64(q.image,i+1);
      images++;
    }
    if(direct&&Array.isArray(q.optionImages)&&q.optionImages.some(Boolean)){
      row.optionImages=[];
      for(let j=0;j<q.optionImages.length;j++){
        if(q.optionImages[j]){
          row.optionImages.push(await toPngB64(q.optionImages[j],(i+1)+'-'+(j+1)));
          choiceImages++;
        }else row.optionImages.push(null);
      }
    }
    questions.push(row);
  }
  ms25Check((direct||images>0)&&questions.length===raw.questions.length,'راجع عدد الأسئلة والصور. لم يُنشأ كود.');
  const data={title:draft.title,description:draft.description,questions,points:draft.totalPoints,...(direct&&choiceImages?{choiceImages}:{})};
  if(direct)return data;
  data.slot='wisaa.picture.'+await hash28(utf8.encode(JSON.stringify(data)));
  return {...privateScript17(data),images};
}

async function sanitizedPanel17(src,ordinal){
  // Re-encode raster input too. Do not carry original EXIF or filenames.
  const img=new Image();img.src=src;
  try{await img.decode()}catch{throw Error('تعذّرت قراءة صورة السؤال '+ordinal);}
  const w=img.naturalWidth,h=img.naturalHeight;
  ms25Check(w*h<=12000000&&Math.max(w,h)<=6144,'حجم الصورة أكبر من الحد المسموح.');
  const scale=Math.min(1,2048/Math.max(w,h)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  canvas.width=canvas.height=1;
  return blob;
}

export function cloud23(api,teacherId,scopeId){
 const statusCall=async(id,active,say)=>{
   let r;
   for(let attempt=0;;attempt++){
     active();
     r=await api('/api/wisaa/teacher/cloud-quiz',{op:'status',teacherId,scopeId,sourceId:id});
     active();
     if(r.ok||r.aborted||r.identityChanged||attempt>=2||![0,408,502,503,504].includes(r.status))break;
     say(MS_FORMS_STATES.checking+' — انقطع الاتصال أثناء التحقق. نستعيد حالة المسودة دون إعادة إرسال الأسئلة.');
     await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
   }
   if(!r.ok)throw Object.assign(Error(({403:'تغيّر الحساب أو النطاق.',409:'نسخة مختلفة قيد المعالجة. افحص مسوداتك.',422:'راجع البيانات والصور والدرجات واحذف أي رابط خارجي.',429:'المشغّل مشغول. انتظر اكتمال الطلب.'})[r.status]||MS_FORMS_STATES.checking+' — تعذّر تأكيد الاتصال السحابي. افحص مسودات Microsoft قبل الإعادة.'),{status:r.status,sourceId:id,stage:r.data?.stage||'forms_provider',...(r.data?.traceId?{traceId:r.data.traceId}:{})});
   return r.data;
 };
 return {
   pairedOnly:true,
   cloud:true,
   async probe(){
     const r=await api('/api/wisaa/teacher/cloud-quiz',{op:'ready'});
     return r?.ok&&r.data?r.data:{ready:false};
   },
   async connect(){
     const r=await api('/api/wisaa/teacher/cloud-quiz',{op:'connect'});
     if(!r?.ok||!r.data?.loginUrl)throw Error('تعذّر بدء جلسة ربط Microsoft الآمنة. لم تُرسل الأسئلة.');
     const u=new URL(r.data.loginUrl);
     if(u.origin!=='https://live.browser.run'||u.username||u.password)throw Error('تعذّر التحقق من وجهة تسجيل الدخول.');
     return u.href;
   },
   async reconcile(sourceId,current,say){
     if(typeof sourceId!=='string'||!/^[-_a-zA-Z0-9]{32}$/.test(sourceId))throw Error('معرّف الطلب غير صالح للاستعلام.');
     const active=()=>{if(!current())throw Error('تغيّرت المسودة. راجع حسابك قبل الإعادة.');};
     say(MS_FORMS_STATES.checking+'…');
     const data=await statusCall(sourceId,active,say);
     return {...data,id:sourceId};
   },
   async receipt(sourceId){
     if(typeof sourceId!=='string'||!/^[-_a-zA-Z0-9]{32}$/.test(sourceId))return {found:false};
     const r=await api('/api/wisaa/teacher/cloud-quiz',{op:'receipt',teacherId,scopeId,sourceId});
     return r?.ok&&r.data?r.data:{found:false};
   },
   async createTemplate(sourceId,opts={}){
     if(typeof sourceId!=='string'||!/^[-_a-zA-Z0-9]{32}$/.test(sourceId))throw Error('معرّف المسودة غير صالح.');
     const r=await api('/api/wisaa/teacher/cloud-quiz',{op:'create_template',teacherId,scopeId,sourceId,restrictedTenant:opts.restrictedTenant===true,allowTenantTemplate:opts.allowTenantTemplate===true});
     if(!r?.ok)throw Object.assign(Error(r?.status===403?'سياسة الجهة تمنع إصدار رابط تكرار مفتوح.':'تعذّر إصدار رابط التكرار للمعلم. راجع حالة المسودة.'),{status:r?.status});
     return r.data;
   },
   async revokeTemplate(sourceId){
     if(typeof sourceId!=='string'||!/^[-_a-zA-Z0-9]{32}$/.test(sourceId))throw Error('معرّف المسودة غير صالح.');
     const r=await api('/api/wisaa/teacher/cloud-quiz',{op:'revoke_template',teacherId,scopeId,sourceId});
     if(!r?.ok)throw Object.assign(Error('تعذّر إلغاء رابط التكرار. راجع Microsoft Forms.'),{status:r?.status});
     return r.data;
   },
   async remote(draft,current,say){
     const id=teacherSources35.get(draft);
     if(!id||draft.createTemplate!==false||!current())throw Error('راجع المسودة وألغِ رابط التكرار قبل الإرسال السحابي.');
     const active=()=>{if(!current())throw Error('تغيّرت المسودة. راجع حسابك قبل الإعادة.')};
     // Never retry a submit write. A timeout on submission is never consent to write again.
     say(MS_FORMS_STATES.creating+'…');
     active();
     const r=await api('/api/wisaa/teacher/cloud-quiz',{op:'submit',teacherId,scopeId,sourceId:id,reviewed:true,draft});
     active();
     if(!r.ok){
       const rejectedBeforeWrite=(r.status===429&&r.data?.error==='runner_http_429')||(r.status===503&&r.data?.error==='runner_offline');
       const uncertain=!rejectedBeforeWrite&&[0,408,502,503,504].includes(r.status);
       const msg=({403:'تغيّر الحساب أو النطاق.',409:'نسخة مختلفة قيد المعالجة. افحص مسوداتك.',422:'راجع البيانات والصور والدرجات واحذف أي رابط خارجي.',429:'المشغّل مشغول. انتظر اكتمال الطلب.'})[r.status]||(uncertain?MS_FORMS_STATES.checking+' — انقطع الرد بعد الإرسال. تحقق من حالة الطلب دون إعادة إرسال الأسئلة.':'تعذّر تأكيد الاتصال السحابي. افحص مسودات Microsoft قبل الإعادة.');
       throw Object.assign(Error(msg),{status:r.status,sourceId:id,uncertainSubmit:uncertain,rejectedBeforeWrite,stage:r.data?.stage||'forms_provider',...(r.data?.traceId?{traceId:r.data.traceId}:{})});
     }
     const receipt=r.data;
     return {id,active,status:async()=>{
       active();
       const data=receipt?.status==='ready'||receipt?.status==='failed'?receipt:await statusCall(id,active,say);
       return {...data,id};
     }};
   }
 };
}
