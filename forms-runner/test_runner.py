import io, os, json, subprocess, tempfile, threading, http.client, time, unittest
from pathlib import Path
import runner
ROOT=Path(__file__).resolve().parents[1]
_DEFAULT_SITE=ROOT/'wisaa' if (ROOT/'wisaa').exists() else ROOT/'project'
SITE=Path(os.environ.get('WISAA_SITE',_DEFAULT_SITE)).resolve()
PYZ=SITE/'worker/private/Wisaa-Teacher.pyz'
TOKEN='k'*40
EDIT='https://forms.cloud.microsoft/Pages/DesignPageV2.aspx?id=demo&subpage=design'
JOB='b'*64
def request(draft,id=JOB,source='A'*32):
    return json.dumps(dict(draft=draft,id=id,sourceId=source)).encode()
class TestRunner(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runner.load_worker(PYZ)
        from PIL import Image, ImageDraw
        img=Image.new("RGB",(160,120),"white")
        ImageDraw.Draw(img).rectangle((30,10,130,110),outline="blue",width=3)
        data=io.BytesIO()
        img.save(data,format='PNG')
        cls.draft=json.loads(subprocess.check_output(['node','--input-type=module','-e',"""
import {prepareMs25} from './cloudflare/published81/wisaa/google-draft.mjs';
import {readFileSync} from "node:fs";
const src='data:image/png;base64,'+readFileSync(0).toString('base64');
const input={title:'تدريب',includeKey:true,teacherTools35:true,reviewed:true,questions:[{stem:'حدّد الإجابة الصحيحة',type:'mcq',points:1,answerKey:'opt_1',options:['أ','ب'],media:{type:'image',src,alt:'PRIVATE_ALT'}}]};
process.stdout.write(JSON.stringify(await prepareMs25(input)));
"""],cwd=SITE,input=data.getvalue()))
    def setUp(self):
        t=tempfile.TemporaryDirectory()
        self.folder=t.name
        self.addCleanup(t.cleanup)
        self.s=runner.Ledger(t.name)
        self.addCleanup(lambda:self.s.close())
        self.raw=request(self.draft)
    def restart(self):
        self.s.close()
        self.s=runner.Ledger(self.folder)
    def activate(self): self.s.until=time.monotonic()+30
    def test_http_image_roundtrip(self):
        with runner.service(self.s,TOKEN,0) as server:
            threading.Thread(target=server.serve_forever,daemon=True).start()
            def call(path,body=None,token=TOKEN):
                c=http.client.HTTPConnection(*server.server_address,timeout=5)
                c.request('POST' if body else 'GET',path,body,{'Authorization':'Bearer '+token,'Content-Type':'application/json'})
                response=c.getresponse()
                self.assertEqual(response.getheader('Cache-Control'),'no-store')
                result=response.status,json.loads(response.read())
                c.close()
                return result
            try:
                self.assertEqual(call('/ready',token='invalid')[0],401)
                self.assertEqual(call('/ready'),(200,{'ready':False}))
                self.assertEqual(call('/jobs',self.raw)[0],503)
                self.activate()
                self.assertEqual(call('/jobs',self.raw)[0],202)
                self.assertEqual(call('/jobs',self.raw)[0],200)
                self.assertEqual(call('/jobs',request(self.draft,'c'*64,'B'*32))[0],429)
                seen=[]
                def fake(data,*,allow_template):
                    seen.append((data,allow_template,call('/jobs',self.raw)[1]['status']))
                    return dict(editUrl=EDIT,verified=True)
                self.s.step(fake)
                self.assertEqual(seen,[(self.draft,False,'running')])
                self.assertEqual(call('/jobs/'+JOB),(200,dict(id=JOB,status='ready',editUrl=EDIT)))
                self.assertEqual(call('/jobs/'+JOB,token='bad')[0],401)
            finally:server.shutdown()
        self.restart()
        self.assertEqual(self.s.submit(self.raw)[1]['editUrl'],EDIT)
        self.assertNotIn(b'data:image/',(Path(self.folder)/'jobs.sqlite').read_bytes())
    def test_restart_ambiguous(self):
        self.activate()
        self.assertEqual(self.s.submit(self.raw)[0],202)
        def stop(*a,**kw):raise KeyboardInterrupt()
        with self.assertRaises(KeyboardInterrupt):self.s.step(stop)
        self.restart()
        self.assertEqual(self.s.submit(self.raw),(200,dict(id=JOB,status='failed')))
        self.assertTrue(self.s.queue.empty())
    def test_scope(self):
        self.activate()
        self.assertEqual(self.s.submit(self.raw)[0],202)
        for body in [request(self.draft,'c'*64),request(self.draft,source='B'*32),request(dict(self.draft,title='نسخة أخرى'))]:
            self.assertEqual(self.s.submit(body)[0],409)
        with self.assertRaises(BlockingIOError): runner.Ledger(self.folder)
    def test_no_share(self):
        self.activate()
        for draft in [dict(self.draft,createTemplate=True),dict(self.draft,title='https://example.org'),dict(self.draft,questions=[]),dict(self.draft,questions=[dict(self.draft['questions'][0],image='https://example.org')])]:
            self.assertEqual(self.s.submit(request(draft))[0],422)
        self.assertEqual(self.s.submit(self.raw)[0],202)
        self.s.step(lambda *a,**kw:dict(editUrl=EDIT+'&sharetoken=bad',verified=True))
        self.assertEqual(self.s.read(JOB),(200,dict(id=JOB,status='failed')))
        self.assertFalse(self.s.ready())
    def test_duplicate_json_fields(self):
        self.activate()
        self.assertEqual(self.s.submit(b'{"draft":{},'+self.raw[1:])[0],422)
        self.assertEqual(self.s.submit(self.raw)[0],202)
    def test_incomplete_or_unverified(self):
        self.activate()
        self.assertEqual(self.s.submit(self.raw)[0],202)
        self.s.step(lambda *a,**kw:dict(editUrl=EDIT,verified=False))
        self.assertEqual(self.s.read(JOB),(200,dict(id=JOB,status='failed')))
        self.assertFalse(self.s.ready())
    def test_import_pinned_worker(self):
        path=Path(self.folder)/'invalid.pyz'
        path.write_bytes(b'not worker24')
        with self.assertRaises(ValueError):runner.load_worker(path)
if __name__=='__main__':unittest.main()
