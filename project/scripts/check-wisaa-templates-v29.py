"""Private Forms template screen. Local app, no live MS/teacher data."""
from pathlib import Path
import json,base64,subprocess,runpy,os
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
env=runpy.run_path(str(root/'scripts/check-wisaa-forms-quick-v27.py'))
O=env['ORIGIN']
url=O+'/wisaa/create?forms=copy'
good='https://forms.cloud.microsoft/Pages/ShareFormPage.aspx?id=demo29&sharetoken=fixture'
def run(pw,proc):
    browser=pw.chromium.launch(executable_path=os.getenv('WISAA_CHROMIUM'))
    for width in (320,390,1366):
        ctx=browser.new_context(viewport=dict(width=width,height=850),is_mobile=width<700,has_touch=width<700,service_workers='block')
        hits=[]
        def send(route):
            req=route.request
            u=urlsplit(req.url)
            if not req.url.startswith(O+'/'):
                hits.append((req.url, req.headers.get('referer')))
                return route.fulfill(body='mock')
            if u.path.startswith('/api/'):
                return route.fulfill(json={'signedIn':True,'teacherId':'a'*32,'scopeId':'personal:'+'a'*32,'teacher':{'id':'a'*32},'csrf':'fixture','memberships':[]})
            if u.path.endswith(('google-draft.mjs','create-wizard.js','create-wizard.css')):
                return route.fulfill(path=root/'cloudflare/published81/wisaa'/u.path.split('/')[-1],content_type='text/css' if u.path.endswith('.css') else 'application/javascript')
            proc.stdin.write(req.url+'\n');proc.stdin.flush()
            for line in proc.stdout:
                if line.startswith('{'):
                    r=json.loads(line);r['body']=base64.b64decode(r['body'])
                    return route.fulfill(**r)
            raise RuntimeError('router closed')
        ctx.route('**/*',send)
        p=ctx.new_page();p.set_default_timeout(10000);p.goto(url)
        field=p.locator('.cw-f29 input[type=url]');field.wait_for()
        btn=p.get_by_role('button',name='فتح القالب في Microsoft',exact=True)
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        if os.environ.get('WISAA_CAPTURE'):
            p.screenshot(path=os.path.join(os.environ['WISAA_CAPTURE'],f'phone-{width}.png'))
        for bad in [good.replace('.microsoft/','.microsoft.example.org/'),good.replace('https','http'),good+'&id=demo29',good+'&ID=demo29',good+'&shareToken=x',good+'#token',good.replace('ShareFormPage','DesignPageV2'),good+'&redirect=bad',good.replace('fixture','')]:
            field.fill(bad);btn.click()
            assert 'غير مقبولة' in p.locator('.cw-f29 [role=status][aria-live=polite]').inner_text()
        assert not hits,hits
        field.fill(good)
        with ctx.expect_page() as new:
            btn.click()
        new.value.wait_for_load_state()
        assert hits==[(good,None)],hits
        assert field.input_value()=='' and p.url==url
        assert p.evaluate("!JSON.stringify([localStorage,sessionStorage]).includes('sharetoken')")
        ctx.close()
        print('PASS',width,'9 rejects, isolated navigation, cleared, no storage, no overflow')
    browser.close()
if __name__=='__main__':
    with subprocess.Popen(['node','--input-type=module','-e',env['SERVER']],cwd=root,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as proc:
        try:
            with sync_playwright() as pw:run(pw,proc)
        finally:proc.terminate()
