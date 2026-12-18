'use strict';

(() => {
 const apiRoot = '/api/classroom/family';
 const calendar = new Intl.DateTimeFormat('ar-SA', {dateStyle:'medium', calendar:'gregory', timeZone:'Asia/Riyadh'});
 const digits = new Intl.NumberFormat('ar-SA');
 const date = value => calendar.format(value);
 const number = value => digits.format(value);
 const grade = {g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'};
 const subject = {math:'الرياضيات',reading:'القراءة',science:'العلوم'};
 const errors = {
  login_required:'مرحبًا بك في بوابة متابعة الأسرة. سجّل الدخول بحسابك أو افتح رابط الدعوة المرسل من معلم ابنك لعرض التكليفات والنتائج.',
  csrf_rejected:'تغيّر الحساب أو انتهت الجلسة. حدّث الصفحة قبل المتابعة.',
  family_plan_required:'تحتاج إلى تفعيل باقة الأسرة أولًا.',
  family_claim_unavailable:'تعذر قبول الدعوة. تحقق من الحساب وصلاحية الدعوة وعدد الروابط المتاحة في باقتك.',
  family_invitation_unavailable:'تعذر إصدار الدعوة. تحقق من التكليف وصلاحيتك وألغِ أي دعوة سابقة للحساب قبل إعادة الإصدار.',
  family_link_unavailable:'التقرير غير متاح. قد يكون الرابط ملغى أو منتهيًا.',
  too_many_attempts:'توجد محاولات كثيرة. حاول مجددًا بعد قليل.',
 };
 function node(tag, value = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = value;
  if (className) element.className = className;
  return element;
 }
 function button(label, action, className = '') {
  const element = node('button', label, className);
  element.type = 'button';
  if (action) element.onclick = action;
  return element;
 }
 function readOnly(label, value) {
  const field = node('label', label, 'field');
  const input = node('input');
  input.dir = 'ltr';
  input.value = value;
  input.readOnly = true;
  field.append(input);
  return {field, input};
 }
 function copyButton(input, status) {
  return button('نسخ', async () => {
   try {
    await navigator.clipboard.writeText(input.value);
    status.textContent = 'نُسخ.';
   } catch {
    input.focus();
    input.select();
    status.textContent = 'حُدّد النص. انسخه من جهازك.';
   }
  });
 }
 function statusNode() {
  const element = node('p', '', 'muted');
  element.setAttribute('role','status');
  return element;
 }
 function checkbox(label) {
  const field = node('label', '', 'choice');
  const input = node('input');
  input.type = 'checkbox';
  field.append(input, document.createTextNode(label));
  return {field, input};
 }
 function link(label, href) {
  const element = node('a',label,'button');
  element.href = href;
  return element;
 }
 async function api(path, {method = 'GET', data, csrf} = {}) {
  const headers = {};
  if (method !== 'GET') headers['X-CSRF-Token'] = csrf;
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  let response, result;
  try {
   response = await fetch(apiRoot + path, {method, headers, cache:'no-store', credentials:'same-origin', ...(data === undefined ? {} : {body:JSON.stringify(data)})});
   result = await response.json();
  } catch {
   throw Error('تعذّر الاتصال ببوابة الأسرة. تحقّق من الشبكة وأعد المحاولة.');
  }
  if (!response.ok) throw Object.assign(new Error(errors[result.error] || 'تعذّر إكمال العملية. حاول مرة أخرى.'), {code:result.error});
  return result;
 }
 async function run(control, status, action) {
  control.disabled = true;
  status.textContent = '';
  try {
   await action();
  } catch (error) {
   status.textContent = error.message;
  } finally {
   if (control.isConnected) control.disabled = false;
  }
 }
 const progressLabel = result => result.submittedAt !== null ? 'سُلّم' : result.closed ? 'أُغلق دون تسليم' : 'بانتظار التسليم';
 function invitationRows(target, page, {status, label, revoke, load}, append = false) {
  if (!append) target.replaceChildren(node('h3','الدعوات الحالية'));
  else target.querySelector('[data-family-more]')?.remove();
  if (!page.invitations.length && !append) target.append(node('p','لا توجد دعوات مفتوحة.'));
  for (const item of page.invitations) {
   const row = node('div','','report-share-item');
   const cancel = button('إلغاء',() => run(cancel,status,() => revoke(item)), 'danger');
   row.append(node('span',label(item) + ' · ' + (item.state === 'pending' ? 'بانتظار قبول الدعوة' : 'مرتبط') + ' · ينتهي ' + date(item.expiresAt)),cancel);
   target.append(row);
  }
  if (page.nextOffset !== null) {
   const next = button('عرض دعوات أخرى',() => run(next,status,() => load(page.nextOffset)));
   next.dataset.familyMore = '';
   target.append(next);
  }
 }

 function mountFamily() {
  const content = document.getElementById('familyContent');
  const status = document.getElementById('familyStatus');
  let invite = '';
  // Keep the single-use token in this tab only. It never reaches logs, storage
  // or the identity provider's URL. An interrupted claim can reopen the link.
  function readInvitation() {
   const found = location.hash.match(/^#invite\/([a-f0-9]{64})$/);
   if (!found) return false;
   invite = found[1];
   history.replaceState(null, '', location.pathname + location.search);
   return true;
  }
  readInvitation();
  let generation = 0;
  let visibleAccount = null;
  async function mutate(path, options, expectedId) {
   const current = await api('/me');
   if (current.planReference !== expectedId) {
    await refresh();
    throw Error('تغيّر الحساب. راجع بيانات الحساب الحالي.');
   }
   return api(path, {...options, csrf:current.csrf});
  }
  function render(account, data, issued, stamp) {
   const {plan} = account;
   status.textContent = plan.active ? 'الباقة مفعّلة حتى ' + date(plan.expiresAt) : 'باقة الأسرة غير مفعّلة لهذا الحساب.';
   const setup = node('section','','panel');
   setup.append(node('h2','ربط طالب'));
   const pairing = readOnly('رمز الربط لحسابك', account.recipientCode);
   const copyStatus = statusNode();
   setup.append(node('p','شارك رمز الربط مع المعلم بعد التحقق من صفتك. ثم افتح الدعوة التي يرسلها لك من هذا الحساب.'),
    pairing.field, copyButton(pairing.input, copyStatus), copyStatus);
   const activation = node('details');
   activation.append(node('summary','مرجع التفعيل لإدارة المنصة'));
   const reference = readOnly('مرجع تفعيل الباقة، شاركه مع إدارة المنصة فقط',account.planReference);
   activation.append(reference.field,copyButton(reference.input,copyStatus));
   setup.append(activation);
   if (invite) {
    const displayedInvite = invite;
    const claimStatus = statusNode();
    const claim = button('قبول الدعوة', () => run(claim, claimStatus, async () => {
     if (displayedInvite !== invite) return;
     await mutate('/claim', {method:'POST',data:{token:displayedInvite}}, account.planReference);
     if (displayedInvite === invite) invite = '';
     await refresh();
    }),'primary');
    if (!plan.active) claim.disabled = true;
    setup.append(node('p','توجد دعوة معلّقة في هذا التبويب.'), claim, claimStatus);
   }
   const progress = node('section','','panel');
   progress.append(node('h2','متابعة آخر ٧ أيام'));
   const submitted = data.reports.filter(result => result.submittedAt !== null && result.submittedAt >= Date.now() - 7 * 86400000).length;
   const pending = data.reports.filter(result => result.submittedAt === null && !result.closed).length;
   progress.append(node('p','تسليمات هذا الأسبوع: ' + number(submitted) + ' · واجبات بانتظار التسليم: ' + number(pending)));
   const preferenceStatus = statusNode();
   const preference = checkbox('أظهر تنبيه الواجبات القريبة عند فتح هذه الصفحة');
   preference.input.checked = account.dueAlerts;
   preference.input.onchange = () => run(preference.input, preferenceStatus, async () => {
    const checked = preference.input.checked;
    try {
     await mutate('/preferences',{method:'PATCH',data:{dueAlerts:checked}},account.planReference);
    } catch (error) {
     preference.input.checked = !checked;
     throw error;
    }
    await refresh();
   });
   progress.append(preference.field, preferenceStatus);
   if (account.dueAlerts) {
    const now = Date.now();
    const alerts = data.reports.filter(result => result.submittedAt === null && !result.closed && result.dueAt > now && result.dueAt <= now + 7 * 86400000);
    if (alerts.length) progress.append(node('p',number(alerts.length) + ' من الواجبات يحل موعدها خلال أسبوع.','notice'));
   }
   const links = node('section','','panel');
   links.append(node('h2','تقارير الطلاب المرتبطين'));
   if (!data.links.length) links.append(node('p','لا توجد روابط متابعة نشطة.'));
   const reports = new Map(data.reports.map(result => [result.id,result]));
   for (const item of data.links) {
    const result = reports.get(item.id);
    const row = node('article','','report-share-item');
    const summary = node('div');
    const actionStatus = statusNode();
    if (result) {
     summary.append(node('h3',result.student + ' · ' + subject[result.subject]),node('p',grade[result.grade] + ' · ' + progressLabel(result)),
      node('small','التكليف ' + date(result.assignedAt) + (result.dueAt === null ? '' : ' · الموعد ' + date(result.dueAt))));
     if (result.submittedAt !== null) summary.append(node('p','النتيجة ' + number(result.score) + ' من ' + number(result.total)));
     const details = node('details');
     details.append(node('summary','عرض المهارات والتوصية المنزلية'));
     const skillBody = node('div');
     details.append(skillBody);
     details.ontoggle = async () => {
      if (!details.open) { skillBody.replaceChildren(); return; }
      skillBody.textContent = 'جارٍ التحقق…';
      try {
       const {report} = await api('/links/' + item.id);
       if (stamp !== generation || !details.open) return;
       skillBody.replaceChildren();
       if (!report.skills.length) {
        skillBody.append(node('p','تظهر تفاصيل المهارات بعد تسليم الواجب الذي يتضمن أسئلة.'));
        return;
       }
       const skills = node('ul');
       for (const skill of report.skills) skills.append(node('li',skill.skill + ' · ' + number(skill.correct) + ' من ' + number(skill.total)));
       const priority = report.skills.find(skill => skill.correct < skill.total);
       skillBody.append(skills,node('p',priority ? 'في المنزل، اطلب من الطالب أن يشرح مثالًا جديدًا على مهارة «' + priority.skill + '» ثم يطبّقها وحده.' :
        'في المنزل، اطلب من الطالب أن يشرح طريقة الحل ويجربها على مثال مختلف.','notice'));
      } catch (error) {
       if (stamp === generation) skillBody.textContent = error.message;
      }
     };
     summary.append(details);
    } else {
     summary.append(node('p','رابط متابعة بتاريخ ' + date(item.claimedAt)),node('small','بيانات التقرير غير متاحة حاليًا.'));
    }
    summary.append(node('small','ينتهي الوصول في ' + date(item.expiresAt)));
    const remove = button('إلغاء الربط', () => run(remove, actionStatus, async () => {
     await mutate('/links/' + item.id, {method:'DELETE'}, account.planReference);
     await refresh();
    }),'danger');
    row.append(summary,remove,actionStatus);
    links.append(row);
   }
   content.append(setup,progress,links);
   if (issued.invitations.length) {
    const management = node('details','','panel');
    management.append(node('summary','إدارة دعواتي بصفتي معلمًا'));
    const notices = statusNode(), list = node('div');
    management.append(list,notices);
    const handlers = {
     status:notices,
     label:item => item.student ? item.student + ' · ' + subject[item.subject] : 'رابط متابعة',
     revoke:async item => {
      await mutate('/invitations/' + item.id,{method:'DELETE'},account.planReference);
      await refresh();
     },
     load:async offset => {
      const page = await api('/invitations?offset=' + offset);
      if (stamp === generation && management.open) invitationRows(list,page,handlers,true);
     },
    };
    invitationRows(list,issued,handlers);
    content.append(management);
   }
  }
  let lastSignature = '';
  async function refresh(background = false) {
    if (document.hidden) return;
    const stamp = ++generation;
    if (!background) {
     visibleAccount = null;
     lastSignature = '';
     content.replaceChildren();
     status.textContent = 'جارٍ التحقق من الحساب…';
    }
    try {
     const account = await api('/me');
     const [data, issued] = await Promise.all([api('/links'),api('/invitations')]);
     const checked = await api('/me');
     if (stamp !== generation || document.hidden) return;
     if (checked.planReference !== account.planReference || checked.csrf !== account.csrf || checked.plan.version !== account.plan.version || checked.plan.active !== account.plan.active) {
      lastSignature = '';
      content.replaceChildren();
      status.textContent = 'تغيّر الحساب أو صلاحية الباقة. حدّث التقرير.';
      content.append(button('تحديث',() => refresh(false)));
      return;
     }
     const nextSig = JSON.stringify({account, data, issued});
     if (background && nextSig === lastSignature && content.childElementCount > 0) return;
     lastSignature = nextSig;
     visibleAccount = account.planReference;
     if (background) content.replaceChildren();
     render(account,data,issued,stamp);
    } catch (error) {
     if (stamp !== generation) return;
     lastSignature = '';
     content.replaceChildren();
     status.textContent = error.message;
     if (error.code === 'login_required') {
      const signin = link('تسجيل الدخول في تبويب آخر','/classroom');
      signin.target = '_blank';
      signin.rel = 'noopener noreferrer';
      content.append(signin);
     }
     content.append(button('تحديث',() => refresh(false)));
    }
   }
   function mask() {
    generation++;
    visibleAccount = null;
    lastSignature = '';
    content.replaceChildren();
    status.textContent = 'جارٍ التحقق من الحساب…';
   }
   window.addEventListener('focus',() => refresh(true));
   window.addEventListener('hashchange',() => { if (readInvitation()) refresh(false); });
   window.addEventListener('pagehide',mask);
   window.addEventListener('pageshow',event => { if (event.persisted) refresh(false); });
   document.addEventListener('visibilitychange',() => { if (document.hidden) mask(); else refresh(false); });
   // Recheck details after an externally revoked invitation without disrupting unchanged open disclosures.
   setInterval(() => { if (!document.hidden && visibleAccount) refresh(true); },60000);
   refresh(false);
 }

 function mountClassroom() {
  const nav = document.querySelector('.nafs-shell-nav, header.top nav');
  if (nav && !nav.querySelector('[data-family-nav], a[href="/family"]')) {
   const family = nav.classList.contains('nafs-shell-nav') ? node('a','متابعة الأسرة') : link('متابعة الأسرة','/family');
   family.href = '/family';
   family.dataset.familyNav = '';
   const logoutBtn = nav.querySelector('#logout');
   if (logoutBtn) logoutBtn.before(family); else nav.append(family);
  }
  const assignmentId = location.hash.match(/^#assignment\/([a-f0-9]{32})$/)?.[1];
  const roster = document.getElementById('studentReport');
  if (!assignmentId || !roster || roster.options.length < 2 || document.getElementById('familyTeacher')) return;
  const panel = node('details','','panel no-print');
  panel.id = 'familyTeacher';
  panel.append(node('summary','ربط ولي الأمر ومراجعة الدعوات'));
  const form = node('form');
  const child = node('select');
  child.required = true;
  child.append(node('option','اختر طالبًا'));
  child.options[0].value = '';
  for (const item of roster.options) {
   if (!item.value) continue;
   const option = node('option',item.textContent);
   option.value = item.value;
   child.append(option);
  }
  const childField = node('label','الطالب','field');
  childField.append(child);
  const recipientField = node('label','رمز الربط الذي شاركه ولي الأمر','field');
  const recipient = node('input');
  recipient.required = true;
  recipient.dir = 'ltr';
  recipient.maxLength = 32;
  recipient.pattern = '[0-9a-fA-F]{32}';
  recipient.autocomplete = 'off';
  recipientField.append(recipient);
  const verified = checkbox('تحققت من صفة ولي الأمر وموافقته على مشاركة اسم الطالب الأول ومهاراته ونتيجته لهذا التكليف.');
  verified.input.required = true;
  const create = button('إنشاء دعوة',null,'primary');
  create.type = 'submit';
  form.append(childField,recipientField,verified.field,create);
  const status = statusNode(), outcome = node('div'), previous = node('div');
  panel.append(node('p','تُقبل الدعوة خلال يومين من الحساب المقصود فقط. يستمر الوصول إلى هذا التكليف ٣٠ يومًا مع باقة أسرة مفعّلة، ويمكن إلغاؤه في أي وقت.'),
   form,status,outcome,previous);
  roster.closest('.report-sharing')?.after(panel);
  let owner = null;
  const path = '/invitations';
  async function checkedAccount() {
   const account = await api('/me');
   if (owner !== null && owner !== account.planReference) {
    panel.remove();
    throw Error('تغيّر حساب المعلم. أعد فتح التقرير.');
   }
   owner = account.planReference;
   return account;
  }
  const handlers = {
   status,
   label:item => item.studentId ? Array.from(child.options).find(option => option.value === item.studentId)?.textContent || item.student : 'رابط متابعة',
   revoke:async item => {
    const account = await checkedAccount();
    await api(path + '/' + item.id,{method:'DELETE',csrf:account.csrf});
    outcome.replaceChildren();
    await list();
    status.textContent = 'أُلغي وصول ولي الأمر.';
   },
   load:offset => list(offset),
  };
  async function list(offset=0) {
   await checkedAccount();
   const page = await api(path + '?assignment=' + assignmentId + '&offset=' + offset);
   if (!panel.isConnected || !panel.open) return;
   invitationRows(previous,page,handlers,offset > 0);
  }
  panel.ontoggle = () => {
   if (panel.open) list().catch(error => { status.textContent = error.message; });
   else outcome.replaceChildren();
  };
  form.onsubmit = event => {
   event.preventDefault();
   return run(create,status,async () => {
    const data = {assignmentId,studentId:child.value,recipientCode:recipient.value.trim().toLowerCase(),relationshipConfirmed:verified.input.checked};
    const account = await checkedAccount();
    if (!panel.isConnected || !panel.open) return;
    const issued = await api(path,{method:'POST',csrf:account.csrf,data});
    if (!panel.isConnected || !panel.open) return;
    const url = new URL(issued.url,location.origin);
    if (url.origin !== location.origin || url.pathname !== '/family' || !/^#invite\/[a-f0-9]{64}$/.test(url.hash)) throw Error('تعذّر التحقق من رابط الدعوة.');
    const secret = readOnly('رابط الدعوة الخاص',url.href);
    outcome.replaceChildren(secret.field,copyButton(secret.input,status));
    recipient.value = '';
    verified.input.checked = false;
    status.textContent = 'أرسل الرابط إلى ولي الأمر الذي تحققت منه.';
    await list();
   });
  };
 }
 if (document.getElementById('familyWorkspace')) mountFamily();
 else if (document.getElementById('workspace')) {
  mountClassroom();
  window.addEventListener('nafs-classroom-view-change',() => queueMicrotask(mountClassroom));
 }
})();
