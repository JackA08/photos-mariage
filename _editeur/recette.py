"""Recette isolée, avec Chromium et Playwright Python."""
import re
import shutil
import threading
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from serveur import Handler, ORIGIN, ThreadingHTTPServer


class Quiet(Handler):
    def log_message(self, *args):
        pass


with ThreadingHTTPServer(('127.0.0.1',8765),Quiet) as server, sync_playwright() as pw, TemporaryDirectory() as tmp:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(executable_path=shutil.which("chromium"))
    page=browser.new_page(viewport={"width":1501,"height":1080})
    errors=[]
    page.on("pageerror",lambda e: (print(e),errors.append(str(e))))
    page.on("console",lambda m: print(m.text[:200]) if m.type=="error" else None)
    page.context.on("request", lambda r: errors.append(r.url) if not r.url.startswith(ORIGIN+"/") else None)
    page.set_default_timeout(4000)
    def wait(expr):
        for _ in range(100):
            if page.evaluate("()=>Boolean("+expr+")"): return
            page.wait_for_timeout(40)
        raise AssertionError(expr)
    page.goto(ORIGIN)
    f=page.frame_locator("#front")
    title=f.locator("#accueil-title")
    title.wait_for()
    wait("document.querySelector('#layers button')")
    print("Accueil")
    def similar(a,b,tolerance=0):
        from PIL import Image,ImageChops
        import io
        diff=ImageChops.difference(Image.open(io.BytesIO(a)),Image.open(io.BytesIO(b)))
        changed=sum(1 for p in zip(*(channel.tobytes() for channel in diff.split())) if max(p)>tolerance)
        print("Pixels différents",changed)
        return changed<100
    # Front brut sans exécution des scripts réseau.
    raw=browser.new_page(viewport={"width":390,"height":844})
    raw.goto(ORIGIN)
    html=(Path(__file__).resolve().parents[1]/"index.html").read_text(encoding="utf8")
    raw.set_content(re.sub(r'<script.*?</script>|<link rel="manifest".*?>',"",html))
    raw.evaluate("document.fonts.ready")
    title.evaluate("e=>document.fonts.ready")
    assert similar(raw.screenshot(),page.locator("#front").screenshot(),5)
    raw.close()
    page.fill("#w","412")
    page.press("#w","Tab")
    assert title.evaluate("e=>innerWidth")==412
    page.select_option("#preset","390x844")
    def drag(el,dx,dy):
        b=el.bounding_box()
        x,y=b["x"]+b["width"]/2,b["y"]+b["height"]/2
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x+dx,y+dy,steps=6)
        page.mouse.up()
    initial=title.bounding_box()
    drag(title,20,10)

    assert abs(title.bounding_box()["x"]-initial["x"]-20)<1
    drag(page.locator("#resize"),-20,25)
    assert title.bounding_box()["height"]>initial["height"]+20
    page.click("#undo")
    page.click("#redo")
    page.fill("#f-rotate","7")
    page.press("#f-rotate","Enter")
    page.locator("textarea").fill("Partagez\nensemble\nvos souvenirs")
    page.locator("textarea").press("Tab")
    icon=f.locator("#accueil img")
    icon.click()
    for mime in ["image/png","image/jpeg","image/webp"]:
        import base64
        url=page.evaluate("type=>document.createElement('canvas').toDataURL(type)",mime)
        page.set_input_files("#image",{"name":"test."+mime.split("/")[1],"mimeType":mime,"buffer":base64.b64decode(url.split(",")[1])})
        wait("Object.keys(project.assets).length===1")
        assert mime in icon.evaluate("e=>getComputedStyle(e).content")
        page.click("#undo")
    replacement=Path(__file__).resolve().parents[1]/"assets/icone-lock.svg"
    page.set_input_files("#image",replacement)
    wait("Object.keys(project.assets).length===1")
    assert "data:image/svg" in icon.evaluate("e=>getComputedStyle(e).content")
    page.set_input_files("#ref",replacement)
    wait("!document.querySelector('#target').hidden")
    page.select_option("#mode","side")
    page.select_option("#mode","off")
    page.select_option("#scope","size")
    title.click()
    page.fill("#f-x","35")
    page.press("#f-x","Enter")
    page.wait_for_timeout(150)
    def capture():
        page.click("#play")
        page.wait_for_timeout(300)
        page.mouse.move(2,2)
        return page.locator("#front").screenshot()
    before=capture()
    page.reload()
    wait("document.querySelector('#layers button')")
    assert similar(before,capture())
    with page.expect_download() as download:
        page.click("#zip")
    with zipfile.ZipFile(download.value.path()) as z:
        assert z.read("image-1.svg")==replacement.read_bytes()
        assert b"@media" in z.read("propositions.css")
        config=z.extract("projet.json",tmp)
    page.click("#edit")
    title.click()
    page.get_by_text("Réinitialiser",exact=True).click()
    assert not similar(before,capture())
    page.set_input_files("#open",config)
    wait("project.rules['390x844'] && Object.keys(project.rules['390x844']).length")
    assert similar(before,capture())
    print("Transformations, sauvegarde et ZIP")
    for size in ["360x800","393x852","430x932","390x844"]:
        page.select_option("#preset",size)
        for screen in ["galerieVerrouillee","galerie","accueil"]:
            page.select_option("#scene",screen)
            root=f.locator("#"+screen)
            root.wait_for()
            assert root.evaluate("e=>innerWidth+'x'+innerHeight")==size
            assert root.evaluate("e=>document.documentElement.scrollWidth<=innerWidth")
            if screen=="galerie":
                f.locator(".gallery-item").first.wait_for()
                f.locator(".gallery-item img").first.evaluate("e=>e.decode()")
                assert f.locator(".gallery-item").count()==24
                f.locator("#tabMes").click()
                assert f.locator(".gallery-item").count()==12
        print(size)
    page.select_option("#scene","galerie")
    f.locator(".gallery-item").first.click()
    f.locator("#photoModal").wait_for()
    f.locator(".photo-close").click()
    f.locator("#rechercheGalerie").fill("Lou")
    wait("doc.querySelectorAll('.gallery-item').length===12")
    assert not errors,errors
    browser.close()
    server.shutdown()
