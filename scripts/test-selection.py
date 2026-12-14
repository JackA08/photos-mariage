"""Run from repository root with Python Playwright and system Chromium. No external traffic."""
from pathlib import Path
from urllib.parse import urlsplit
import re
from playwright.sync_api import sync_playwright

base = "http://localhost:9001"
out = Path("docs/selection")


def local(route):
    url = urlsplit(route.request.url)
    assert url.netloc == "localhost:9001"
    path = Path(url.path.lstrip("/") or "index.html")
    if path.name == "index.html":
        html = re.sub('https://[^"]+scw.cloud', base, path.read_text())
        route.fulfill(body=html, content_type="text/html")
    elif path.is_file():
        route.fulfill(path=path)
    else:
        route.abort()


mock = """
localStorage.photosInvitesUtilisateur = JSON.stringify({prenom:"Anne", nom:"Martin"});
window.calls = []; window.shares = []; window.sent = []; window.live = new Set();
window.mode = ""; window.delay = 0;
const create = URL.createObjectURL, revoke = URL.revokeObjectURL;
URL.createObjectURL = file => {const url = create(file); live.add(url); return url};
URL.revokeObjectURL = url => {live.delete(url); revoke(url)};
const later = window.setTimeout;
window.setTimeout = (f,t,...args)=>later(f,t===30000?100:t,...args);
const nativeClick = HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click = function(){
  if(mode==="native") return nativeClick.call(this);
  if(mode==="blocked" && sent.length) return;
  sent.push(this.download);
};
navigator.canShare = () => mode !== "unsupported";
navigator.share = async ({files}) => {
  shares.push(files.map(f=>[f.name,f.type,f.size]));
  if(mode==="error") throw new Error("share failed");
  if(mode==="cancel") throw new DOMException("cancel","AbortError");
};
const nameOf = i => "Été "+i+(i%2?".jpg":".heic");
window.fetch = async (input,opts={}) => {
  const url = new URL(input,location.href), path = url.pathname;
  calls.push(path+url.search);
  const json = (obj,status=200) => Response.json(obj,{status});
  if(path.endsWith("/sessions")) return json({token:"local", expiresAt:"2099-01-01"});
  if(path.endsWith("/withdrawals")) return json({photos:[{id:1,eligible:true,hiddenAt:"2026-01-01"}]});
  if(path.endsWith("/restore") || path.endsWith("/withdraw")) return json({});
  if(path.endsWith("/ownership")) return json({nonce:"test"});
  if(path.endsWith("/status") || path.endsWith("/gallery")) return json({opened:mode!=="closed",opensAt:"2026-01-01"});
  if(path==="/v1/photos"){
    const offset=url.searchParams.has("cursor")?40:0;
    return json({nextCursor:offset?null:"suite",photos:Array.from({length:40},(_,i)=>({
      id:i+1+offset,fileName:nameOf(i+1+offset),guestName:"Anne Martin",
      thumbnailUrl:location.origin+"/assets/identite/botanique.webp"
    }))});
  }
  const id = Number(path.split("/")[3]);
  if(path.endsWith("/access-url")){
    if(mode==="closed") return json({error:{code:"GALLERY_LOCKED"}},423);
    if(mode==="lock" && id===2) return json({error:{code:"GALLERY_LOCKED"}},423);
    if(mode==="gone" && id===2) return json({error:{code:"PHOTO_NOT_FOUND"}},404);
    return json({fileName:nameOf(id),contentType:id%2?"image/jpeg":"image/heic",
      url:location.origin+(url.search.endsWith("original")?"/file/"+id:"/assets/identite/botanique.webp")});
  }
  if(path.startsWith("/file/")){
    if(opts.cache!=="no-store") throw Error("cached");
    if(delay) await new Promise(resolve=>later(resolve,delay));
    if(opts.signal?.aborted) {window.aborted=true; throw Error("abort")}
    if(mode==="offline" && path==="/file/2") throw Error("offline");
    if(mode==="expired"){mode="";return new Response(null,{status:403})}
    if(mode==="exact") return new Response(new Uint8Array(50000000));
    if(mode==="large") return new Response(new Uint8Array(path==="/file/1"?50000000:50000001));
    return new Response(new Uint8Array([0,1,2,3]));
  }
  throw Error(path);
};
"""


def open_gallery(agent):
    p = browser.new_page(user_agent=agent, service_workers="block")
    p.set_default_timeout(4500)
    p.route("**/*", local)
    p.add_init_script(mock)
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("dialog", lambda d: d.accept())
    p.goto(base)
    p.click('[data-action="gallery"]')
    p.wait_for_selector(".gallery-item")
    return p


def wait(expression):
    for _ in range(90):
        if p.evaluate(expression):
            return
        p.wait_for_timeout(50)
    raise AssertionError((expression,p.inner_text("body"),errors))


def choose(n):
    p.evaluate("""n=>{selectPhotos.click();document.querySelectorAll('.gallery-item')
      .forEach((b,i)=>{if(i<n)b.click()})}""", n)
    assert p.inner_text("#saveSelection") == f"Enregistrer ({min(n,20)})"


def start(mode="", delay=0):
    p.evaluate("""([m,d])=>{window.mode=m;window.delay=d;saveSelection.click();saveSelection.click()}""", [mode, delay])


def back():
    p.click("#cancelBatch")
    p.click("#selectPhotos")


with sync_playwright() as pw:
    errors = []
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    p = open_gallery("iPhone")
    for w,h in [(320,568),(390,844),(430,932),(1280,800)]:
        p.set_viewport_size(dict(width=w,height=h))
        p.evaluate("scrollTo(0,0)")
        p.screenshot(path=out/f"{w}-galerie.png")
        choose(5)
        p.screenshot(path=out/f"{w}-selection.png")
        p.evaluate("scrollTo(0,document.body.scrollHeight)")
        assert p.evaluate("""galleryPagination.getBoundingClientRect().bottom <= selectionBar.getBoundingClientRect().top
          && document.documentElement.scrollWidth <= innerWidth""")
        p.evaluate("scrollTo(0,0)")
        start(delay=250)
        wait("batchStatus.textContent.includes('1/5')")
        p.screenshot(path=out/f"{w}-progression.png")
        back()
    wait("window.aborted")
    for n in [1,5,10,21]:
        choose(n)
        start("cancel" if n==1 else "")
        p.wait_for_selector("#batchActions button")
        p.click("#batchActions button:first-child")
        assert p.evaluate("shares.at(-1).length")==min(n,20)
        assert p.evaluate("sent.length===0 && !batchDialog.open")
        if n == 1:
            assert p.inner_text("#selectionCount") == "1 / 20"
            assert p.locator('.gallery-item[aria-pressed=true]').count() == 1
            p.click("#selectPhotos")
        else:
            assert p.inner_text("#selectPhotos") == "Sélectionner"
            assert p.is_hidden("#selectionBar")
            assert p.locator(".gallery-item[aria-pressed]").count() == 0
            assert p.evaluate("saveSelection.disabled && !selectionCount.textContent")
    assert p.evaluate("shares[1][1]")==["Été 2.heic","image/heic",4]
    assert p.evaluate("shares[1][0]")==["Été 1.jpg","image/jpeg",4]
    choose(5)
    start("error")
    p.click("#batchActions button:first-child")
    p.wait_for_selector("text=Partage impossible")
    p.click("#cancelBatch")
    assert p.inner_text("#selectionCount") == "5 / 20"
    assert p.locator('.gallery-item[aria-pressed=true]').count() == 5
    assert p.evaluate("sent.length===0")
    start()
    p.click("#batchActions button:first-child")
    assert p.is_hidden("#selectionBar")
    choose(2)
    p.click(".gallery-item")
    p.click("#morePhotos")
    wait("morePhotos.disabled")
    p.click(".gallery-item")
    p.click("#tabMes")
    wait("calls.some(c=>c.includes('mine=Anne'))")
    p.fill("#rechercheGalerie","Anne")
    wait("calls.some(c=>c.includes('guest=Anne'))")
    assert p.inner_text("#selectionCount")=="2 / 20"
    assert p.locator(".gallery-item").nth(1).get_attribute("aria-pressed")=="true"
    p.click("#selectPhotos")
    choose(2)
    p.evaluate("calls.length=0")
    start("offline")
    p.click("text=Réessayer",trial=True)
    p.evaluate("mode='expired'")
    p.click("text=Réessayer")
    p.wait_for_selector("#batchActions button")
    assert p.evaluate("calls.filter(c=>c.startsWith('/file/'))")==["/file/1","/file/2","/file/2","/file/2"]
    back()
    choose(2)
    start("exact")
    p.wait_for_selector("#batchActions button")
    p.click("#cancelBatch")
    start("large")
    p.wait_for_selector("text=Limite de 100 Mo")
    p.click("#cancelBatch")
    assert p.inner_text("#selectionCount")=="2 / 20"
    start("unsupported")
    p.wait_for_selector("text=Télécharger une par une")
    p.click("#cancelBatch")
    start("gone")
    p.wait_for_selector("text=Photo inaccessible")
    assert p.inner_text("#selectionCount")=="1 / 20"
    p.click(".gallery-item:nth-child(2)")
    start("lock")
    p.wait_for_selector("#galerieVerrouillee")
    p.close()

    p = open_gallery("iPad")
    choose(1)
    start(delay=9000)
    wait("calls.includes('/file/1')")
    p.evaluate("mode='closed'")
    p.wait_for_selector("#galerieVerrouillee",timeout=6500)
    assert p.evaluate("!batchDialog.open && !shares.length")
    p.close()

    for agent,mode in [("Android","blocked"),("desktop","")]:
        p=open_gallery(agent)
        choose(5)
        start(mode)
        p.wait_for_selector("text=Télécharger une par une")
        assert p.evaluate("sent.length")== (1 if mode else 5)
        if mode:
            p.evaluate("mode=''")
            p.click("text=Télécharger une par une")
            p.click("#batchActions button:nth-child(2)")
            assert p.evaluate("sent")==["Été 1.jpg","Été 2.heic"]
        p.click("#cancelBatch")
        assert p.inner_text("#selectionCount") == "5 / 20"
        assert p.locator('.gallery-item[aria-pressed=true]').count() == 5
        wait("live.size===0")
        p.close()

    p = open_gallery("desktop")
    downloads = []
    p.on("download", lambda d: downloads.append(d))
    choose(5)
    start("native")
    p.wait_for_selector("text=Télécharger une par une")
    assert [d.suggested_filename for d in downloads] == [
        "Été 1.jpg", "Été 2.heic", "Été 3.jpg", "Été 4.heic", "Été 5.jpg"]
    assert all(d.path().read_bytes() == bytes(range(4)) for d in downloads)
    p.close()

    p=open_gallery("iPad")
    p.evaluate("""()=>new Promise(resolve=>{
      const r=indexedDB.open('PhotosInvitesDB');
      r.onsuccess=()=>{const tx=r.result.transaction('receipts','readwrite');
        tx.objectStore('receipts').put({photoId:1,uploadId:'local'});tx.oncomplete=()=>resolve(true)}
    })""")
    p.click(".gallery-item")
    p.click("#downloadPhoto")
    wait("shares.length===1")
    p.click("#withdrawPhoto")
    wait("calls.includes('/v1/photos/1/withdraw')")
    p.goto(base+"/?admin=1")
    p.fill("#adminPassword","local")
    p.press("#adminPassword","Enter")
    p.click("#withdrawals summary")
    p.click("#withdrawList button")
    p.wait_for_selector("text=Photo restaurée")
    assert p.evaluate("calls.includes('/v1/admin/photos/1/restore')")
    assert not errors, errors
    print("OK",browser.version)
    browser.close()
