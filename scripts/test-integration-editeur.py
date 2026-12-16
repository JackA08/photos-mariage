"""Depuis la racine, python scripts/test-integration-editeur.py OG.zip chemin/vers/_editeur"""
import io
import json
import re
import shutil
import sys
import threading
import zipfile
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageChops, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

sys.path.insert(0, sys.argv[2])
from serveur import Handler, ORIGIN, ThreadingHTTPServer


class Editor(Handler):
    def log_message(self, *args):
        pass


out = Path("docs/integration-editeur")
out.mkdir(exist_ok=True, parents=True)
with zipfile.ZipFile(sys.argv[1]) as archive:
    data = archive.read("projet.json")
    project = json.loads(data)
    assert project["css"] == archive.read("propositions.css").decode()
    assert project["diff"] == archive.read("differences.txt").decode()

front = "http://127.0.0.1:8766"
errors = []


def local(route):
    url = route.request.url
    if url.startswith(ORIGIN + "/"):
        return route.continue_()
    path = urlsplit(url).path
    if url.startswith(front + "/"):
        if path == "/":
            html = Path("index.html").read_text(encoding="utf8")
            html = re.sub(r'(name="og-api-base-url" content=")[^"]+', r'\g<1>' + front, html)
            return route.fulfill(content_type="text/html; charset=utf-8", body=html)
        if path == "/v1/gallery/status":
            return route.fulfill(json={"opened": opened})
        if path == "/v1/photos":
            return route.fulfill(json={"photos": []})
        if path in {"/" + name for name in (
            "style.css", "manifest.json", "api-client.js", "app-ui.js",
            "photo-queue.js", "admin-ui.js", "gallery-ui.js"
        )} or (path.startswith("/assets/") and ".." not in path):
            return route.fulfill(path=path[1:])
    errors.append(url)
    route.abort()


def fonts(page):
    cdp = page.context.new_cdp_session(page)
    cdp.send("DOM.enable")
    cdp.send("CSS.enable")
    root = cdp.send("DOM.getDocument")["root"]["nodeId"]
    for sel in [".monogram", ".monogram span", ".ornament", "time", "h1", "button"]:
        node = cdp.send("DOM.querySelector", {"nodeId": root, "selector": "#accueil " + sel})
        result = cdp.send("CSS.getPlatformFontsForNode", node)
        print(sel, [(f["familyName"], f["glyphCount"]) for f in result["fonts"]])


def compare(a, b, name):
    left, right = [Image.open(io.BytesIO(raw)).convert("RGB") for raw in (a, b)]
    assert left.size == right.size == (w, h)
    diff = ImageChops.difference(left, right)
    print("Différence maximale par canal", diff.getextrema())
    changed = sum(max(p) > 5 for p in zip(*(channel.tobytes() for channel in diff.split())))
    print(name, "pixels > 5/255", changed, "sur", w*h)
    sheet = Image.new("RGB", (2*w+36, h+68), "#241d21")
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.truetype("DejaVuSans.ttf", 16)
    for i, (img, label) in enumerate([(left, "Éditeur · OG.zip"), (right, "Front intégré")]):
        x = 12+i*(w+12)
        sheet.paste(img, (x, 56))
        draw.text((x+4, 17), label, font=font)
        draw.text((x+w-5, 17), name, font=font, anchor="rt", fill="#dec3a4")
    sheet.save(out / (name+".png"))
    return changed


with ThreadingHTTPServer(("127.0.0.1", 8765), Editor) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    print("Chromium", browser.version)
    ctx = browser.new_context(service_workers="block", viewport={"width": 1501, "height": 1100})
    ctx.route("**/*", local)
    ctx.on("pageerror", lambda error: errors.append(str(error)))
    editor = ctx.new_page()
    editor.goto(ORIGIN)
    editor.locator("#layers button").first.wait_for()
    editor.set_input_files("#open", {"name":"projet.json", "mimeType":"application/json", "buffer":data})
    editor.locator("#target").wait_for()
    assert editor.evaluate("project.rules") == project["rules"]
    editor.select_option("#mode", "off")
    editor.select_option("#zoom", "1")
    editor.click("#play")
    preview = editor.frame_locator("#front").locator("#accueil")
    page = ctx.new_page()
    deviations = []
    for w, h in [(360,800), (390,844), (393,852), (430,932)]:
        name = f"{w}x{h}"
        editor.set_viewport_size({"width":1501+w%2,"height":1100})
        editor.select_option("#preset", name)
        preview.evaluate("e=>document.fonts.ready")
        page.set_viewport_size({"width":w, "height":h})
        page.goto(front)
        page.evaluate("document.fonts.ready")
        if w == 393:
            fonts(page)
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        for button in page.locator("#accueil button").all():
            rect = button.bounding_box()
            assert rect["height"] >= 44 and rect["y"]+rect["height"] <= h, rect
        a = editor.locator("#front").screenshot()
        b = page.screenshot()
        deviations.append(compare(a, b, name))
        for opened in [False, True]:
            page.click("#accueil [data-action=gallery]")
            screen = "#galerie" if opened else "#galerieVerrouillee"
            page.locator(screen + " [data-action=close-gallery]").click(timeout=3000)
            page.locator("#accueil").wait_for()
        page.click("#accueil [data-action=start]")
        page.locator("#identification").wait_for(timeout=3000)
        page.evaluate("sessionStorage.clear()")
    print("Erreurs", errors)
    browser.close()
    server.shutdown()
    assert not errors and max(deviations) == 0
