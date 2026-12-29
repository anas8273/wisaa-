"""Offline test of the actual editor and school header. Uses local assets only.
Set WISAA_CAPTURE to an existing directory to save synthetic screen captures.
"""
import base64
import json
import os
import re
from pathlib import Path
import runpy
import subprocess
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
BASE = runpy.run_path(str(ROOT/'scripts/check-wisaa-forms-quick-v27.py'))
ORIGIN = BASE['ORIGIN']
W = BASE['W']
CAPTURE = os.getenv('WISAA_CAPTURE')
FIXTURE = """
() => {
  const k=Object.keys(sessionStorage).find(x=>x.startsWith('wisaa_create_v2:'));
  const s=JSON.parse(sessionStorage[k]);
  s.parsed=true;
  s.phase=2;
  s.print.total=10;
  s.print.keyStyle='separate';
  s.items=[
    ['أي أجزاء النبات يمتص الماء من التربة؟','الجذر','الزهرة','الساق','الورقة',1],
    ['ما الذي تحتاجه النبتة لصنع غذائها؟','التربة وحدها','ضوء الشمس','الزجاج','الظلام',2],
    ['أي الحيوانات الآتية يتغذى على الأعشاب؟','الأسد','الصقر','الأرنب','النمر',3],
    ['أي المواد التالية موصل جيد للكهرباء؟','المطاط','الخشب','الزجاج','النحاس',4],
    ['كيف يتحول بخار الماء إلى قطرات سائلة؟','بالتكثف','بالتبخر','بالانصهار','بالتجمد',1]
  ].map(([stem,a,b,c,d,key],i)=>({id:'q'+i,type:'mcq',stem,
    options:[a,b,c,d].map((text,j)=>({text,id:'opt_'+(j+1)})),
    points:2,answerKey:'opt_'+key,sourceType:'teacher_authored'}));
  s.title='اختبار تدريبي في العلوم';
  Object.assign(s.print,{font:'naskh', automaticFont:false, subject:'العلوم', grade:'الخامس الابتدائي',
    year:'١٤٤٧ هـ', term:'الأول', round:'الدور الأول', period:'الأولى',
    duration:'٣٠ دقيقة',school:'مدرسة التدريب',eduDir:'إدارة التعليم',staffGender:'female',
    logoDataUrl:(()=>{const c=document.createElement('canvas');c.width=80;c.height=50;
      const ctx=c.getContext('2d');ctx.fillStyle='#176ea6';ctx.fillRect(0,0,80,50);return c.toDataURL();})()});
  sessionStorage[k]=JSON.stringify(s);
}
"""

def check(proc, browser, width):
    def route_asset(route):
        req = route.request
        url = urlsplit(req.url)
        if req.url.startswith(ORIGIN+'/api/wisaa/content/validate'):
            return route.fulfill(json={'hasCriticalErrors':False})
        if not req.url.startswith(ORIGIN+'/') or req.method != 'GET':
            return route.abort()
        name = Path(url.path).name
        if name in ('create-paper.js','create-wizard.js','create-wizard.css','create-print.css','google-draft.mjs'):
            mime = 'text/css' if name.endswith('.css') else 'application/javascript'
            return route.fulfill(path=W/name,content_type=mime)
        proc.stdin.write(req.url+'\n')
        proc.stdin.flush()
        for line in proc.stdout:
            if line.startswith('{'):
                data = json.loads(line)
                data['body'] = base64.b64decode(data['body'])
                return route.fulfill(**data)
        raise RuntimeError('Missing local asset server')
    ctx = browser.new_context(viewport={'width':width,'height':844},
                              is_mobile=width<700,has_touch=width<700,service_workers='block')
    page = ctx.new_page()
    errors = []
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.set_default_timeout(8500)
    page.route('**/*',route_asset)
    get = page.locator
    def snap(name):
        if CAPTURE:
            page.screenshot(path=str(Path(CAPTURE)/f'identity-{width}-{name}.png'))
    def fits():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
    try:
        page.goto(ORIGIN+'/wisaa/create?prompt=اختبار علوم خامس ابتدائي الفصل الأول 1447 من ٥ أسئلة بدرجتين للسؤال')
        for _ in range(80):
            if page.evaluate("Object.keys(sessionStorage).some(k=>k.startsWith('wisaa_create_v2:'))"):break
            page.wait_for_timeout(100)
        page.add_init_script("("+FIXTURE+")()")
        page.goto(ORIGIN+'/wisaa/create')
        get('#cw-review-a4').wait_for()
        for field in get('#cw-approval input[id^="cw-chk-"]').all():
            field.check()
        get('#cw-review-a4').click()
        btn = get('#cw-ministry30')
        btn.wait_for()
        sheet = get('#cw-print-preview')
        logo = sheet.locator('.cp-sh-logo').first
        expect(logo).to_have_attribute('src', re.compile('^data:image/png'))
        school = logo.get_attribute('src')
        expect(sheet).not_to_contain_text('وزارة التعليم')
        expect(get('#cw-header-check30')).to_contain_text('القسم')
        fits()
        btn.click()
        expect(btn).to_have_attribute('aria-pressed','true')
        expect(sheet).to_contain_text('وزارة التعليم')
        expect(sheet).to_contain_text('المملكة العربية السعودية')
        assert logo.get_attribute('src') != school
        logo.evaluate('i=>i.decode()')
        assert logo.evaluate('i=>i.naturalWidth>0 && i.naturalHeight>0')
        fits()
        get('#cw-school-fields30').click()
        get('#cw-pf-courseSection').fill('عام')
        get('#cw-pf-school').fill('مدرسة الأفق النموذجية الابتدائية')
        expect(get('#cw-inline-school')).to_have_value('مدرسة الأفق النموذجية الابتدائية')
        expect(sheet).to_contain_text('القسم: عام')
        expect(get('#cw-header-check30')).to_have_attribute('data-filled','10')
        fits()
        get('#cw-header-gallery-details summary').click()
        get('#cw-header-administrative').click()
        expect(sheet.locator('.cp-layout-administrative').first).to_be_attached()
        expect(sheet).to_contain_text('القسم: عام')
        expect(sheet).to_contain_text('وزارة التعليم')
        if not get('#cw-header-school').is_visible():
            get('#cw-header-gallery-details summary').click()
        get('#cw-header-school').click()
        expect(sheet.locator('.cp-layout-school').first).to_be_attached()
        expect(sheet).to_contain_text('القسم: عام')
        expect(sheet).to_contain_text('وزارة التعليم')
        get('#cw-inline-duration').fill('٢٥ دقيقة')
        expect(get('#cw-pf-duration')).to_have_value('٢٥ دقيقة')
        expect(sheet).to_contain_text('٢٥ دقيقة')
        fits()
        if CAPTURE:
            page.evaluate('document.fonts.ready')
            get('#cw-inline-duration').blur()
            page.wait_for_timeout(560)
            if width < 700:
                page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
            else:
                get('.cw-id30').evaluate("x=>x.scrollIntoView({block:'center',behavior:'instant'})")
            page.wait_for_timeout(360)
            snap('controls')
            sheet.locator('.cp-reference-masthead').first.evaluate("x=>x.scrollIntoView({block:'center',behavior:'instant'})")
            page.wait_for_timeout(340)
            snap('sheet')
        btn.click()
        expect(btn).to_have_attribute('aria-pressed','false')
        expect(logo).to_have_attribute('src',school)
        expect(sheet).not_to_contain_text('وزارة التعليم')
        expect(sheet).to_contain_text('القسم: عام')
        fits()
        assert not errors, errors
        print('PASS',width,'identity, original logo restored, section, layout switch, inline sync, no page overflow',flush=True)
    except Exception:
        print(errors,page.url,flush=True)
        raise
    finally:
        ctx.close()

if __name__=='__main__':
    with subprocess.Popen(['node','--input-type=module','-e',BASE['SERVER']],cwd=ROOT,
                          stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as server:
        try:
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=os.getenv('WISAA_CHROMIUM'))
                for width in (1366,390,320):
                    check(server,browser,width)
                browser.close()
        finally:
            server.terminate()
