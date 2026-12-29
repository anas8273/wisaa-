// Operator-installed API executable. Runs as the consenting teacher. No publish action.
function createWisaaExam(data){
  const ensure = (value, reason) => { if (!value) throw new Error(reason); };
  ensure(data && /^wisaa\.v1\.[a-f0-9]{64}$/.test(data.slot) &&
    Array.isArray(data.questions) && data.questions.length && data.questions.length<=98, 'راجع البيانات.');
  const identity = ['اسم الطالب','الصف والشعبة'];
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
    if (id === pending && data.reconcilePending === true) {
      if (typeof data.existingFormId === 'string' && /^[-_a-zA-Z0-9]{16,180}$/.test(data.existingFormId)) {
        id = data.existingFormId;
        store.setProperty(data.slot, id);
      } else {
        id = null;
      }
    }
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
      identity.forEach(label=>draft.addTextItem().setTitle(label).setRequired(true).setPoints(0));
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
      saved.getDescription() === data.description && items.length === data.questions.length + imageCount + identity.length,
      'تختلف بيانات المسودة أو عدد أسئلتها. افحصها في Drive. لم تُنشأ نسخة بديلة.');
    identity.forEach((label,index)=>{
      const item=items[index].asTextItem();
      ensure(item.getTitle()===label && item.getPoints()===0 && item.isRequired(),'راجع حقول التعريف.');
    });
    function imageDims(raw) {
      if (!raw || raw.length < 24) return null;
      const u = k => raw[k] & 0xff;
      if (u(0)===0x89 && u(1)===0x50 && u(2)===0x4e && u(3)===0x47 && u(12)===0x49 && u(13)===0x48 && u(14)===0x44 && u(15)===0x52) {
        return {w:(u(16)<<24|u(17)<<16|u(18)<<8|u(19))>>>0, h:(u(20)<<24|u(21)<<16|u(22)<<8|u(23))>>>0};
      }
      if (u(0)===0xff && u(1)===0xd8) {
        for (let at=2; at+8<raw.length;) {
          if (u(at)!==0xff) break;
          const m=u(at+1);
          if (m===0xd9||m===0xda) break;
          const len=(u(at+2)<<8)|u(at+3);
          if (len<2) break;
          if ((m>=0xc0&&m<=0xc3)||(m>=0xc5&&m<=0xc7)||(m>=0xc9&&m<=0xcb)||(m>=0xcd&&m<=0xcf)) {
            return {h:(u(at+5)<<8)|u(at+6), w:(u(at+7)<<8)|u(at+8)};
          }
          at+=2+len;
        }
      }
      return null;
    }
    const expectedPngs = data.questions.map((q, idx) => q.png ? [idx, q.png] : null).filter(Boolean);
    const seenByActual = new Map();
    let sum = 0, cursor = identity.length;
    const checks = data.questions.map((expected, i) => {
      let imageReencoded = false;
      if (expected.png) {
        const image = items[cursor].asImageItem();
        ensure(image.getIndex() === cursor && image.getTitle() === 'صورة السؤال '+(i+1),
          'تعذّرت مطابقة موضع أو عنوان صورة السؤال '+(i+1)+'. افحص المسودة يدويًا.');
        const actualBytes = image.getImage().getBytes();
        const actualB64 = Utilities.base64Encode(actualBytes);
        ensure(actualBytes && actualBytes.length >= 24 && (!seenByActual.has(actualB64) || seenByActual.get(actualB64) === expected.png),
          'صورة السؤال '+(i+1)+' غير صالحة أو مطابقة لصورة مختلفة. افحص المسودة يدويًا.');
        if (actualB64 !== expected.png) {
          ensure(!expectedPngs.some(([otherIdx, p]) => otherIdx !== i && p !== expected.png && p === actualB64),
            'تبدّلت صورة السؤال '+(i+1)+' بصورة سؤال آخر. افحص المسودة يدويًا.');
          const expDim = imageDims(Utilities.base64Decode(expected.png));
          const actDim = imageDims(actualBytes);
          ensure(expDim && actDim && expDim.w === actDim.w && expDim.h === actDim.h && actDim.w > 0 && actDim.h > 0,
            'تعذّرت مطابقة صورة السؤال '+(i+1)+' بعد إعادة الترميز. افحص الصورة يدويًا قبل الاستعمال.');
          imageReencoded = true;
        }
        seenByActual.set(actualB64, expected.png);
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
      return {order:i+1, points:value, choices:options.length, orderVerified:true, keyVerified:true, imageVerified:!!expected.png, ...(imageReencoded?{imageReencoded:true}:{})};
    });
    ensure(sum === data.points, 'مجموع الدرجات لا يطابق الاختبار.');
    requirePrivate(saved);
    return {id:id,slot:data.slot,unpublished:true,acceptingResponses:false,count:checks.length,
      identityFields:identity.length,images:imageCount,points:sum,checks:checks};
  }finally{lock.releaseLock();}
}
