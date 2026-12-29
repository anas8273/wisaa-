"""Chromium local-only QA against the real wizard, source bank and teacher draft.
Run after the local build. No Microsoft, hosted identity or LLM calls.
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
  const pathname=new URL(req.url||req).pathname;
  const name=pathname.startsWith('/__wisaa_private/bank/v8-1447h/') ? 'cloudflare/published81/wisaa/bank-packs/v8-1447h/'+pathname.split('/').at(-1) : 'dist/public-draft/assets'+pathname;
  if(!existsSync(name))return new Response('',{status:404});
  const mime={js:'text/javascript',css:'text/css',mjs:'text/javascript',json:'application/json',svg:'image/svg+xml'};
  return new Response(readFileSync(name),{headers:{'Content-Type':mime[name.split('.').pop()]||'application/octet-stream'}});
}}};
for await(const url of createInterface({input:process.stdin})){
  const r=JSON.parse(url);
  const q=new Request(r.url,{method:r.method,headers:{origin:'https://test.invalid','Content-Type':'application/json'},body:r.data||undefined}),res=await routeWisaa(q,env,{})||await env.ASSETS.fetch(q);
  console.log(JSON.stringify({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer()).toString('base64')}));
}
"""
def check(server, browser, width):
    sent=[]
    def respond(route):
        request=route.request
        url=request.url
        if not url.startswith(ORIGIN+'/'):
            return route.abort()
        if request.method!='GET':
            if not url.startswith(ORIGIN+'/api/wisaa/content/generate'):
                return route.abort()
            sent.append(request.post_data_json)
        for name in ['create-wizard.js','create-wizard.css','google-draft.mjs']:
            if url.split('?')[0].endswith('/'+name):
                return route.fulfill(path=W/name,content_type='text/css' if name.endswith('.css') else 'text/javascript')
        server.stdin.write(json.dumps({'method':request.method,'url':url,'data':request.post_data})+'\n')
        server.stdin.flush()
        for line in server.stdout:
            if line.startswith('{'):
                data=json.loads(line)
                data['body']=base64.b64decode(data['body'])
                if request.method=='POST':
                    print('API',data['status'],data['body'][:140].decode(errors='ignore'),flush=True)
                return route.fulfill(**data)
        raise RuntimeError('Local asset server stopped')

    page=browser.new_page(viewport={'width':width,'height':844},service_workers='block')
    page.route('**/*',respond)
    page.on('pageerror',lambda e: print('page error',e,flush=True))
    page.set_default_timeout(5500)
    page.goto(ORIGIN+'/wisaa/create?prompt=اختبار نهائي علوم خامس ابتدائي الفصل الأول 1447 من ٢٠ سؤالًا بدرجة للسؤال')
    try:
        if width<700:
            page.locator('#cw-primary-plan').select_option('challenge')
            page.locator('#cw-prompt-assemble-now').click()
        else:
            page.locator('summary').filter(has_text='خطط إضافية من بنك النهائي').click()
            page.locator('#cw-bank-challenge').click()
        page.locator('#cw-approval').wait_for(state='attached')
        assert len(sent)==1
        q=sent[0]
        assert q['types']==['mcq'] and q['count']==20 and q['mode']=='bank'
        assert q['difficulty']=='hard' and not q.get('difficultyMix') and not q.get('topic')
        snapshot=page.evaluate("JSON.parse(sessionStorage[Object.keys(sessionStorage).find(k=>k.startsWith('wisaa_create_v2:'))])")
        assert len(snapshot['items'])==20 and snapshot['difficulty']=='hard'
        assert 'تحدّ' in snapshot['genNote']
        assert 'تحدّ' in page.locator('body').inner_text()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        print('PASS',width,'20 hard MCQ, compound disclosure and no overflow')
    except Exception:
        print('requests',str(sent)[:550])
        print(page.locator('body').inner_text()[:1450])
        raise
    finally:
        page.close()

if __name__ == '__main__':
    with subprocess.Popen(['node','--input-type=module','-e',SERVER],cwd=ROOT,
                          stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as server:
        try:
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=os.getenv('WISAA_CHROMIUM'))
                check(server,browser,360)
                check(server,browser,1366)
                browser.close()
        finally:
            server.terminate()
