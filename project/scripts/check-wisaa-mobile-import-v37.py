"""Full Wisaa editor in offline touch Chromium. No live Microsoft account or device."""
from io import BytesIO
from pathlib import Path
import hashlib, json, os, subprocess
from urllib.parse import urlsplit
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from playwright.sync_api import sync_playwright, expect
from PIL import Image

project = Path(__file__).resolve().parents[1]
src = project / "cloudflare/published81/wisaa"
sample = project.parent / "review/science-v34/questions.json"
if not sample.exists():
    sample = project / "worker/private/teacher-science34.json"
    assert hashlib.sha256(sample.read_bytes()).hexdigest() == "c76f21fade20f75383d63682875370415d2b16cff672f3800c2eab6692d3c2a3"
quiz = json.loads(sample.read_text())
html = subprocess.check_output(["node", project/"scripts/render-check34.mjs"]).decode().replace(
    "</head>", '<meta name="wisaa-teacher-tools" content="enabled"></head>')
origin = "https://teacher.test"
validate = """import fs from 'node:fs';
import {evaluateAssessmentReadiness as assess} from './wisaa-question-validator.mjs';
const b=JSON.parse(fs.readFileSync(0));process.stdout.write(JSON.stringify(assess(b.questions,b)));"""

def run(browser,width):
    page=browser.new_page(viewport={"width":width,"height":844},is_mobile=True,has_touch=True,
                          service_workers="block",locale="ar-SA")
    page.set_default_timeout(7500)
    errors=[]
    def route(r):
        u=urlsplit(r.request.url)
        if not r.request.url.startswith(origin+"/"):
            errors.append("Unexpected external request")
            return r.abort()
        if u.path=="/wisaa/create":
            return r.fulfill(content_type="text/html;charset=utf-8",body=html)
        if u.path=="/api/wisaa/content/validate":
            parsed=json.loads(subprocess.check_output(["node","--input-type=module","-e",validate],
                cwd=src,input=r.request.post_data_buffer))
            assert parsed["exportReady"] and not parsed["hasCriticalErrors"]
            return r.fulfill(json=parsed)
        fixtures={"/api/classroom/me":{"csrf":"test"},"/api/wisaa/me":{"teacherId":"fixture","scopeId":"demo"},
                  "/api/wisaa/catalog/session":{"signedIn":True},"/api/wisaa/teacher/samples/science34":{"questions":quiz}}
        if u.path in fixtures:
            return r.fulfill(json=fixtures[u.path])
        folder={"/wisaa":src,"/assets/wisaa-visuals":src/"visual-assets"}.get(str(Path(u.path).parent))
        path=folder/Path(u.path).name if folder else None
        if path and path.is_file() and path.suffix in (".js",".mjs",".css"):
            return r.fulfill(path=path,content_type="text/css" if path.suffix==".css" else "application/javascript")
        if u.path.startswith("/api/") and u.path!="/api/wisaa/content/print-fonts":
            errors.append(u.path)
        return r.fulfill(status=404,body="")
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.context.route("**/*",route)
    page.goto(origin+"/wisaa/create?sample=science34",wait_until="domcontentloaded")
    go=page.locator("#cw-review-mobile-import")
    expect(go).to_be_disabled()
    page.locator(".cw-approval-jump").tap()
    checks=page.locator('input[id^="cw-chk-"]')
    assert checks.count()==4
    for i in range(4):
        expect(go).to_be_disabled()
        checks.nth(i).tap()
    expect(go).to_be_enabled()
    go.tap()
    files=page.locator("#cw-mobile-import-files")
    buttons=files.locator("button")
    try:
        expect(buttons).to_have_count(3)
    except AssertionError:
        print(errors,page.locator("body").inner_text()[-2300:])
        raise
    assert page.evaluate("document.body.scrollWidth<=innerWidth")
    assert files.locator("a").get_attribute("href")=="https://forms.office.com/"
    expect(files).to_contain_text("لم يُنشأ اختبار")
    page.evaluate("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))")
    visible = files.evaluate("""el=>[...el.querySelectorAll("button,a")].map(x=>{
        const r=x.getBoundingClientRect(), at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        return [x.contains(at),Math.round(r.top),Math.round(r.bottom)]
    })""")
    print(width, "hit tests, y-positions", visible)
    assert len(visible)==4 and all(v[0] for v in visible)
    for i,ext in enumerate([".docx","Q02.png","Q05.png"]):
        with page.expect_download() as d:
            buttons.nth(i).tap()
        download=d.value
        assert download.suggested_filename.endswith(ext)
        data=download.path().read_bytes()
        if i:
            with Image.open(BytesIO(data)) as pic:
                assert pic.format=="PNG" and max(pic.size)<=2048
                assert pic.convert("L").getextrema()[0]<180
        else:
            with ZipFile(BytesIO(data)) as z:
                assert set(z.namelist())=={"[Content_Types].xml","_rels/.rels","word/document.xml"}
                for name in z.namelist(): ET.fromstring(z.read(name))
                xml=z.read("word/document.xml").decode()
                assert "answerKey" not in xml and "teacherOnly" not in xml
                lines=[n.text for n in ET.fromstring(xml).iter("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t")]
                assert len(lines)==51
                for j,q in enumerate(quiz):
                    assert lines[1+5*j].startswith(str(j+1)+". ") and q["stem"] in lines[1+5*j]
                assert all(("الشكل "+n) in xml for n in "١٢٣٤")
    page.locator("#cw-ms-descriptions").tap()
    expect(buttons).to_have_count(0)
    if width==390:
        assert page.evaluate("""async () => {
            const {mobileImport37}=await import('/wisaa/google-draft.mjs');
            const {buildZip,readZip}=await import('/wisaa/zip.mjs');
            const base={reviewed:true,teacherTools35:true,includeKey:true,title:'<اختبار & قياس>',questions:[
                {type:'short_answer',stem:'ما اسم المدينة؟',answerKey:'private-answer',points:1}]};
            const result=await mobileImport37(base,buildZip);
            const doc=await readZip(new Uint8Array(await result.word.arrayBuffer()));
            const raw=new TextDecoder().decode(doc.get('word/document.xml'));
            if(raw.includes('private-answer')||!raw.includes('&lt;اختبار &amp; قياس&gt;'))return false;
            for(const patch of [{reviewed:false},{teacherTools35:false},{includeKey:false},{totalPoints:7},
                {questions:[{type:'essay',stem:'اشرح ظاهرة المد والجزر',points:1}]},
                {questions:[{...base.questions[0],reviewStatus:'blocked'}]}]){
                let blocked=false;
                try{await mobileImport37({...base,...patch},buildZip)}catch(e){blocked=true}
                if(!blocked)return false;
            }
            return true;
        }""")
    assert not errors,errors
    page.context.close()
    print(width,"PASS | 10 questions, 40 options, 2 PNG panels, clean OOXML, stale downloads cleared")

if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv("WISAA_CHROMIUM"))
        for w in (320,390,430):run(browser,w)
        browser.close()
