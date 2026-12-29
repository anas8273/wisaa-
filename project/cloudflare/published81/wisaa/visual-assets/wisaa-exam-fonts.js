/* Font readiness is explicit: family selection never proves actual rendering. */
(function () {
  'use strict';
  var cached = null, expires = 0, pending = null, localMajalla = null;
  var hostedFamilies = {majalla:'WisaaMajalla',naskh:'WisaaNaskh',sans:'WisaaSans'};
  async function status() {
    if (cached && Date.now() < expires) return cached;
    if (pending) return pending;
    var controller=new AbortController(),timer=setTimeout(function(){controller.abort();},5000);
    pending = fetch('/api/wisaa/content/print-fonts',{credentials:'same-origin',cache:'no-store',signal:controller.signal})
      .then(function (response) { if(!response.ok)throw new Error('font_status_unavailable');return response.json(); })
      .then(function (value) { cached=value;expires=Date.now()+30000;return value; })
      .finally(function () { clearTimeout(timer);pending=null; });
    return pending;
  }
  async function hasLocalMajalla() {
    if (!window.FontFace || !document.fonts) return false;
    if (!localMajalla) localMajalla = new FontFace('WisaaLocalMajalla','local("Sakkal Majalla")').load()
      .then(function (font) { document.fonts.add(font);return true; }).catch(function () { return false; });
    return localMajalla;
  }
  async function check(key) {
    key = !key || key==='default' ? 'majalla' : key;
    var info = null;
    try { var result=await status();info=(result.fonts||[]).find(function (row) { return row.key===key; }); } catch (_) {}
    var rendered = false;
    if (info && info.available && document.fonts) {
      try { var loaded=await document.fonts.load('16px "'+hostedFamilies[key]+'"','اختبار الرياضيات');rendered=loaded.length>0; } catch (_) {}
    }
    if (key==='majalla' && !rendered) rendered=await hasLocalMajalla();
    if (!hostedFamilies[key]) {
      var family=key==='traditional'?'Traditional Arabic':key==='arial'?'Arial':'';
      if (family && window.FontFace) {
        try { await new FontFace('WisaaSelectedLocalFont','local("'+family+'")').load();rendered=true; } catch (_) {}
      }
    }
    return {key:key,family:info?.family || key,rendered:rendered,portable:!!(info&&info.portable),
      warning:!rendered?'الخط المختار غير متوفر على هذا الجهاز. المعاينة الحالية بخط بديل مؤقت ولا تثبت مطابقة التنسيق؛ اختر خطًا متاحًا أو أضف ملفات الخط المطلوبة.':
        key==='majalla' && !info?.portable?'سكال متوفر على جهازك، لكن ملفاته لم تهيأ للتضمين في Word بعد.':''};
  }
  async function requireRendered(key) {
    var state=await check(key);
    if(!state.rendered)throw new Error(state.warning);
    return state;
  }
  window.WisaaExamFonts={status:status,check:check,requireRendered:requireRendered};
})();
