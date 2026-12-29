"""One private synthetic Forms test owner, one disposable browser. Cross-platform (POSIX + Windows)."""
import hashlib, hmac, json, os, re, sqlite3, sys, threading, time
try:
    import fcntl
except ImportError:
    fcntl = None
    import msvcrt
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from queue import Queue, Empty

def _lock_exclusive_nonblocking(handle):
    if fcntl is not None:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return
    handle.seek(0, os.SEEK_END)
    if handle.tell() == 0:
        handle.write('0')
        handle.flush()
    handle.seek(0)
    try:
        msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
    except OSError as exc:
        raise BlockingIOError(exc.errno, 'Owner lock is already held') from exc

def _unlock_file(handle):
    if fcntl is not None:
        try:
            fcntl.flock(handle, fcntl.LOCK_UN)
        except OSError:
            pass
        return
    try:
        handle.seek(0)
        msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
    except OSError:
        pass

PIN='cb329265801c4c995a87bb623f49f97ae34d57d6500e2898b6f21569a282c45d'
LIMIT=16*1024*1024
BILINGUAL_LABELS={
    'إنشاء اختبار جديد': re.compile(r'^(?:إنشاء اختبار جديد|New Quiz)$', re.I),
    'البدء السريع باستخدام': re.compile(r'^(?:البدء السريع باستخدام|Quick start with)$', re.I),
    'عنوان النموذج اختبار بدون عنوان': re.compile(r'^(?:عنوان النموذج اختبار بدون عنوان|(?:Form|Quiz) title.*Untitled quiz|Untitled quiz)$', re.I),
    'اختيار': re.compile(r'^(?:اختيار|Choice)$', re.I),
    'نص': re.compile(r'^(?:نص|Text)$', re.I),
    'إضافة خيار': re.compile(r'^(?:إضافة خيار|Add option)$', re.I),
    'إضافة سؤال جديد': re.compile(r'^(?:إضافة سؤال جديد|Add new(?: question)?)$', re.I),
    'إجابة صحيحة': re.compile(r'^(?:إجابة صحيحة|Correct answer)$', re.I),
    'إضافة إجابة': re.compile(r'^(?:إضافة إجابة|Add answer)$', re.I),
    'إضافة': re.compile(r'^(?:إضافة|Add)$', re.I),
    'إدراج الوسائط أو لصقها أو سحبها': re.compile(r'^(?:إدراج الوسائط أو لصقها أو سحبها|Insert media.*)$', re.I),
    'إدراج صورة': re.compile(r'^(?:إدراج صورة|Image|Insert image)$', re.I),
    'الإعدادات': re.compile(r'^(?:الإعدادات|Settings)$', re.I),
    'الإعدادات إغلاق': re.compile(r'^(?:الإعدادات إغلاق|Close Settings|Settings Close)$', re.I),
    'معاينة': re.compile(r'^(?:معاينة|Preview)$', re.I),
    'رجوع': re.compile(r'^(?:رجوع|Back)$', re.I),
    'التعاون أو التكرار': re.compile(r'^(?:التعاون أو التكرار|Collaborate or [Dd]uplicate)$', re.I),
    'الحصول على ارتباط للتكرار': re.compile(r'^(?:الحصول على ارتباط للتكرار|Get a link to duplicate)$', re.I),
    'إعدادات إضافية للنموذج': re.compile(r'^(?:إعدادات إضافية للنموذج|More form settings)$', re.I),
    'مطلوب': re.compile(r'^(?:مطلوب|Required)$', re.I),
    'إجابات متعددة': re.compile(r'^(?:إجابات متعددة|Multiple answers)$', re.I),
    'إجابة طويلة': re.compile(r'^(?:إجابة طويلة|Long answer)$', re.I),
    'النقاط': re.compile(r'^(?:النقاط|Points)$', re.I),
    'تحميل': re.compile(r'^(?:تحميل|Upload)$', re.I),
    'تم الحفظ': re.compile(r'^(?:تم الحفظ|Saved)$', re.I),
    'عنوان النموذج': re.compile(r'^(?:عنوان النموذج|(?:Form|Quiz) title)$', re.I),
    'وصف النموذج': re.compile(r'^(?:وصف النموذج|(?:Form|Quiz) description)$', re.I),
}

def bilingual_label(label):
    if isinstance(label, str) and label in BILINGUAL_LABELS:
        return BILINGUAL_LABELS[label]
    return label

def bilingual_button(page, label):
    pat = bilingual_label(label)
    if pat is not label:
        return page.get_by_role('button', name=pat)
    return page.get_by_role('button', name=label, exact=True)

def _install_bilingual_selectors(wisaa_forms, editor25, worker24, verify25):
    wisaa_forms.button = bilingual_button
    editor25.button = bilingual_button
    worker24.button = bilingual_button
    verify25.button = bilingual_button
    if not getattr(editor25, '_wisaa_bilingual_installed', False):
        orig_switch = editor25._switch
        def _bilingual_switch(p, label, enabled):
            pat = bilingual_label(label)
            if pat is not label:
                from playwright.sync_api import expect
                control = p.get_by_role('switch', name=pat)
                desired = 'true' if enabled else 'false'
                current = control.get_attribute('aria-checked')
                wisaa_forms.require(current in ('true', 'false'), 'راجع إعداد ' + str(label))
                if current != desired:
                    control.click()
                expect(control).to_have_attribute('aria-checked', desired)
                return
            return orig_switch(p, label, enabled)
        editor25._switch = _bilingual_switch
        def _bilingual_saved(p):
            from playwright.sync_api import expect
            expect(p.get_by_text(BILINGUAL_LABELS['تم الحفظ']).first).to_be_visible(timeout=45000)
        editor25._saved = _bilingual_saved
        editor25._wisaa_bilingual_installed = True
    if not getattr(worker24, '_wisaa_bilingual_warning', False):
        def _bilingual_session_warning(page):
            return page.evaluate(r"""() => {
                const rendered=(document.body?.innerText || '').normalize('NFKC')
                    .replace(/[\u0640\u064b-\u065f\u0670\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'')
                    .replace(/\s+/g,' ');
                return /نواجه مشكلة في الحصول على المستندات|يرج[ىي] تسجيل الدخول مرة [أا]خرى|trouble getting your documents|please sign in again/i.test(rendered);
            }""")
        worker24._session_warning = _bilingual_session_warning
        worker24._wisaa_bilingual_warning = True

def load_worker(archive):
    path=Path(archive).resolve(strict=True)
    if hashlib.sha256(path.read_bytes()).hexdigest()!=PIN:
        raise ValueError('Unexpected worker build')
    if str(path) not in sys.path:
        sys.path.insert(0,str(path))
    # runner.py only processes JSON wisaa.ms.teacher.v25 payloads; keep a safe lazy
    # fallback if python-docx is absent in a stripped runtime so import never aborts.
    if 'docx' not in sys.modules:
        try:
            import docx  # noqa: F401
        except ImportError:
            import types
            stub = types.ModuleType('docx')
            stub.__path__ = []
            def _missing_docx(*_a, **_kw):
                raise ImportError('python-docx is required only for .docx conversion')
            stub.Document = _missing_docx
            opc = types.ModuleType('docx.opc')
            opc.__path__ = []
            consts = types.ModuleType('docx.opc.constants')
            consts.RELATIONSHIP_TYPE = types.SimpleNamespace(IMAGE='http://schemas.openxmlformats.org/officeDocument/2006/relationships/image')
            oxml = types.ModuleType('docx.oxml')
            oxml.__path__ = []
            oxml.OxmlElement = _missing_docx
            ns = types.ModuleType('docx.oxml.ns')
            ns.qn = lambda tag: tag
            table_mod = types.ModuleType('docx.table')
            table_mod.Table = type('Table', (), {})
            sys.modules['docx'] = stub
            sys.modules['docx.opc'] = opc
            sys.modules['docx.opc.constants'] = consts
            sys.modules['docx.oxml'] = oxml
            sys.modules['docx.oxml.ns'] = ns
            sys.modules['docx.table'] = table_mod
    import wisaa_forms, editor25, worker24, verify25, teacher35
    _install_bilingual_selectors(wisaa_forms, editor25, worker24, verify25)
    return editor25,worker24,teacher35

def unique(pairs):
    d=dict(pairs)
    if len(d)!=len(pairs): raise ValueError()
    return d

def _delivery_digest(checked):
    """Hash the validated editor projection, never storing the source or the pixels."""
    from editor25 import _metadata
    title, description = _metadata(checked)
    rows = []
    for question in checked['questions']:
        row = dict(question)
        if 'image' in row:
            # This is also the exact sanitizer used by the pinned editor's
            # image_file(). Repacking a PNG must not trigger a second write.
            from media25 import normalize_image
            row['image'] = hashlib.sha256(normalize_image(row['image'])).hexdigest()
        rows.append(row)
    canonical = json.dumps([title, description, rows], ensure_ascii=False,
                           allow_nan=False, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(canonical.encode()).hexdigest()

def validate(raw, *, with_delivery_digest=False):
    from editor25 import preflight
    obj=json.loads(raw.decode('utf8'),object_pairs_hook=unique)
    if type(obj)!=dict or set(obj)!= {'id','sourceId','draft'}: raise ValueError()
    job,source,data=obj['id'],obj['sourceId'],obj['draft']
    if not re.fullmatch('[0-9a-f]{64}',job) or not re.fullmatch('[a-zA-Z0-9_-]{32}',source):
        raise ValueError()
    if data.get('schema')!='wisaa.ms.teacher.v25' or data.pop('createTemplate',False) is not False:
        raise ValueError()
    encoded=json.dumps(data,ensure_ascii=False,allow_nan=False,sort_keys=True,separators=(',',':'))
    # "profile: ..." is normal English text, not a file URI. Continue
    # rejecting standalone file: and all file paths, even after a prefix.
    if re.search(r'(?:https?|ftp|javascript|blob|(?<![a-z0-9])file):|file:[/\\]|//[a-zA-Z0-9.-]+\.', encoded,re.I):
        raise ValueError()
    checked=preflight(json.loads(encoded))
    validated=job,source,hashlib.sha256(encoded.encode()).hexdigest(),data
    return (*validated, _delivery_digest(checked)) if with_delivery_digest else validated

class Ledger:
    def __init__(self,folder,*,owner=None):
        root=Path(folder)
        root.mkdir(mode=0o700,exist_ok=True)
        if root.is_symlink():
            raise PermissionError('Private directory required')
        if hasattr(os, 'getuid'):
            st=root.stat()
            if st.st_uid!=os.getuid() or st.st_mode & 0o077:
                raise PermissionError('Private directory required')
        lock_path=root/'owner.lock'
        self.handle=lock_path.open('r+' if lock_path.exists() else 'w+')
        try: _lock_exclusive_nonblocking(self.handle)
        except OSError:
            self.handle.close()
            raise
        self.db=sqlite3.connect(root/'jobs.sqlite',check_same_thread=False)
        self.lock=threading.RLock()
        self.queue=Queue(maxsize=1)
        self.until=0
        self.owner_digest=None
        with self.db:
            self.db.execute("""CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY,source TEXT UNIQUE,digest TEXT,status TEXT,edit TEXT)""")
        try:
            with self.db:
                self.db.execute("CREATE TABLE IF NOT EXISTS operator(id INTEGER PRIMARY KEY CHECK(id=1), digest TEXT NOT NULL)")
                existing=self.db.execute("SELECT digest FROM operator WHERE id=1").fetchone()
                if owner is None:
                    if existing: raise PermissionError('Owner required')
                else:
                    if not owner.strip() or len(owner)>512: raise PermissionError('Owner required')
                    digest=hashlib.sha256(owner.encode()).hexdigest()
                    self.owner_digest=digest
                    if existing:
                        if existing[0]!=digest: raise PermissionError('Different owner')
                    elif self.db.execute('SELECT 1 FROM jobs LIMIT 1').fetchone():
                        raise PermissionError('Existing records lack verified owner binding')
                    else:
                        self.db.execute('INSERT INTO operator VALUES(1,?)',(digest,))
                # Additive upgrade. Preserve all original byte digests and
                # receipts. Old rows have no images from which to backfill.
                self.db.execute("""CREATE TABLE IF NOT EXISTS delivery_v1 (
                    digest TEXT PRIMARY KEY, job TEXT NOT NULL REFERENCES jobs(id))""")
                # The dispatch boundary is a committed 'running' marker. Only
                # work still queued at restart is safe for explicit replay.
                self.db.execute("UPDATE jobs SET status='failed' WHERE status='running'")
                self.db.execute("UPDATE jobs SET status='unsent' WHERE status='queued'")
        except Exception:
            self.close()
            raise
    def close(self):
        self.db.close()
        _unlock_file(self.handle)
        self.handle.close()
    def ready(self):
        return time.monotonic()<self.until
    def read(self,job):
        with self.lock:
            if self.owner_digest and not self.ready(): return 503,{}
            row=self.db.execute('SELECT status,edit FROM jobs WHERE id=?',(job,)).fetchone()
            if not row: return 404,{}
            if row[0]=='unsent': return 503,{}
            data=dict(id=job,status=row[0])
            if row[0]=='ready':
                from worker24 import verified_result_url
                data['editUrl']=verified_result_url(row[1])
            return 200,data
    def submit(self,raw):
        try: job,source,digest,data,delivery=validate(raw, with_delivery_digest=True)
        except Exception: return 422,{}
        with self.lock:
            if self.owner_digest and not self.ready(): return 503,{}
            old=self.db.execute('SELECT id,source,digest,status FROM jobs WHERE id=? OR source=?',(job,source)).fetchall()
            if old:
                if len(old)!=1 or old[0][:3]!=(job,source,digest):return 409,{}
                if old[0][3]!='unsent':
                    # A verified exact replay can safely index a legacy job.
                    with self.db:
                        self.db.execute("INSERT OR IGNORE INTO delivery_v1 VALUES (?,?)", (delivery,job))
                    return self.read(job)
            if not self.ready(): return 503,{}
            if self.db.execute("SELECT 1 FROM jobs WHERE status IN ('running','queued')").fetchone():
                return 429,{}
            # Disallow a second identity for the same normalized payload.
            # Only the original unsent job can be requeued after a restart.
            if not old and self.db.execute("SELECT 1 FROM jobs WHERE digest=? LIMIT 1",(digest,)).fetchone():
                return 409,{}
            previous=self.db.execute("SELECT job FROM delivery_v1 WHERE digest=?", (delivery,)).fetchone()
            if previous and previous[0]!=job: return 409,{}
            with self.db:
                if old:
                    if self.db.execute("UPDATE jobs SET status='queued' WHERE id=? AND status='unsent'",(job,)).rowcount!=1:
                        return 409,{}
                else:
                    self.db.execute("INSERT INTO jobs VALUES (?,?,?,'queued',NULL)",(job,source,digest))
                if not previous:
                    self.db.execute("INSERT INTO delivery_v1 VALUES (?,?)", (delivery,job))
            self.queue.put_nowait((job,data))
            return 202,dict(id=job,status='queued')
    def step(self,worker):
        from worker24 import verified_result_url
        try: job,data=self.queue.get(timeout=.2)
        except Empty: return
        with self.lock,self.db:
            if not self.ready():
                self.db.execute("UPDATE jobs SET status='unsent' WHERE id=? AND status='queued'",(job,))
                return
            if self.db.execute("UPDATE jobs SET status='running' WHERE id=? AND status='queued'",(job,)).rowcount!=1:
                return
        try:
            if not self.ready(): raise ValueError()
            result=worker(data,allow_template=False)
            if set(result)!={'editUrl','verified'} or result['verified'] is not True: raise ValueError()
            edit=verified_result_url(result['editUrl'])
            status='ready'
        except Exception:
            self.until=0
            status,edit='failed',None
        with self.lock,self.db:
            self.db.execute('UPDATE jobs SET status=?,edit=? WHERE id=?',(status,edit,job))

def service(ledger,token,port=8789):
    if not re.fullmatch('[a-zA-Z0-9_-]{32,256}',token): raise ValueError('Invalid runner token')
    class Handler(BaseHTTPRequestHandler):
        timeout=10
        def log_message(self,*_): pass
        def process(self):
            auth=self.headers.get_all('Authorization',[])
            if (len(auth)!=1 or not hmac.compare_digest(auth[0].encode(),('Bearer '+token).encode())
                or 'Origin' in self.headers): return 401,{}
            if ledger.owner_digest:
                if self.headers.get_all('X-Wisaa-Owner',[])!=[ledger.owner_digest]:
                    return 403,{}
                if self.path!='/ready' and not ledger.ready():
                    return 503,{}
            if 'Transfer-Encoding' in self.headers or 'Content-Encoding' in self.headers: return 400,{}
            if self.command=='GET':
                if self.path=='/ready':
                    flags=dict(ready=ledger.ready())
                    if ledger.owner_digest:flags['bound']=True
                    return 200,flags
                if re.fullmatch('/jobs/[a-f0-9]{64}',self.path): return ledger.read(self.path[6:])
            if self.command=='POST' and self.path=='/jobs':
                lengths=self.headers.get_all('Content-Length',[])
                if self.headers.get_content_type()!='application/json': return 415,{}
                if len(lengths)!=1 or not re.fullmatch('[1-9][0-9]{0,8}',lengths[0]):return 400,{}
                n=int(lengths[0])
                if n>LIMIT:return 413,{}
                body=self.rfile.read(n)
                if len(body)!=n:return 400,{}
                return ledger.submit(body)
            return 404,{}
        def do_GET(self):
            try: code,obj=self.process()
            except Exception: code,obj=503,{}
            if ledger.owner_digest and self.path!='/ready' and code<300 and not ledger.ready():
                code,obj=503,{}
            raw=json.dumps(obj).encode()
            self.send_response(code)
            self.send_header('Content-Type','application/json')
            self.send_header('Cache-Control','no-store')
            self.send_header('Content-Length',str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
        do_POST=do_GET
    return HTTPServer(('127.0.0.1',port),Handler)

def healthy(home,browser):
    from worker24 import wait_for_home
    try:
        if home.is_closed() or not browser.is_connected():return False
        wait_for_home(home,timeout=2500)
        return True
    except Exception:return False

def authorized_job(ledger,browser,check,data,*,allow_template=False):
    from worker24 import run_job
    def valid():
        if allow_template or not ledger.ready() or not check() or not ledger.ready():
            raise PermissionError('Expired or unavailable owner session')
    valid()
    page=browser._open_home(None,True)
    try:
        # _open_home may wait up to ten minutes. Recheck before any write.
        valid()
        return run_job(page,data,allow_template=False)
    finally:
        if not page.is_closed():page.close()

def main(archive,folder):
    os.umask(0o077)
    token=os.environ.pop('WISAA_RUNNER_TOKEN')
    _,_,teacher=load_worker(archive)
    ledger=Ledger(folder,owner=os.environ.pop('WISAA_RUNNER_OWNER_ID'))
    browser=teacher.TeacherBrowser()
    try:
        with service(ledger,token) as http:
            browser._start()
            home=browser._open_home(None,True)
            if input('Dedicated synthetic account confirmed? Enter PRIVATE-OWNER: ')!='PRIVATE-OWNER':return
            check=lambda:healthy(home,browser.browser)
            if not check():return
            ledger.until=time.monotonic()+3600
            next_check=time.monotonic()+15
            def process(data,*,allow_template):
                return authorized_job(ledger,browser,check,data,allow_template=allow_template)
            threading.Thread(target=http.serve_forever,daemon=True).start()
            try:
                while ledger.ready():
                    if home.is_closed() or not browser.browser.is_connected(): break
                    if time.monotonic()>=next_check:
                        if not check():break
                        next_check=time.monotonic()+15
                    ledger.step(process)
                    if ledger.ready():home.wait_for_timeout(100)
            finally:
                with ledger.lock:ledger.until=0
                http.shutdown()
    finally:
        ledger.close()
        browser.close()

if __name__=='__main__':
    main(*sys.argv[1:])
