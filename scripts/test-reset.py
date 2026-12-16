"""Depuis la racine, python scripts/test-reset.py (Playwright et Chromium système)."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright, expect


class Site(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


# Données synthétiques dans un contexte éphémère. Aucun envoi réel.
storage = """async ([store, value]) => {
  const db = await new Promise((ok, fail) => {
    const req = indexedDB.open('PhotosInvitesDB', 3);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
  const tx = db.transaction(store, 'readwrite');
  const table = tx.objectStore(store);
  const req = value === null ? table.count() : value === false ? table.clear() : table.put(value);
  try {
    return await new Promise((ok, fail) => {
      tx.oncomplete = () => ok(req.result);
      tx.onabort = () => fail(tx.error);
    });
  } finally { db.close(); }
}"""


def run(browser, url, profile, offline):
    ctx = browser.new_context(**profile)
    ctx.add_init_script("Date.now = () => Date.parse('2026-12-19T12:00:00Z')")
    ctx.route("https://**/*", lambda route: route.abort())
    errors = []
    p = ctx.new_page()
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.set_default_timeout(5000)
    p.goto(url)
    p.evaluate("navigator.serviceWorker.ready.then(() => true)")
    p.wait_for_function("navigator.serviceWorker.controller && envoyees.textContent === '0' && !failuresRow.hidden")
    p.evaluate("""() => {
      localStorage.photosInvitesUtilisateur = JSON.stringify({prenom:'Lou',nom:'Test'});
      localStorage.photosInvitesEnvoyees = '40';
      localStorage.voisin = sessionStorage.voisin = 'ok';
      sessionStorage['og-last-guest-screen'] = 'suivi';
      sessionStorage['og-confirmed-reset-tests'] = '1';
    }""")
    p.evaluate(storage, ["receipts", dict(photoId="r", uploadId="u", status="ready")])
    ctx.set_offline(offline)

    def visit():
        p.goto(url + "?test=1")
        expect(p.locator("#recette")).to_be_visible()
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")

    def intact():
        assert p.evaluate(storage, ["receipts", None]) == 1
        assert p.evaluate("localStorage.photosInvitesEnvoyees === '40' && !!localStorage.photosInvitesUtilisateur")

    def blocked(text):
        p.click("#confirmReset")
        expect(p.locator("#resetNotice")).to_contain_text(text)
        intact()

    visit()
    p.click("#cancelReset")
    p.wait_for_url(url)
    expect(p.locator("#accueil")).to_be_visible()
    intact()
    visit()
    other = ctx.new_page()
    other.goto(url + "?test=1")
    other.evaluate("""() => navigator.locks.request('og-uploads', () =>
        new Promise(resolve => window.release = resolve)).then(() => true) && true""")
    other.wait_for_function("!!window.release")
    blocked("en cours")
    other.evaluate("release()")
    for store in ["photos", "queueStates"]:
        other.evaluate(storage, [store, {"id": 1}])
        blocked("en attente")
        assert p.evaluate(storage, [store, None]) == 1
        other.evaluate(storage, [store, False])
    # Deux confirmations concurrentes, la première attend une transaction de lecture.
    other.evaluate("""() => {
      const open = indexedDB.open('PhotosInvitesDB');
      open.onsuccess = () => {
        const tx = open.result.transaction('receipts');
        window.hold = true;
        function read() {
          if (window.hold) tx.objectStore('receipts').count().onsuccess = read;
        }
        read();
      };
    }""")
    other.wait_for_function("window.hold")
    # Une file non vide doit toujours empêcher la première confirmation.
    other.evaluate(storage, ["photos", {"id": 2}])
    p.evaluate("confirmReset.click()")
    other.wait_for_function("async () => (await navigator.locks.query()).held.some(l => l.name === 'og-uploads')")
    assert other.evaluate("OGPhotoQueue.resetTests()") == "busy"
    other.evaluate("window.hold = false")
    expect(p.locator("#resetNotice")).to_contain_text("en attente")
    intact()
    other.evaluate(storage, ["photos", False])
    other.close()
    p.evaluate("Object.defineProperty(window,'localStorage',{get(){throw Error('refus')}})")
    p.click("#confirmReset")
    expect(p.locator("#resetNotice")).to_contain_text("indisponible")
    visit()
    intact()
    p.evaluate("Date.now = () => Date.parse('2026-12-30T23:00:00Z')")
    blocked("terminée")
    visit()
    if not offline:
        # Réponse de suivi différée dans un autre onglet.
        poller = ctx.new_page()
        poller.goto(url + "?test=1")
        poller.evaluate(storage, ["receipts", dict(photoId="r", uploadId="u", status="stored")])
        poller.evaluate("""() => OGPhotoQueue.create({
          api: {getProcessingStatus: () => new Promise(resolve => {
            window.finish = () => resolve({status:'ready', durable:true});
          })},
          concurrency: 1, onError: console.error,
          onChange: state => { if (state.secured !== undefined) window.total = state.secured; }
        }).start()""")
        poller.wait_for_function("window.finish && window.total === 1")
        poller.wait_for_function("async () => !(await navigator.locks.query()).held.length")
    p.click("#confirmReset")
    p.wait_for_url(url)
    if not offline:
        poller.evaluate("""async () => {
          finish();
          for (let i=0; i<100 && window.total !== 0; i++) await new Promise(r => setTimeout(r, 20));
        }""")
        assert poller.evaluate("window.total === 0")
        poller.close()
    for _ in range(2):
        expect(p.locator("#accueil")).to_be_visible()
        p.wait_for_function("!failuresRow.hidden")
        for counter in ["attente", "envoyees", "failedUploads"]:
            expect(p.locator("#" + counter)).to_have_text("0")
        assert p.evaluate(storage, ["receipts", None]) == 0
        assert p.evaluate("""!localStorage.photosInvitesUtilisateur && !localStorage.photosInvitesEnvoyees
             && localStorage.voisin === 'ok' && sessionStorage.voisin === 'ok'""")
        p.reload()
    p.click('[data-action="start"]')
    expect(p.locator("#identification")).to_be_visible()
    assert not errors, errors
    ctx.close()


with ThreadingHTTPServer(("127.0.0.1", 0), Site) as site, sync_playwright() as pw:
    Thread(target=site.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for name in ("Pixel 5", "iPhone 13"):
        for offline in (False, True):
            run(browser, f"http://127.0.0.1:{site.server_port}/", pw.devices[name], offline)
            print("OK Chromium", name, "hors ligne" if offline else "en ligne")
    browser.close()
    site.shutdown()
