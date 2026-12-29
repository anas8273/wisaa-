"""Synthetic, loopback-only QA for issue 25. Run after a local draft build.
Requires Python playwright, Pillow and openpyxl. Optional WISAA_CHROMIUM, WISAA_PROOF.
"""
from pathlib import Path
import csv, io, json, os, re, socket, subprocess, tempfile, time, zipfile
from openpyxl import Workbook
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

project=Path.cwd() if (Path.cwd()/'scripts/dev-public81-draft.mjs').is_file() else Path(__file__).resolve().parents[1]
assert (project/'scripts/dev-public81-draft.mjs').is_file(), 'Run from the project directory after a local draft build'
out=Path(os.environ.get("WISAA_PROOF") or tempfile.mkdtemp(prefix="wisaa-results-")).resolve()
out.mkdir(exist_ok=True,parents=True)
print("Output",out)
with socket.socket() as sock:
    sock.bind(("127.0.0.1",0))
    port=str(sock.getsockname()[1])
base="http://127.0.0.1:"+port
report=dict(synthetic=True, external=False)
names=["تجربة صفر","تجربة وسط","تجربة تفوق","تجربة غياب"]
gradeList=["٠","١٤","٢٠","غائب"]
text="م\tاسم الطالب\tالدرجة\n"+"\n".join(f"{i+1}\t{x}\t{gradeList[i]}" for i,x in enumerate(names))
def western(s):
    return s.translate(str.maketrans("٠١٢٣٤٥٦٧٨٩٫","0123456789."))
def workbook(n):
    doc=Workbook(write_only=True)
    sheet=doc.create_sheet("صف تجريبي")
    sheet.append(["اسم الطالب","الدرجة"])
    for i in range(n-1):sheet.append(["تجريبي "+str(i), i%21])
    file=out/f"test-{n}.xlsx"
    doc.save(file)
    return file
def sheets():
    script="""import {layoutPositionsMm} from './cloudflare/published81/wisaa/omr-sheet.mjs';
console.log(JSON.stringify(layoutPositionsMm({questionCount:10,writtenItems:[{id:'w1',maxPoints:10}]})));"""
    m=json.loads(subprocess.check_output(["node","--input-type=module","-e",script],cwd=project))
    scale=5
    paths=[]
    for number,score in enumerate([0,14,20],1):
        pic=Image.new('RGB',(210*scale,297*scale),'white')
        draw=ImageDraw.Draw(pic)
        def box(p,w,h):
            x,y=p["x"],p["y"]
            return [(x-w/2)*scale,(y-h/2)*scale,(x+w/2)*scale,(y+h/2)*scale]
        for f in m["fiducials"]:draw.rectangle(box(f,m["fiducialSizeMm"],m["fiducialSizeMm"]),fill="black")
        o=m["orientationMark"];draw.rectangle(box(o,o["w"],o["h"]),fill="black")
        def bubble(p,mark):
            r=m["bubbleRadiusMm"]*2
            draw.ellipse(box(p,r,r),fill="#333333" if mark else None,outline="#222222",width=1)
        for c in m["formCode"]:bubble(c,c["code"]=="أ")
        for c in m["studentNumber"]:bubble(c,c["digit"]==number)
        for c in m["writtenItems"][0]["scores"]:bubble(c,c["score"]==max(0,score-10))
        for q in m["questions"]:
            for c in q["options"]:bubble(c,c["letter"]==("أ" if q["slot"]<=score else "ب"))
        p=out/f"sheet-{number}.png"
        pic.save(p);paths.append(p)
    return paths
def analytics(t):
    t.goto(base+"/wisaa/analytics")
    t.locator("#noor-source-panel details summary").first.click()
    t.locator("#noor-max").fill("20")
    t.locator("#noor-paste-input").fill(text)
    with t.expect_response("**/api/wisaa/analyze/noor-text") as response:t.locator("#noor-analyze-btn").click()
    data=response.value.json()
    print("analysis",data.get('analysis',{}).get('stats'))
    host=t.locator("#noor-output")
    host.locator(".wchart-hist-svg").wait_for()
    host.get_by_text("تفاصيل المؤشرات والمقامات",exact=True).click()
    screen=western(host.inner_text())
    print("screen",screen[:290])
    assert "11.33" in screen
    histogram=host.locator(".wchart-hist-svg rect title").all_text_contents()
    donut=host.locator(".wchart-donut circle title").all_text_contents()
    print("chart",donut,histogram)
    assert [int(western(x.split(': ')[-1]).split(' ')[0]) for x in histogram]==[1,0,1,0,1]
    assert len(donut)==4 and all(western(x).endswith(": 1") for x in donut)
    host.locator(".wchart-grid").evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
    t.wait_for_timeout(850)
    host.locator(".wchart-grid").screenshot(path=out/'charts.png')
    with t.expect_download() as download:
        host.get_by_text("تصدير التحليل CSV",exact=False).first.click()
    f=out/"grades.csv"
    download.value.save_as(f)
    rows=list(csv.reader(io.StringIO(f.read_text('utf-8-sig'))))
    print("CSV",rows[:2])
    assert [r[2] for r in rows[1:]]==names
    assert [r[5] for r in rows[1:]]==["0","14","20",""]
    assert "غائب" in rows[-1][4]
    report.update(mean=11.33,chartGrades=[1,0,1,0,1],donut=[1,1,1,1],csvScores=[0,14,20,None])
    def send(name):
        with t.expect_response("**/api/wisaa/certificates/preview") as res:
            host.locator(".wsnap-actions button").filter(has_text="تعبئة المتفوقين").click()
        body=res.value.json()
        assert res.value.ok and body["count"]==1,str(body)[:180]
        t.frame_locator('#cert-out iframe').get_by_text(name,exact=True).first.wait_for()
        cert=t.locator("#cert-out iframe").get_attribute("srcdoc")
        assert t.locator("#cert-names").input_value()==name
        assert all(x not in cert for x in names if x!=name)
    send(names[2])
    t.locator("#cert-school").fill("مدرسة التجربة")
    t.locator("#cert-title").fill("شهادة تفوق")
    t.locator("#cert-criterion").fill("إتقان مهارات الاختبار")
    t.locator("#cert-preview-btn").click()
    t.frame_locator("#cert-out iframe").get_by_text(names[2],exact=True).wait_for()
    t.locator("#cert-card").evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
    t.wait_for_timeout(3200)
    t.locator("#cert-card").screenshot(path=out/"certificate.png")
    with t.expect_download() as download:t.locator("#cert-docx-btn").click()
    doc=out/"certificate.docx"
    download.value.save_as(doc)
    xml=zipfile.ZipFile(doc).read("word/document.xml").decode()
    assert names[2] in xml and all(x not in xml for x in (names[0],names[1],names[3]))
    t.get_by_role('tab',name=re.compile("كشف")).first.click()
    t.locator("#noor-source-panel > summary").first.click()
    t.locator("#noor-paste-input").fill(text.replace(names[2],"تفوق البديل"))
    assert not t.locator("#cert-names").input_value() and t.locator("#cert-out iframe").count()==0
    t.locator("#noor-analyze-btn").click()
    send("تفوق البديل")
    report.update(certPreview=True,docxRecipient=names[2],sourceChangeInvalidated=True)
def limits(t):
    t.goto(base+"/wisaa/analytics")
    t.locator('#noor-max').fill("20")
    for n in (5000,5001):
        if not t.locator('#noor-source-panel').evaluate('(el)=>el.open'):t.locator('#noor-source-panel > summary').click()
        t.locator("#noor-file").set_input_files(workbook(n))
        with t.expect_response(lambda r:'/api/wisaa/' in r.url and r.request.method=='POST',timeout=40000) as resp:
            t.locator('#noor-file-btn').click()
        data=resp.value.json()
        print("file",n,resp.value.status,len(data.get("rows",[])),data.get("error"))
        if n==5000:
            assert resp.value.ok and len(data["rows"])==4999
            t.locator("#noor-output .wchart-grid").wait_for(timeout=30000)
        else:
            assert resp.value.status==413 and data.get("error")=="noor_workbook_limit"
            t.locator("#noor-output").get_by_text("تجاوز الكشف",exact=False).first.wait_for()
            assert not t.locator("#noor-output .wchart-grid").count() and t.locator("#cert-from-excellence").is_disabled()
    report.update(excelRowsIncludingHeader=5000,gradedAtLimit=4999,rejectedRows=5001)
def grading(t):
    files=sheets()
    t.goto(base+"/wisaa/grading")
    def select(files,key="أ"*10):
        t.locator("#omr-count").fill("10")
        t.locator("#omr-key").fill(key)
        t.locator("#omr-file").set_input_files(files)
        t.locator("#omr-read-btn").click()
    calls=[]
    def tap(req):
        if req.url.endswith('/api/wisaa/omr/read'):calls.append(1)
    t.on("request",tap)
    def cut(route):
        if len(calls)>=2:return route.abort("internetdisconnected")
        route.continue_()
    t.route("**/api/wisaa/omr/read",cut)
    select(files)
    t.locator("#omr-out").get_by_text("انتهى مسح",exact=False).first.wait_for()
    print('batch',t.locator("#omr-out").inner_text(),t.locator("#omr-continue").inner_text())
    assert len(calls)==3 and t.locator(".womr-batch-name").count()==1
    raw=t.evaluate("sessionStorage.getItem('wisaa_omr_pending_v1')")
    assert raw and not any(s in raw for s in ["أ"*10,"sheet-","pngBase64"])
    t.unroute("**/api/wisaa/omr/read",cut)
    t.reload()
    t.locator("#omr-continue").get_by_text("غير مكتملة",exact=False).first.wait_for()
    t.locator('#omr-continue').screenshot(path=out/'recovery.png')
    select(files,"ب"*10)
    t.locator("#omr-out").get_by_text("اختلفت",exact=False).first.wait_for()
    assert len(calls)==3
    select([files[2],files[0],files[1],files[1]])
    t.locator("#omr-out").get_by_text("انتهى مسح",exact=False).first.wait_for()
    assert len(calls)==5 and t.locator(".womr-batch-name").count()==3
    assert t.evaluate("sessionStorage.getItem('wisaa_omr_pending_v1')") is None
    t.reload()
    t.locator('.womr-batch-name').first.wait_for()
    data=t.evaluate("JSON.parse(sessionStorage.getItem('wisaa_omr_batch_v1'))")
    assert sorted((x["earned"],x["possible"]) for x in data)==[(0,20),(14,20),(20,20)],data
    assert t.locator("#omr-batch-box bdi[dir=ltr]").count()==3
    t.locator('#omr-batch-box').screenshot(path=out/'batch.png')
    report.update(recovery={"firstPass":1,"unreachable":2,"reloaded":True,"mismatchedKeyBlocked":True,"resumedRequests":2,"duplicateFilesSkipped":1,"scores":[0,14,20]})
with (out/"server.log").open("w") as log:
    server=subprocess.Popen(["node","scripts/dev-public81-draft.mjs","--no-build","--teacher-qa","--plan-qa","--host","127.0.0.1","--port",port],cwd=project,stdout=log,stderr=subprocess.STDOUT)
    try:
        for i in range(240):
            if "localDraft" in (out/"server.log").read_text():break
            time.sleep(.15)
        assert 'syntheticLocalIdentity' in (out/'server.log').read_text()
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.environ.get("WISAA_CHROMIUM"),headless=True,args=['--no-sandbox'])
            ctx=browser.new_context(locale="ar-SA",viewport={"width":1280,"height":1600},service_workers="block")
            ctx.route("**/*",lambda route:route.continue_() if route.request.url.startswith(base+"/") else route.abort())
            t=ctx.new_page();t.set_default_timeout(10000)
            errors=[]
            t.on("pageerror",lambda e:errors.append(str(e)[:120]))
            try:
                t.goto(base+"/qa-teacher.html")
                t.get_by_text('فتح حساب معلم الفحص أ').first.click()
                t.wait_for_url('**/wisaa/home')
                limits(t)
                analytics(t)
                grading(t)
                assert not errors,errors
            except Exception:
                print("errors",errors)
                t.screenshot(path=out/"failure.png")
                raise
            finally:
                browser.close()
    finally:
        server.terminate()
        server.wait(timeout=12)
(out/"summary.json").write_text(json.dumps(report,indent=2,ensure_ascii=False))
print(report)
