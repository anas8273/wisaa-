"""Synthetic F01/F03 regression checks for the private runner. No browser or provider."""
import base64
import copy
import io
import tempfile
import time
import unittest
from PIL import Image, ImageDraw, PngImagePlugin
import runner
from test_runner import EDIT, JOB, PYZ, request


def picture(n, *, repacked=False, changed=False):
    fmt = 'JPEG' if n % 2 == 0 else 'PNG'
    image = Image.new('RGB', (130, 60), 'white')
    draw = ImageDraw.Draw(image)
    for i in range(n):
        draw.ellipse((5+i*24,16,23+i*24,34), fill='green' if changed else 'blue')
    buf = io.BytesIO()
    if fmt == 'PNG':
        info = PngImagePlugin.PngInfo()
        info.add_text('Comment', 'PRIVATE_SYNTHETIC_METADATA' if not repacked else 'REPACKED')
        image.save(buf, format=fmt, pnginfo=info, compress_level=9 if repacked else 0)
    else:
        image.save(buf, format=fmt)
    return 'data:image/'+fmt.lower()+';base64,'+base64.b64encode(buf.getvalue()).decode()


def sheet():
    questions = [
        dict(type='choice', title='كم دائرة في الشكل '+str(n)+'؟', points=1,
             options=[str(n+1), str(n)], key=1, image=picture(n)) for n in range(1,6)
    ]
    for title, options in [
        ('أي مما يلي كوكب؟', ['المريخ', 'الشمس']),
        ('ما ضد كلمة بعيد؟', ['قريب', 'واسع']),
        ('What is the plural of book?', ['books', 'booked']),
        ('ما عاصمة المملكة العربية السعودية؟', ['الرياض', 'جدة']),
        ('أي مما يلي جهاز إدخال؟', ['لوحة المفاتيح', 'الطابعة']),
    ]:
        questions.append(dict(type='choice', title=title, options=options, key=0, points=1))
    return dict(schema='wisaa.ms.teacher.v25', title='تدريب متنوع', description='',
                formCode='', totalPoints=10, liveVerified=False, teacherReviewRequired=True,
                createTemplate=False, questions=questions)


class Transfer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runner.load_worker(PYZ)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = tmp.name
        self.draft = sheet()
        self.db = self.open_ledger()
        self.addCleanup(lambda: self.db.close())

    def open_ledger(self):
        db = runner.Ledger(self.folder, owner='synthetic-teacher-A')
        db.until = time.monotonic()+60
        return db

    def restart(self):
        self.db.close()
        self.db = self.open_ledger()

    def test_english_profile_is_not_a_file_uri(self):
        title = 'English learner profile: revision'
        self.draft['questions'][7]['title'] = 'Read the profile: Which word is plural?'
        self.assertEqual(self.db.submit(request(dict(self.draft, title=title)))[0], 202)

    def test_real_links_stay_blocked(self):
        for uri in ('file:/tmp/a', 'FILE:relative.txt', 'ملفFile:///etc/a', 'abcfile://host/path',
                    'https://example.org', '//cdn.invalid/a', 'javascript:abc', 'blob:a', 'ftp:a'):
            with self.subTest(uri=uri):
                self.draft['questions'][7]['title'] = 'اقرأ ' + uri
                self.assertEqual(self.db.submit(request(self.draft)), (422, {}))
        self.assertTrue(self.db.queue.empty())

    def test_ten_questions_five_images_receipt_lost_after_completion(self):
        from editor25 import editor_projection, preflight
        from media25 import normalize_image
        seen = []

        def simulated_provider(payload, *, allow_template):
            seen.append((editor_projection(preflight(payload)), allow_template))
            return dict(editUrl=EDIT, verified=True)

        raw = request(self.draft)
        self.assertEqual(self.db.submit(raw)[0], 202)
        self.assertEqual(self.db.submit(raw)[0], 200)
        self.db.step(simulated_provider)
        self.restart()
        self.assertEqual(self.db.submit(raw), (200, dict(id=JOB,status='ready',editUrl=EDIT)))
        self.assertTrue(self.db.queue.empty())
        self.assertEqual(len(seen), 1)
        projected, allow_template = seen[0]
        self.assertFalse(allow_template)
        rows = projected['questions']
        self.assertEqual([q['points'] for q in rows], [0,0]+[1]*10)
        self.assertEqual([q['title'] for q in rows[:2]], ['اسم الطالب الكامل', 'الصف والشعبة'])
        self.assertEqual(rows[2:], self.draft['questions'])
        normalized = [normalize_image(q['image']) for q in rows if 'image' in q]
        self.assertEqual(len(set(normalized)), 5)
        self.assertTrue(all(b'PRIVATE_SYNTHETIC_METADATA' not in image for image in normalized))
        self.assertNotIn(b'data:image/', (runner.Path(self.folder)/'jobs.sqlite').read_bytes())

    def test_recompressed_image_cannot_create_second_job(self):
        self.assertEqual(self.db.submit(request(self.draft))[0], 202)
        self.db.step(lambda *a, **kw: dict(editUrl=EDIT, verified=True))
        self.restart()
        second = copy.deepcopy(self.draft)
        second['questions'][0]['image'] = picture(1, repacked=True)
        self.assertNotEqual(second, self.draft)
        self.assertEqual(self.db.submit(request(second, 'd'*64, 'Z'*32)), (409, {}))
        self.assertEqual(self.db.read(JOB)[1]['editUrl'], EDIT)
        self.assertEqual(self.db.db.execute('SELECT COUNT(*) FROM jobs').fetchone()[0], 1)
        second['questions'][0]['image'] = picture(1, changed=True)
        self.assertEqual(self.db.submit(request(second, 'd'*64, 'Z'*32))[0], 202)

    def test_ambiguous_creation_blocks_repacked_copy(self):
        self.assertEqual(self.db.submit(request(self.draft))[0], 202)
        calls = []
        def interrupted(*a, **kw):
            calls.append('dispatched')
            raise KeyboardInterrupt()
        with self.assertRaises(KeyboardInterrupt):
            self.db.step(interrupted)
        self.restart()
        self.assertEqual(self.db.submit(request(self.draft)), (200, dict(id=JOB, status='failed')))
        self.draft['questions'][0]['image'] = picture(1, repacked=True)
        self.assertEqual(self.db.submit(request(self.draft, 'd'*64, 'Z'*32)), (409, {}))
        self.assertTrue(self.db.queue.empty())
        self.assertEqual(calls, ['dispatched'])

    def test_invalid_fifth_image_never_queues_partial_sheet(self):
        self.draft['questions'][4]['image'] = picture(5)[:-12]
        self.assertEqual(self.db.submit(request(self.draft)), (422, {}))
        self.assertTrue(self.db.queue.empty())
        self.assertEqual(self.db.submit(request(sheet()))[0], 202)


if __name__ == '__main__':
    unittest.main()
