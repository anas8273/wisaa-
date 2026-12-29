"""Offline Chromium acceptance after building the draft. No Microsoft requests.
Requires Python Playwright and Node 24. Set WISAA_CHROMIUM for a custom browser.
Uses the actual wizard and adapter. Mocks content validation and companion responses.
"""
import base64
import json
import os
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
W = ROOT / 'cloudflare/published81/wisaa'
ORIGIN = 'https://test.invalid'
JOBS = 'http://127.0.0.1:8765/jobs'
SERVER = r"""
import {registerHooks} from 'node:module';
import {readFileSync,existsSync} from 'node:fs';
import {createInterface} from 'node:readline';
registerHooks({load(url,c,next){
  if(url.endsWith('?raw')||/\.(css|html|svg|txt)$/.test(new URL(url).pathname))
    return {format:'module',shortCircuit:true,source:'export default '+JSON.stringify(readFileSync(new URL(url),'utf8'))+';'};
  return next(url,c);
}});
const {routeWisaa}=await import('./cloudflare/published81/wisaa/wisaa-api.js');
const env={ASSETS:{fetch:async req=>{
  const name='dist/public-draft/assets'+new URL(req.url||req).pathname;
  if(!existsSync(name))return new Response('',{status:404});
  const mime={js:'text/javascript',css:'text/css',mjs:'text/javascript',json:'application/json',svg:'image/svg+xml'};
  return new Response(readFileSync(name),{headers:{'Content-Type':mime[name.split('.').pop()]||'application/octet-stream'}});
}}};
for await(const url of createInterface({input:process.stdin})){
  const q=new Request(url),res=await routeWisaa(q,env,{})||await env.ASSETS.fetch(q);
  console.log(JSON.stringify({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer()).toString('base64')}));
}
"""
FIXTURE = """
() => {
  const k=Object.keys(sessionStorage).find(x=>x.startsWith('wisaa_create_v2:'));
  const s=JSON.parse(sessionStorage[k]);
  s.phase=2;
  s.parsed=true;
  s.items=Array.from({length:10},(_,i)=>({
    id:'q'+i,type:'mcq',stem:'اختر الإجابة الصحيحة '+(i+1),
    options:[{id:'opt_1',text:'الأول'},{id:'opt_2',text:'الثاني'}],
    answerKey:'opt_1',sourceType:'teacher_authored'
  }));
  s.items[0].options.forEach((o,i)=>{
    const cv=document.createElement('canvas');
    cv.width=160;cv.height=140;
    const c=cv.getContext('2d');
    c.fillStyle='white';c.fillRect(0,0,160,140);
    c.fillStyle=i?'red':'green';c.fillRect(20,20,80+i*30,70);
    o.media={type:'image',src:cv.toDataURL(),alt:'صورة '+i};
  });
  s.print.total=10;
  s.print.keyStyle='separate';
  sessionStorage[k]=JSON.stringify(s);
}
"""

def check(server, browser, width, duplicate):
    sent = []
    validations = []
    def respond(route):
        request = route.request
        url = request.url
        if url.startswith(JOBS):
            tag = 'a' * 32
            headers = {'Access-Control-Allow-Origin': ORIGIN,
                       'Access-Control-Allow-Headers':'X-Wisaa-Client, Content-Type',
                       'Access-Control-Allow-Methods':'GET,POST,OPTIONS',
                       'Access-Control-Allow-Private-Network':'true'}
            if request.method == 'OPTIONS':
                return route.fulfill(status=204, headers=headers)
            if request.method == 'POST':
                sent.append(request.post_data_json)
                return route.fulfill(headers=headers, json={'id':tag})
            return route.fulfill(headers=headers, json={
                'id':tag, 'status':'ready',
                'editUrl':'https://forms.office.com/Pages/DesignPageV2.aspx?id=test',
                'duplicateUrl':'https://forms.office.com/Pages/ShareFormPage.aspx?id=test&sharetoken=token'
            })
        if not url.startswith(ORIGIN+'/'):
            return route.abort()
        if url.startswith(ORIGIN+'/api/wisaa/content/validate'):
            validations.append(request.post_data_json)
            return route.fulfill(json={'hasCriticalErrors':False})
        if request.method != 'GET':
            return route.abort()
        for name in ['create-wizard.js','create-wizard.css','google-draft.mjs']:
            if url.split('?')[0].endswith('/'+name):
                mime = 'text/css' if name.endswith('css') else 'text/javascript'
                return route.fulfill(path=W/name, content_type=mime)
        server.stdin.write(url+'\n')
        server.stdin.flush()
        for line in server.stdout:
            if line.startswith('{'):
                data=json.loads(line)
                data['body']=base64.b64decode(data['body'])
                return route.fulfill(**data)
        raise RuntimeError('Local asset server stopped')

    page=browser.new_page(viewport={'width':width,'height':844},service_workers='block')
    page.route('**/*',respond)
    page.set_default_timeout(15000)
    page.goto(ORIGIN+'/wisaa/create?prompt=اختبار علوم خامس ابتدائي الفصل الأول 1447 من ٥ أسئلة بدرجتين للسؤال')
    for _ in range(100):
        if page.evaluate("Object.keys(sessionStorage).some(k=>k.startsWith('wisaa_create_v2:'))"):
            break
        page.wait_for_timeout(100)
    page.add_init_script("("+FIXTURE+")()")
    page.goto(ORIGIN+'/wisaa/create')
    quick=page.locator('#cw-review-ms')
    assert quick.is_disabled()
    for item in page.locator('#cw-approval input[id^="cw-chk-"]').all():
        item.check()
    assert quick.is_enabled() and not sent
    if duplicate:
        page.locator('#cw-review-a4').click()
        page.locator('#cw-ms-template').check()
        page.locator('#cw-ms-shortcut').click()
    else:
        quick.click()
    page.locator('#cw-ms-result a').first.wait_for()
    assert len(validations)==1 and validations[0]['teacherApproved']
    assert len(sent)==1 and sent[0]['createTemplate'] is duplicate
    assert len(sent[0]['questions'])==10 and sent[0]['totalPoints']==10
    first=sent[0]['questions'][0]
    assert first['key']==0 and first['image'].startswith('data:image/png;base64,')
    assert first['options'][0].startswith('الشكل ١') and first['options'][1].startswith('الشكل ٢')
    assert bool(page.locator('#cw-ms-copy').count()) is duplicate
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    if duplicate:
        page.locator('#cw-ms-template').uncheck()
        assert not page.locator('#cw-ms-copy').count()
    page.close()
    print(f'PASS {width} approved, image options, one job, consent={duplicate}')

if __name__ == '__main__':
    with subprocess.Popen(['node','--input-type=module','-e',SERVER],cwd=ROOT,
                          stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as server:
        try:
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=os.getenv('WISAA_CHROMIUM'))
                check(server,browser,360,False)
                check(server,browser,1366,True)
                browser.close()
        finally:
            server.terminate()
