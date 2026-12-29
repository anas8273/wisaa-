"""Synthetic lifecycle tests. Never start a browser or connect to Microsoft."""
import tempfile, time, unittest
from pathlib import Path
from unittest.mock import patch
import runner
from test_runner import PYZ

class GuardTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runner.load_worker(PYZ)
    def test_disallow_different_owner(self):
        with tempfile.TemporaryDirectory() as folder:
            runner.Ledger(folder,owner='synthetic-A').close()
            runner.Ledger(folder,owner='synthetic-A').close()
            with self.assertRaises(PermissionError):
                runner.Ledger(folder,owner='synthetic-B')
            runner.Ledger(folder,owner='synthetic-A').close()
            self.assertNotIn(b'synthetic-A',(Path(folder)/'jobs.sqlite').read_bytes())
    def test_refuse_ambiguous_upgrade(self):
        with tempfile.TemporaryDirectory() as folder:
            ledger=runner.Ledger(folder)
            with ledger.db:
                ledger.db.execute("INSERT INTO jobs VALUES ('j','s','d','ready','e')")
            ledger.close()
            with self.assertRaises(PermissionError):
                runner.Ledger(folder,owner='synthetic-A')
    def test_expired_while_waiting(self):
        class Page:
            closed=False
            def is_closed(self): return self.closed
            def close(self): self.closed=True
        class Browser:
            def _open_home(self,*args):
                ledger.until=0
                return page
        with tempfile.TemporaryDirectory() as folder:
            ledger=runner.Ledger(folder)
            try:
                ledger.until=time.monotonic()+30
                page=Page()
                with patch('worker24.run_job') as job:
                    with self.assertRaises(PermissionError):
                        runner.authorized_job(ledger,Browser(),lambda:True,{})
                    job.assert_not_called()
                    self.assertTrue(page.closed)
            finally:
                ledger.close()
    def test_authorized_once(self):
        class Page:
            closed=False
            def is_closed(self):return self.closed
            def close(self):self.closed=True
        page=Page()
        class Browser:
            def _open_home(self,*args):return page
        with tempfile.TemporaryDirectory() as folder:
            ledger=runner.Ledger(folder)
            try:
                ledger.until=time.monotonic()+30
                with patch('worker24.run_job') as job:
                    data={'title':'synthetic'}
                    runner.authorized_job(ledger,Browser(),lambda:True,data)
                    job.assert_called_once_with(page,data,allow_template=False)
                    self.assertTrue(page.closed)
            finally:
                ledger.close()
    def test_expired_before_waiting(self):
        with tempfile.TemporaryDirectory() as folder:
            ledger=runner.Ledger(folder)
            try:
                with self.assertRaises(PermissionError):
                    runner.authorized_job(ledger,None,lambda:True,{})
            finally:
                ledger.close()
    def test_health(self):
        class Home:
            closed=False
            def is_closed(self):return self.closed
        class Browser:
            def is_connected(self):return True
        home=Home()
        with patch('worker24.wait_for_home') as wait:
            self.assertTrue(runner.healthy(home,Browser()))
            wait.side_effect=RuntimeError()
            self.assertFalse(runner.healthy(home,Browser()))
            home.closed=True
            self.assertFalse(runner.healthy(home,Browser()))
            self.assertEqual(wait.call_count,2)
if __name__=='__main__':unittest.main()
