"""Exercise the local Wisaa student interface. Never contacts Microsoft."""
import json
import os
from pathlib import Path
import sys
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
SOURCES = ROOT / 'project/cloudflare/published81/wisaa'
QUIZ = json.loads((ROOT / 'review/science-access-v31a/Wisaa-Science-Fixture-V31a.json').read_text())
ASSETS = {'/wisaa/' + name: SOURCES / name for name in
          ['wisaa-client.js', 'wisaa-shell.js', 'wisaa-ui.css', 'wisaa-app.css']}
ASSETS.update({'/assets/wisaa-visuals/' + name: SOURCES / 'visual-assets' / name for name in
               ['wisaa-theme-boot.js', 'wisaa-motion.css', 'wisaa-motion.js']})


def run(browser, url, width, wrong):
    page = browser.new_page(viewport={'width':width, 'height':844}, locale='ar-SA',
                            service_workers='block', is_mobile=True, has_touch=True)
    page.set_default_timeout(12000)
    errors = []
    lost = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def local_only(route):
        target = urlsplit(route.request.url)
        if target.netloc != urlsplit(url).netloc or target.scheme != 'http':
            return route.abort()
        if target.path in ASSETS:
            return route.fulfill(path=ASSETS[target.path])
        if width == 390 and target.path.endswith('/submit') and not lost:
            response = route.fetch(max_redirects=0)
            assert response.status == 201
            lost.append(response.json()['submissionId'])
            return route.abort('failed')
        if target.path == '/wisaa/exam' or target.path.startswith('/api/wisaa/assessments/join/'):
            return route.continue_()
        return route.fulfill(status=404, body='')

    page.route('**/*', local_only)
    page.goto(url)
    page.locator('#exam-student-name').fill(f'متعلم لمس تجريبي {width}')
    page.locator('#exam-load-btn').tap()
    try:
        cards = page.locator('#exam-questions article')
        expect(cards).to_have_count(10)
        images = cards.locator('img')
        expect(images).to_have_count(5)
        assert images.evaluate_all("imgs=>imgs.every(i=>i.naturalWidth>50 && i.alt && i.clientWidth>0)")
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'page width'
        expect(page.locator('.wisaa-bnav')).to_be_hidden()
        expect(cards.locator('.wexam-figures')).to_have_count(2)
        for position in range(10):
            card = cards.nth(position)
            stem = card.locator('h3').inner_text().strip()
            n = next(i for i, q in enumerate(QUIZ) if q['stem'] == stem)
            answer = 0 if n + 1 in wrong else QUIZ[n]['c']
            control = card.locator(f'input[value="opt_{answer+1}"]')
            if n in (1,4):
                page.locator('.wexam-jump-btn').nth(position).tap()
                page.wait_for_function('''index=>{
                  const title=document.querySelector('#exam-q-'+index+' h3').getBoundingClientRect();
                  const progress=document.querySelector('#exam-progress-wrap').getBoundingClientRect();
                  return title.top>=progress.bottom && title.bottom<innerHeight-60;
                }''', arg=position)
                button = card.locator('.wexam-figures')
                button.tap()
                dialog = page.locator('dialog.wexam-viewer')
                expect(dialog).to_be_visible()
                enlarged = dialog.locator('img')
                expect(enlarged).to_have_count(4 if n==1 else 1)
                get_images = 'imgs=>imgs.map(i=>[i.alt,i.src])'
                assert enlarged.evaluate_all(get_images) == card.locator('img').evaluate_all(get_images)
                if os.getenv('WISAA_TOUCH_DIR'):
                    page.screenshot(animations='disabled', path=Path(os.environ['WISAA_TOUCH_DIR']) / f'zoom-{width}-{n+1}.png')
                dialog.get_by_text('تكبير ×٢').tap()
                assert dialog.locator('.wexam-figure-body').evaluate('e=>e.scrollWidth>e.clientWidth')
                if n == 1:
                    dialog.get_by_text('إغلاق').tap()
                else:
                    page.keyboard.press('Escape')
                expect(dialog).to_have_count(0)
                expect(card.locator('input:checked')).to_have_count(0)
            control.tap()
            expect(control).to_be_checked()
        page.locator('#exam-submit-btn').tap()
        if width == 390:
            expect(page.locator('#exam-result')).to_contain_text('عودة الاتصال')
            page.locator('#exam-submit-btn').tap()
        receipt = page.locator('#exam-receipt')
        expect(receipt).to_be_visible()
        if width == 390:
            assert lost and receipt.get_attribute('data-submission-id') == lost[0]
            expect(receipt).to_have_attribute('data-replayed', 'true')
        expected = 10-len(wrong)
        expect(page.locator('#exam-receipt')).to_contain_text(f'{expected} / 10')
        expect(page.locator('#exam-submit-btn')).to_be_hidden()
        expect(receipt.locator('strong bdi')).to_be_in_viewport(ratio=1)
        expect(receipt).to_be_focused()
        assert not errors, errors
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        if os.getenv('WISAA_TOUCH_DIR'):
            page.screenshot(animations='disabled', path=Path(os.environ['WISAA_TOUCH_DIR']) / f'receipt-{width}.png')
        return {'width':width, 'images':5, 'zoomChecks':2, 'choices':10, 'expected':expected, 'receipt':True, 'recoveredLostReceipt':bool(lost)}
    except Exception:
        print(width, errors, file=sys.stderr)
        raise
    finally:
        page.close()


if __name__ == '__main__':
    url = sys.argv[1]
    if urlsplit(url).hostname != '127.0.0.1' or urlsplit(url).scheme != 'http':
        raise ValueError('Local test URL required')
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv('WISAA_CHROMIUM'))
        try:
            print(json.dumps([run(browser, url, width, wrong) for width,wrong in
                              [(320, []), (390, [2,5]), (430, [])]]))
        finally:
            browser.close()
