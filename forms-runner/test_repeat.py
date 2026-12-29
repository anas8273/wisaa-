"""Local integration check. No browser or sockets. Run from the runner directory or via unittest."""
import json, sys, tempfile, time, hashlib, unittest
from pathlib import Path


def run_checks(base=None):
    if base is not None:
        resolved = str(Path(base).resolve())
        if resolved not in sys.path:
            sys.path.insert(0, resolved)
    import runner
    from test_runner import TestRunner, request, EDIT
    TestRunner.setUpClass()
    draft=TestRunner.draft
    reordered=dict(reversed(list(draft.items())))
    checks={}
    def record(label,test): checks[label]=test
    def fake(data,*,allow_template):
        return dict(editUrl=EDIT,verified=True)
    with tempfile.TemporaryDirectory() as folder:
        def ledger():
            result=runner.Ledger(folder,owner='unit-A')
            result.until=time.monotonic()+60
            return result
        l=ledger()
        old=request(draft)
        other=request(reordered,'c'*64,'B'*32)
        record('acceptFirst',l.submit(old)[0]==202)
        record('unchangedRetryWhilePending',l.submit(old)[0]==200)
        record('heldDuringWrite',l.submit(other)[0]==429)
        l.step(fake)
        l.close()
        l=ledger()
        record('oldReceiptAfterRestart',l.submit(old)[1].get('editUrl')==EDIT)
        next_code,out=l.submit(other)
        record('samePayloadNewIdentity',next_code==409)
        record('noCrossScopeLink',not out)
        record('singleJob',l.db.execute('SELECT COUNT(*) FROM jobs').fetchone()[0]==1)
        record('originalStillAccessible',l.submit(old)[1].get('editUrl')==EDIT)
        if not l.queue.empty(): l.step(fake)
        record('realChangeCreatesNewJob',l.submit(request(dict(draft,title='تدريب احتياطي'),'d'*64,'C'*32))[0]==202)
        l.step(lambda *a,**kw:{})
        l.until=time.monotonic()+30
        record('ambiguousFailurePreventsDuplicate',l.submit(request(dict(draft,title='تدريب احتياطي'),'e'*64,'D'*32))[0]==409)
        l.close()
    runner_sha=hashlib.sha256(Path(runner.__file__).read_bytes()).hexdigest()
    return checks, runner_sha


class RepeatTests(unittest.TestCase):
    def test_repeat_invariants(self):
        checks, _ = run_checks(Path(__file__).resolve().parent)
        for label, ok in checks.items():
            with self.subTest(check=label):
                self.assertTrue(ok)


if __name__=='__main__':
    base=sys.argv[1] if len(sys.argv)>1 else Path(__file__).resolve().parent
    checks, runner_sha = run_checks(base)
    print(json.dumps(dict(sha256=runner_sha,passed=sum(checks.values()),total=len(checks),checks=checks,live=False),indent=2))
    sys.exit(0 if all(checks.values()) else 1)
