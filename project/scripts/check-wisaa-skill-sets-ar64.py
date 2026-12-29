"""Run against built local assets only. Requires Chromium, Playwright and PyMuPDF."""
from pathlib import Path
import subprocess,os,sys,json,fitz,collections
from urllib.parse import urlparse,urlencode
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parents[1]
dst=Path(sys.argv[1]).resolve()
dst.mkdir(exist_ok=True,parents=True)
origin=os.getenv('WISAA_TEST_ORIGIN','https://review.test').rstrip('/')
u=origin+'/wisaa/archive'
static=base/'dist/client/__review81_static__'
page=subprocess.check_output(['node','--input-type=module','-e',"""import {renderArchive} from './cloudflare/published81/wisaa/archive-page.mjs';console.log(renderArchive('20261227ws39'))"""],cwd=base)
def serve(r):
    path=urlparse(r.request.url).path
    if r.request.url.split('?')[0].split('#')[0]==u:
        return r.fulfill(body=page,content_type='text/html; charset=utf-8')
    if not r.request.url.startswith(origin+'/'):return r.abort()
    f=(static/path.removeprefix('/assets/').lstrip('/')).resolve()
    if static in f.parents and f.is_file():return r.fulfill(path=f)
    r.abort()
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('WISAA_CHROMIUM'),args=['--disable-gpu','--disable-dev-shm-usage'])
    p=b.new_page(viewport=dict(width=320,height=780),service_workers='block')
    p.route('**/*',serve)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_default_timeout(15000)
    p.add_init_script('window.print=()=>{window.printed=document.querySelectorAll("#paper .sheet").length}')
    p.goto(u)
    p.fill('#query','ملخصات كيمياء ثالث ثانوي ف٢');p.press('#query','Enter')
    p.evaluate('document.fonts.ready')
    title=p.locator('.summaryTile h3').first
    pos=title.bounding_box()
    assert pos['y']+pos['height']<=780,pos
    print("first heading",pos,flush=True)
    p.screenshot(path=dst/'Mobile.png')
    p.set_viewport_size(dict(width=1366,height=900))
    p.locator('#query').blur()
    p.screenshot(path=dst/'Desktop.png')
    models=p.evaluate('wisaaArchiveData.skillModels')
    assert len({m['key'] for m in models})==len(models)==16
    assert set(collections.Counter(m['courseKey'] for m in models).values())=={2}
    assert set(m['courseKey'] for m in models)==set(p.evaluate('wisaaArchiveData.courses.filter(c=>c.supplement).map(c=>c.key)'))
    assert len({i['stem'] for m in models for i in m['items']})==160
    p.set_viewport_size(dict(width=390,height=844))
    results=[]
    for ordinal,m in enumerate(models):
        if ordinal and ordinal%4==0:
            p.context.close()
            p=b.new_page(viewport=dict(width=390,height=844),service_workers='block')
            p.route('**/*',serve)
            p.on('pageerror',lambda e:errors.append(str(e)))
            p.set_default_timeout(15000)
            p.add_init_script('window.print=()=>{window.printed=document.querySelectorAll("#paper .sheet").length}')
        k=m['key'];assert len(m['items'])==10
        loc=dict(mode='courses',grade=m['grade'],term=m['term'],subject=m['subject'])
        p.goto(u+'#'+urlencode(loc))
        p.locator('[data-model-key="'+k+'"]').first.click()
        assert p.locator('#study fieldset').count()==10
        assert 'unit='+k in p.url
        assert p.evaluate('document.body.scrollWidth<=innerWidth')
        assert p.get_by_text('طباعة الإجابات وتفسيرها',exact=True).count()==0
        p.get_by_text('طباعة ورقة التدريب',exact=True).click()
        def output(kind,expected):
            f=dst/(k+'-'+kind+'.pdf')
            assert p.evaluate('printed')==expected
            fields=p.locator('#paper .question').all_inner_texts()
            assert len(fields)==10
            for i,row in enumerate(fields):
                item=m['items'][i]
                assert len(set(item['options']))==4 and 0<=item['answer']<4
                if kind=='student':
                    assert item['stem'] in row and item['why'] not in row and all(o in row for o in item['options']),(k,i,row)
                else:assert item['why'] in row and item['options'][item['answer']] in row
            p.pdf(path=f,format='A4',print_background=True)
            with fitz.open(f) as d:
                assert len(d)==expected,(k,kind,len(d))
                for pg in d:
                    assert len(pg.get_text())>120 and len(pg.get_links())>0
                    for line in pg.get_text('blocks'):
                        assert -1<=line[0] and line[2]<pg.rect.width+1 and line[3]<pg.rect.height+1
        output('student',3)
        for i,q in enumerate(m['items']):
            p.locator('input[name=item%d]'%i).nth(q['answer']).check()
        p.reload()
        assert p.locator('#study input:checked').count()==10,k
        p.get_by_text('صحّح إجاباتي',exact=True).click()
        assert p.locator('#study fieldset.correct').count()==10
        p.get_by_text('طباعة الإجابات وتفسيرها',exact=True).click()
        output('teacher',2)
        p.get_by_text('إعادة التدريب',exact=True).click()
        assert not p.locator('#study input:checked').count()
        for i,q in enumerate(m['items']):
            p.locator('input[name=item%d]'%i).nth((q['answer']+(i==9))%4).check()
        p.get_by_text('صحّح إجاباتي',exact=True).click()
        assert p.locator('#study fieldset.correct').count()==9 and p.locator('#study fieldset.miss').count()==1
        assert m['items'][-1]['tip'] in p.locator('#study form .tips').inner_text()
        print(k,'OK',flush=True);results.append(k)
    p.goto(u+'#mode=practice&grade=1&term=1&unit='+models[-1]['key'])
    p.wait_for_timeout(100)
    assert not p.locator('#study fieldset').count()
    assert not errors,errors
    (dst/'results.json').write_text(json.dumps(dict(sets=results,questions=160,printed=32,pages=80,firstTitle=pos,wrongGradeRejected=True,pageErrors=errors),indent=2))
    b.close()
