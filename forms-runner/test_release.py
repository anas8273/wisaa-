"""Local owner, expiration, restart regressions. No credentials or real users."""
import hashlib, json, tempfile, time, unittest, threading, http.client
from unittest.mock import Mock
import runner
import test_runner as fixtures
from test_runner import TOKEN, EDIT, JOB, request
OWNER='synthetic-test-owner'
def tag(owner=OWNER): return hashlib.sha256(owner.encode()).hexdigest()

class Release(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        fixtures.TestRunner.setUpClass()
        cls.draft=fixtures.TestRunner.draft
        cls.body=request(cls.draft)
    def setUp(self):
        self.dir=tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.start()
        self.addCleanup(lambda:self.s.close())
    def start(self):
        self.s=runner.Ledger(self.dir.name,owner=OWNER)
        self.s.until=time.monotonic()+30
    def restart(self):
        self.s.close()
        self.start()
    def server(self):
        srv=runner.service(self.s,TOKEN,0)
        threading.Thread(target=srv.serve_forever,daemon=True).start()
        self.addCleanup(srv.server_close)
        self.addCleanup(srv.shutdown)
        def call(url,body=None,digest=tag()):
            headers={'Authorization':'Bearer '+TOKEN,'Content-Type':'application/json'}
            if digest:headers['X-Wisaa-Owner']=digest
            c=http.client.HTTPConnection(*srv.server_address,timeout=4)
            try:
                c.request('POST' if body else 'GET',url,body,headers)
                response=c.getresponse()
                return response.status,json.loads(response.read())
            finally:c.close()
        return call
    def test_mismatched_operator(self):
        call=self.server()
        for digest in (None,tag('different')):
            self.assertEqual(call('/ready',digest=digest),(403,{}))
            self.assertEqual(call('/jobs',self.body,digest=digest),(403,{}))
            self.assertEqual(call('/jobs/'+JOB,digest=digest),(403,{}))
        self.assertTrue(self.s.queue.empty())
        self.assertEqual(call('/jobs',self.body)[0],202)
    def test_expired_result_hidden(self):
        call=self.server()
        self.assertEqual(call('/jobs',self.body)[0],202)
        self.s.step(lambda *a,**kw:dict(editUrl=EDIT,verified=True))
        self.assertEqual(call('/jobs/'+JOB)[1]['editUrl'],EDIT)
        self.s.until=0
        self.assertEqual(call('/jobs/'+JOB),(503,{}))
        self.assertEqual(call('/jobs',self.body),(503,{}))
        self.assertTrue(self.s.queue.empty())
    def test_queued_interrupted_before_dispatch(self):
        self.assertEqual(self.s.submit(self.body)[0],202)
        self.restart()
        self.assertEqual(self.s.submit(request(dict(self.draft,title='other')))[0],409)
        self.assertEqual(self.s.submit(self.body)[0],202)
        self.assertEqual(self.s.submit(self.body)[0],200)
        work=Mock(return_value=dict(editUrl=EDIT,verified=True))
        self.s.step(work)
        self.restart()
        self.assertEqual(self.s.submit(self.body)[1]['editUrl'],EDIT)
        work.assert_called_once()
        self.assertTrue(self.s.queue.empty())
    def test_expired_during_result(self):
        def slow(*a,**kw):
            self.s.until=0
            return dict(editUrl=EDIT,verified=True)
        self.assertEqual(self.s.submit(self.body)[0],202)
        self.s.step(slow)
        self.assertEqual(self.s.submit(self.body),(503,{}))
        self.restart()
        self.assertEqual(self.s.submit(self.body)[1]['editUrl'],EDIT)
        self.assertTrue(self.s.queue.empty())
    def test_no_retry_of_started_job(self):
        self.assertEqual(self.s.submit(self.body)[0],202)
        def unknown(*a,**kw):raise KeyboardInterrupt()
        with self.assertRaises(KeyboardInterrupt):self.s.step(unknown)
        self.restart()
        self.assertEqual(self.s.submit(self.body),(200,dict(id=JOB,status='failed')))
        self.assertTrue(self.s.queue.empty())
if __name__=='__main__': unittest.main()
