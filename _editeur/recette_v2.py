"""python -B recette_v2.py [OG.zip [fichiers_de_police...]] depuis _editeur."""
import io
import json
import re
import shutil
import subprocess
import sys
import threading
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright
from serveur import Handler, ORIGIN, ThreadingHTTPServer, stylesheet


class Quiet(Handler):
    def log_message(self, *args):
        pass


def source(file):
    return subprocess.check_output(["git", "show", "576ea99:"+file]).decode()


def similar(a, b):
    left, right = [Image.open(io.BytesIO(s)).convert("RGB") for s in (a,b)]
    assert left.size == right.size
    diff = ImageChops.difference(left, right)
    delta = sum(max(p)>5 for p in zip(*(c.tobytes() for c in diff.split())))
    print("Pixels > 5/255", delta)
    assert delta < 100


def wait(expr):
    for _ in range(120):
        if page.evaluate("()=>Boolean("+expr+")"):
            return
        page.wait_for_timeout(50)
    raise AssertionError(expr)


def click(text):
    page.get_by_role("button", name=text, exact=True).click()


def drag(locator, dx, dy):
    b = locator.bounding_box()
    x, y = b["x"]+b["width"]/2, b["y"]+b["height"]/2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x+dx, y+dy, steps=4)
    page.mouse.up()


def edit(key, value):
    page.fill(key, str(value))
    page.press(key, "Enter")


def start():
    p = ctx.new_page()
    p.set_default_timeout(5000)
    p.on("dialog", lambda d: (print(d.message), d.accept()))
    p.goto(ORIGIN)
    p.locator("#layers button").first.wait_for()
    return p


def capture():
    page.click("#play")
    page.mouse.move(1,1)
    page.frame_locator("#front").locator("#accueil").evaluate("e=>document.fonts.ready")
    return page.locator("#front").screenshot()


def fake(route):
    url = route.request.url
    if not url.startswith(ORIGIN+"/"):
        errors.append(url)
        return route.abort()
    name = url.split("/")[-1]
    if name in simulated:
        return route.fulfill(body=simulated[name], content_type=mimes[name.split(".")[-1]])
    return route.continue_()


mimes = {"html":"text/html; charset=utf-8", "css":"text/css", "svg":"image/svg+xml",
         "ttf":"font/ttf", "otf":"font/otf", "woff":"font/woff", "woff2":"font/woff2"}
simulated = {}
errors = []
assert stylesheet().decode() == source("style.css")
svg = b'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><circle cx="50" cy="25" r="20" fill="#b4854d"/></svg>'
image = {"name":"or.svg","mimeType":"image/svg+xml","buffer":svg}
with ThreadingHTTPServer(("127.0.0.1",8765),Quiet) as server, sync_playwright() as pw, TemporaryDirectory() as tmp:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    ctx = browser.new_context(viewport={"width":1501,"height":1100},service_workers="block")
    ctx.route("**/*",fake)
    ctx.on("pageerror",lambda e:(print(e),errors.append(str(e))))
    page = start()
    fresh = capture()
    if len(sys.argv)>1:
        with zipfile.ZipFile(sys.argv[1]) as archive:
            data = archive.read("projet.json")
    else:
        data = json.dumps(dict(version=1,base="4279f88",rules={"all":{}},assets={},references={},
                               view=dict(scene="accueil",size="390x844",scope="all",opacity="50",mode="off"))).encode()
    v1 = json.loads(data)
    for ext in ["json","zip"]:
        if ext=="zip":
            buf = io.BytesIO()
            with zipfile.ZipFile(buf,"w") as z:
                z.writestr("projet.json",data)
            content = Path(sys.argv[1]).read_bytes() if len(sys.argv)>1 else buf.getvalue()
        else:
            content = data
        page.click("#clear")
        page.set_input_files("#open",{"name":"OG."+ext,"mimeType":"application/"+ext,"buffer":content})
        wait("project.legacy")
        assert page.evaluate("project.rules") == v1["rules"]
        assert page.evaluate("project.references") == v1["references"]
        page.select_option("#mode","off")
        page.select_option("#preset","390x844")
        if len(sys.argv)>1:
            similar(fresh,capture())
        assert page.evaluate("doc.querySelector('#accueil .ornament').innerHTML.includes('<svg')")
    print("V1 JSON et ZIP")
    # Les anciens réglages sont conservés dans le format V2 après conversion.
    migrated = page.evaluate("exported()")
    assert migrated["version"] == 2 and migrated["legacy"]
    page.set_input_files("#open",{"name":"migration.json","mimeType":"application/json","buffer":json.dumps(migrated).encode()})
    page.get_by_text("Enregistré en local",exact=True).wait_for()
    assert page.evaluate("exported()") == migrated
    # Une ressource V1 est encodée dans le JSON du ZIP, indépendamment du nom du fichier.
    import base64
    v1["assets"]["image-91.svg"]="data:image/svg+xml;base64,"+base64.b64encode(svg).decode()
    key="#accueil > div:nth-child(6) > button:nth-child(1) > img:nth-child(1)"
    v1["rules"]["all"][key]={"image":"image-91.svg"}
    page.set_input_files("#open",{"name":"v1.json","mimeType":"application/json","buffer":json.dumps(v1).encode()})
    wait("project.assets['image-91.svg']")
    assert page.evaluate("exported().assets") == v1["assets"]
    assert page.evaluate("getComputedStyle(doc.querySelector('#accueil .icon')).content.includes('image/svg+xml')")

    page.click("#clear")
    page.click("#edit")
    f = page.frame_locator("#front")
    mono = f.locator("#accueil .monogram")
    mono.click(position={"x":12,"y":12})
    old = mono.bounding_box()
    page.set_input_files("#replace",image)
    wait("effective(selected).replacement")
    assert old == mono.bounding_box()
    click("Restaurer le composant")
    assert "none" == mono.evaluate("e=>getComputedStyle(e).backgroundImage")
    page.click("#undo")
    page.select_option("#scope","size")
    click("Restaurer le composant")
    assert mono.evaluate("e=>getComputedStyle(e).backgroundImage")== "none"
    page.select_option("#preset","360x800")
    assert mono.evaluate("e=>getComputedStyle(e).backgroundImage") != "none"
    page.select_option("#preset","390x844")
    page.click("#undo")
    page.select_option("#scope","all")
    for preset in ["gold","branch"]:
        page.click("#"+preset)
        wait("project.layers.length===1")
        click("Supprimer")
    page.select_option("#scope","size")
    page.click("#gold")
    wait("project.layers.length===1")
    page.select_option("#preset","430x932")
    assert page.evaluate("computed(selected).visibility")=="hidden"
    page.select_option("#preset","390x844")
    assert page.evaluate("computed(selected).visibility")=="visible"
    click("Supprimer")
    page.select_option("#scope","all")
    page.set_input_files("#addBackground",image)
    wait("project.layers.length===1")
    page.select_option("#fit","fill")
    # Couvrir les boutons avec un calque au premier plan, sans capter les clics.
    click("Devant")
    page.locator("#alpha").fill("12")
    wait("effective(selected).opacity==='0.12'")
    click("Verrouiller")
    page.set_input_files("#addLayer",image)
    wait("project.layers.length===2")
    edit("#layerName","Filet")
    drag(page.locator("#box"),16,12)
    assert page.evaluate("effective(selected).x") == 46
    drag(page.locator("#resize"),22,10)
    assert page.evaluate("effective(selected).width") == "182px"
    drag(page.locator("#turn"),25,3)
    assert page.evaluate("effective(selected).rotate") != 0
    page.locator("#alpha").fill("37")
    wait("effective(selected).opacity==='0.37'")
    click("Verrouiller")
    assert not page.locator("#box").is_visible()
    click("Déverrouiller")
    click("Dupliquer")
    assert page.evaluate("new Set(project.layers.map(l=>l.id)).size") == 3
    click("Masquer")
    assert page.evaluate("computed(selected).visibility") == "hidden"
    click("Afficher")
    click("Derrière")
    click("Supprimer")
    page.click("#undo")
    assert page.evaluate("project.layers.length") == 3
    page.click("#redo")
    assert page.evaluate("project.layers.length") == 2
    page.locator("#stack button").first.click()
    page.select_option("#scope","size")
    edit("#f-x",55)
    page.select_option("#scope","all")
    assert page.evaluate("effective(selected).x") == 55
    page.select_option("#preset","360x800")
    assert page.evaluate("effective(selected).x") == 46
    page.select_option("#preset","390x844")
    print("Calques et remplacement")
    f.locator("#accueil-title").click()
    page.click("#manageFonts")
    page.locator("#fontList .safe").first.wait_for()
    page.locator("#fontList .warning").first.wait_for()
    page.locator("#fontList .unavailable").first.wait_for()
    files = [Path("../assets/identite/cmunrm.ttf"), *map(Path,sys.argv[2:])]
    for i, file in enumerate(files):
        page.set_input_files("#uploadFont",file)
        wait("project.fonts.length==="+str(i+1))
    page.locator(".face").filter(has_text="cmunrm.ttf").get_by_role("button").click()
    wait("computed(selected).fontFamily.includes('OG-')")
    assert page.evaluate("doc.fonts.ready.then(()=>[...doc.fonts].some(f=>f.family.includes('OG-')&&f.status==='loaded'))")
    print("Polices",len(files))
    saved = page.evaluate("exported()")
    before = capture()
    page.get_by_text("Enregistré en local",exact=True).wait_for()
    page.close()
    page = start()
    assert page.evaluate("exported()") == saved, [k for k,v in page.evaluate("exported()").items() if v!=saved.get(k)]
    similar(before,capture())
    with page.expect_download() as download:
        page.click("#zip")
    path = Path(tmp)/"v2.zip"
    download.value.save_as(path)
    with zipfile.ZipFile(path) as z:
        assert json.loads(z.read("projet.json")) == saved
        for font,file in zip(saved["fonts"],files):
            assert z.read(font["file"]) == file.read_bytes()
        for asset in saved["assets"]:
            assert z.read(asset) == svg
        for name in z.namelist():
            if name.split(".")[-1] in mimes:
                simulated[name] = z.read(name)
    page.click("#clear")
    page.set_input_files("#open",path)
    wait("project.layers.length===2")
    assert page.evaluate("exported()") == saved, [k for k,v in page.evaluate("exported()").items() if v!=saved.get(k)]
    similar(before,capture())
    print("Persistance et réimport V2")
    # Intégration statique sur les fichiers du vrai front, sans scripts de réseau.
    html = re.sub(r'<script.*?</script>|<link rel="manifest".*?>',"",source("index.html"))
    html = html.replace("</section>",saved["html"]+"</section>",1)
    simulated["essai.html"] = html.replace("</head>",'<link rel="stylesheet" href="/propositions.css"></head>')
    raw = ctx.new_page()
    raw.goto(ORIGIN+"/essai.html")
    for w,h in [(360,800),(390,844),(393,852),(430,932)]:
        print(w,h)
        page.set_viewport_size({"width":1501+w%2,"height":1100})
        page.select_option("#preset",f"{w}x{h}")
        raw.set_viewport_size({"width":w,"height":h})
        raw.evaluate("document.fonts.ready")
        similar(capture(),raw.screenshot())
        assert raw.locator("#accueil .ornament svg").evaluate("e=>getComputedStyle(e).fill")=="rgb(171, 116, 51)"
        assert raw.locator("[data-og-layer]").first.evaluate("e=>getComputedStyle(e).pointerEvents")=="none"
        for button in ["start","gallery"]:
            raw.locator('#accueil [data-action="'+button+'"]').click(trial=True)
        page.frame_locator("#front").locator("#accueil [data-action=gallery]").click()
        page.frame_locator("#front").locator("#galerie [data-action=close-gallery]").click()
    assert not errors,errors
    browser.close()
    server.shutdown()
