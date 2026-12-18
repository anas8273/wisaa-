(() => {
  const base = '/api/classroom/plans';
  const el = id => document.getElementById('plan-' + id);
  const errors = {
    login_required: 'سجّل الدخول من لوحة المعلم ثم عُد إلى إدارة الاستحقاقات.',
    admin_required: 'إدارة الاستحقاقات متاحة لمالك المنصة.',
    plan_target_not_found: 'لم نجد مدرسة أو حسابًا مطابقًا للمرجع.',
    plan_changed: 'تغيّر الاستحقاق. اعرض حالة الوصول مرة أخرى.',
    plan_changed_or_seats_in_use: 'تغيّر الاستحقاق أو أن بعض المقاعد ما زالت مستخدمة. اعرض الحالة من جديد.',
    plan_inactive: 'الوصول منتهٍ أو متوقف بالفعل.',
    plan_already_active: 'الباقة مفعلة. اختر التجديد لتمديدها.',
    invalid_plan_limits: 'راجع مدة الوصول وعدد المقاعد.',
  };
  let csrf, current, target, request;
  const display = message => {el('status').textContent = message;};
  async function call(path, options) {
    let response, data;
    try {
      response = await fetch(base + path, {credentials: 'same-origin', cache: 'no-store', ...options});
      data = await response.json();
    } catch {
      throw Error('تعذّر التحقق من حالة الاستحقاق. تحقّق من الاتصال وأعد المحاولة.');
    }
    if (!response.ok) throw Error(errors[data.error] || 'تعذر إتمام الإجراء. حاول مجددًا.');
    return data;
  }
  const date = new Intl.DateTimeFormat('ar-SA', {dateStyle: 'medium', calendar: 'gregory', timeZone: 'Asia/Riyadh'});
  function limits() {
    const visible = ['activate', 'renew'].includes(el('action').value);
    el('limits').hidden = !visible;
    el('days').disabled = !visible;
    el('seats').disabled = !visible;
    el('seats').max = el('scope').value === 'family' ? '10' : '200';
  }
  async function lookup(next) {
    current = await call(next);
    target = next;
    const state = current.active ? 'الوصول نشط' : current.version ? 'الوصول متوقف أو منتهٍ' : 'لا يوجد استحقاق مسجل';
    const expiration = current.expiresAt ? ' · نهاية المدة ' + date.format(current.expiresAt) : '';
    el('current').textContent = state + expiration + (current.cancelAt && current.active ? ' · سيتوقف عند نهاية المدة' : '');
    el('action').value = current.active ? 'renew' : 'activate';
    el('seats').value = current.seats || (el('scope').value === 'family' ? 3 : 10);
    el('confirm').checked = false;
    el('edit').hidden = false;
    limits();
  }
  for (const key of ['scope','id']) el(key).addEventListener('input', () => {
    if (el('lookup').querySelector('button').disabled) return;
    target = null;
    request = null;
    el('edit').hidden = true;
  });
  el('action').onchange = limits;
  el('lookup').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const controls = [...form.elements];
    controls.forEach(control => {control.disabled = true;});
    el('edit').hidden = true;
    const next = '/' + el('scope').value + '/' + el('id').value;
    request = null;
    try {
      await lookup(next);
      display('عُرضت حالة الوصول.');
    } catch (error) {
      display(error.message);
    } finally {
      controls.forEach(control => {control.disabled = false;});
    }
  };
  el('edit').onsubmit = async event => {
    event.preventDefault();
    if (!target) return;
    const action = el('action').value;
    const fields = {action, expectedVersion: current.version, ...(el('days').disabled ? {} : {days: el('days').valueAsNumber, seats: el('seats').valueAsNumber})};
    const scope = target;
    const key = JSON.stringify([scope, fields]);
    if (request?.key !== key) request = {key, id: crypto.randomUUID().replaceAll('-', '')};
    const controls = [...el('lookup').elements, ...event.currentTarget.elements].filter(control => !control.disabled);
    controls.forEach(control => {control.disabled = true;});
    try {
      await call(scope, {method: 'PUT', headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrf}, body: JSON.stringify({...fields, requestId: request.id})});
      request = null;
      target = null;
      el('edit').hidden = true;
      try {
        await lookup(scope);
      } catch {
        display('حُفظ الاستحقاق. تعذّر تحديث حالته المعروضة. اختر «اعرض حالة الوصول» للمراجعة.');
        return;
      }
      display('حُفظ الاستحقاق.');
    } catch (error) {
      display(error.message);
    } finally {
      controls.forEach(control => {control.disabled = false;});
      limits();
    }
  };
  const params = new URLSearchParams(location.search);
  if (['school','family'].includes(params.get('scope'))) el('scope').value = params.get('scope');
  if (/^[a-f0-9]{32}$/.test(params.get('id') || '')) el('id').value = params.get('id');
  call('').then(data => {
    csrf = data.csrf;
    el('admin').hidden = false;
    display('');
  }).catch(error => display(error.message));
})();
