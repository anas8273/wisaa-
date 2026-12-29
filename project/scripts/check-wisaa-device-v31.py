"""One mobile page to an actual encrypted local server. Browser simulation, stub Microsoft, offline."""
import base64
import json
import os
import runpy
import subprocess
import sys
from http.client import HTTPConnection
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools/wisaa-forms'))
from phone31 import make_phone
v27 = runpy.run_path(str(ROOT/'scripts/check-wisaa-forms-quick-v27.py'))
ORIGIN = v27['ORIGIN']
APP = ORIGIN + '/wisaa/create'
EDIT = 'https://forms.cloud.microsoft/Pages/DesignPageV2.aspx?id=test&subpage=design'
TEMPLATE = 'https://forms.cloud.microsoft/Pages/ShareFormPage.aspx?id=test&sharetoken=dummy'
USER = 'a' * 32
# Add one incompressible raster to force several independent SQL chunks.
LARGE_IMAGE = """() => {
  const k=Object.keys(sessionStorage).find(x=>x.startsWith('wisaa_create_v2:'));
  const s=JSON.parse(sessionStorage[k]), cv=document.createElement('canvas');
  cv.width=400;cv.height=400;
  const c=cv.getContext('2d'), img=c.createImageData(400,400);
  let seed=123456789;
  for(let i=0;i<img.data.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    img.data[i]=(i%4===3)?255:seed>>>24;
  }
  c.putImageData(img,0,0);
  s.items[1].media={type:'image',src:cv.toDataURL(),alt:'صورة فحص نقل متعدد الأجزاء'};
  sessionStorage[k]=JSON.stringify(s);
  return s.items[1].media.src;
}"""

# Reuse the offline asset adapter. Use the actual guarded API, a synthetic
# teacher session and an in-memory D1 equivalent with the current migration.
SERVER = v27['SERVER'].split('for await(const url of')[0] + r"""
import {DatabaseSync} from 'node:sqlite';
const db=new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON; CREATE TABLE nafs_school_members (teacher_id TEXT,school_id TEXT,active INTEGER,role TEXT); CREATE TABLE nafs_schools (id TEXT,name TEXT);');
db.exec(readFileSync('cloudflare/migrations/0023_wisaa_forms_relay.sql','utf8'));
env.CLASSROOM_ORIGIN='https://test.invalid';
env.DB={
  prepare(sql){
    const stmt=db.prepare(sql);
    return {bind(...params){
      const read=()=>stmt.all(...params);
      return {all:()=>({results:read()}),first:()=>read()[0]||null,
        run:()=>stmt.columns().length?{results:read()}:{meta:stmt.run(...params)}};
    }};
  },
  batch(statements){
    db.exec('BEGIN');
    try {const out=statements.map(s=>s.run());db.exec('COMMIT');return out;}
    catch(e){db.exec('ROLLBACK');throw e;}
  }
};
for await(const line of createInterface({input:process.stdin})){
  const {url,teacherId,init}=JSON.parse(line);
  const previous={fetch:async()=>Response.json({teacher:{id:teacherId},csrf:'local-fixture'})};
  const req=new Request(url,init);
  const res=await routeWisaa(req,env,{},{previous})||await env.ASSETS.fetch(req);
  console.log(JSON.stringify({status:res.status,headers:Object.fromEntries(res.headers),
    body:Buffer.from(await res.arrayBuffer()).toString('base64')}));
}
"""

def exchange(worker,url,teacher=USER,init=None):
    worker.stdin.write(json.dumps(dict(url=url,teacherId=teacher,init=init or {}))+'\n')
    worker.stdin.flush()
    for line in worker.stdout:
        if line.startswith('{'):
            result=json.loads(line)
            result['body']=base64.b64decode(result['body'])
            return result
    raise RuntimeError('Local router stopped')


def run(worker,browser,service,sent):
    events,local,errors,validations=[],[],[],[]
    rasters=[]
    def start(width,phone):
        ctx=browser.new_context(viewport={'width':width,'height':844},service_workers='block',
                                is_mobile=phone,has_touch=phone,locale='ar-SA')
        ctx.add_cookies([{'url':ORIGIN,'name':'__Host-nafs_teacher','value':('a' if phone else 'b')*64,'secure':True}])
        page=ctx.new_page()
        page.set_default_timeout(15000)
        def respond(route):
            req=route.request
            u=urlsplit(req.url)
            if u.netloc=='127.0.0.1:8765':
                local.append((phone,req.method,u.path.split('/')[1]))
                assert phone and u.path=='/device31'
                if req.method=='POST':
                    assert set(req.post_data_json)=={'id','data'}
                    assert all(x not in req.post_data for x in ('data:image','sharetoken','اختر الإجابة','classroom'))
                headers={k:v for k,v in req.all_headers().items() if k in {
                    'origin','content-type','x-wisaa-client','access-control-request-method',
                    'access-control-request-headers','access-control-request-private-network'}}
                conn=HTTPConnection('127.0.0.1',service.server_port,timeout=6)
                try:
                    conn.request(req.method,u.path,req.post_data_buffer,headers)
                    res=conn.getresponse()
                    return route.fulfill(status=res.status,headers=dict(res.getheaders()),body=res.read())
                finally:
                    conn.close()
            if not req.url.startswith(ORIGIN+'/'):
                return route.abort()
            if u.path=='/api/wisaa/catalog/session':
                return route.fulfill(json={'signedIn':True})
            if u.path=='/api/classroom/me':
                return route.fulfill(json={'csrf':'local-fixture','teacher':{'id':USER}})
            if u.path=='/api/wisaa/me':
                return route.fulfill(json={'teacherId':USER,'scopeId':'personal:'+USER,'memberships':[]})
            if u.path=='/api/wisaa/content/validate':
                validations.append(req.post_data_json)
                return route.fulfill(json={'hasCriticalErrors':False})
            if u.path=='/api/wisaa/forms/relay':
                events.append('unexpected remote relay')
                return route.abort()
            if req.method!='GET':
                return route.abort()
            return route.fulfill(**exchange(worker,req.url))
        page.route('**/*',respond)
        page.on('pageerror',lambda err:errors.append(str(err)[:90]))
        page.goto(APP+'?prompt=اختبار علوم خامس ابتدائي الفصل الأول 1447 من ٥ أسئلة بدرجتين للسؤال')
        for _ in range(150):
            if page.evaluate("Object.keys(sessionStorage).some(k=>k.startsWith('wisaa_create_v2:'))"):
                break
            page.wait_for_timeout(100)
        page.evaluate(v27['FIXTURE'])
        if phone:
            rasters.append(page.evaluate(LARGE_IMAGE))
        page.goto(APP)
        page.locator('#cw-review-ms').wait_for()
        return page
    phone=start(width,True)
    try:
        phone.locator('.cw-ms-pair summary').first.click()
        field=phone.get_by_label('رمز الربط الخاص',exact=True).first
        join=phone.get_by_role('button',name='تفعيل أداة هذا الهاتف',exact=True).first
        assert not local
        field.fill('A'*43)
        join.click()
        phone.get_by_text('تعذر التحقق من أداة الهاتف',exact=False).first.wait_for()
        assert not sent and not field.input_value()
        field.fill(code)
        join.click()
        phone.get_by_text('أداة الهاتف متصلة',exact=True).first.wait_for()
        assert not field.input_value()
        if os.getenv('WISAA_CAPTURE'):
            phone.locator('.cw-ms-pair').first.screenshot(path=os.path.join(os.environ['WISAA_CAPTURE'],f'linked-{width}.png'))
        assert phone.evaluate('document.documentElement.scrollWidth <= innerWidth')
        quick=phone.locator('#cw-review-ms')
        assert quick.is_disabled()
        for item in phone.locator('#cw-approval input[id^="cw-chk-"]').all():
            item.check()
        assert quick.is_enabled() and not sent
        phone.locator('#cw-review-template').check()
        quick.click()
        phone.locator('#cw-ms-copy').wait_for(timeout=33000)
        assert len(validations)==1 and validations[0]['teacherApproved']
        assert phone.locator('#cw-ms-result a').evaluate_all('(xs)=>xs.map(x=>x.href)')==[EDIT,TEMPLATE]
        assert phone.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert len(sent)==1 and sent[0][1] is True
        draft=sent[0][0]
        assert draft['totalPoints']==10 and len(draft['questions'])==10
        item=draft['questions'][0]
        assert item['image'].startswith('data:image/png;base64,') and item['key']==0
        assert [x.split()[1] for x in item['options']]==['١','٢']
        # A repeat press should not create a second document or submit to the
        # companion a second time. Re-obtain the encrypted result by job id.
        previous=len(local)
        phone.locator('#cw-ms-go').click()
        phone.locator('#cw-ms-copy').wait_for()
        assert len(local)>previous and len(sent)==1 and not events
        assert draft['questions'][1]['image']==rasters[0]
        phone.locator('#cw-ms-template').uncheck()
        assert not phone.locator('#cw-ms-copy').count()
        phone.locator('#cw-ms-go').click()
        phone.locator('#cw-ms-result a').first.wait_for(timeout=33000)
        assert phone.locator('#cw-ms-result a').evaluate_all('(xs)=>xs.map(x=>x.href)')==[EDIT]
        assert len(sent)==2 and sent[1][1] is False
        assert not phone.locator('#cw-ms-copy').count()
        assert not events and not errors,errors
        assert phone.evaluate("!JSON.stringify([localStorage,sessionStorage]).includes('sharetoken')")
        phone.locator('.cw-ms-pair summary').last.click()
        phone.get_by_role('button',name='إنهاء الربط',exact=True).last.click()
        assert not phone.locator('#cw-ms-copy').count()
        print('PASS device-only',width,'authenticated phone bridge, wrong code rejected, no desktop or relay, duplicate push deduped, consent on/off, two images, Microsoft simulated')
    except Exception:
        print('Issues',errors,local[-4:],phone.locator('.cw-ms-pair [role=status],#cw-ms-result').all_text_contents())
        raise
    finally:
        phone.context.close()


if __name__=='__main__':
    sent=[]
    def provider(data,*,allow_template):
        sent.append((data,allow_template))
        return dict(verified=True,editUrl=EDIT.split('&')[0],duplicateUrl=TEMPLATE if allow_template else None)
    for width in (320,390,430):
        sent.clear()
        service,code=make_phone(ORIGIN,provider,0)
        with service:
            thread=Thread(target=service.serve_forever,args=(.02,),daemon=True)
            thread.start()
            try:
                with subprocess.Popen(['node','--input-type=module','-e',SERVER],cwd=ROOT,
                                      stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as worker:
                    try:
                        with sync_playwright() as pw:
                            browser=pw.chromium.launch(executable_path=os.getenv('WISAA_CHROMIUM'))
                            try:
                                run(worker,browser,service,sent)
                            finally:
                                browser.close()
                    finally:
                        worker.terminate()
            finally:
                service.shutdown()
                service.jobs.stop()
                thread.join(1)
