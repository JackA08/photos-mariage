"""Lancer depuis ce dossier avec Python, Playwright et Chromium."""
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[2]

def local(route):
    prefix = "https://lab.invalid/"
    assert route.request.url.startswith(prefix)
    path = root / route.request.url[len(prefix):]
    route.fulfill(path=path, content_type="text/html" if path.suffix == ".html" else "text/javascript")

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page()
    page.route("**/*", local)
    url = "https://lab.invalid/experiments/share-five/index.html"
    page.goto(url)
    assert page.is_disabled("#prepare")
    page.add_init_script("""
      window.calls = [];
      navigator.canShare = ({files}) => files.length === 5 && !window.rejectBatch;
      navigator.share = async ({files}) => {
        calls.push([navigator.userActivation.isActive, ...files.map(f=>f.type)]);
        if (window.failure) throw new DOMException('', failure);
      };
    """)
    page.goto(url)
    for fmt in ["jpeg", "png"]:
        page.select_option("#source", fmt)
        page.click("#prepare")
        page.wait_for_selector("#share:enabled")
        assert page.locator("li").count() == 5
        for error, message in [("AbortError","Annulation"), ("NotAllowedError","bloqué"), ("","vérifier")]:
            page.evaluate("e => window.failure=e", error)
            page.click("#share")
            assert message in page.inner_text("#status")
            assert page.evaluate("calls.pop()") == [True] + ["image/"+fmt]*5
            assert page.evaluate("calls.length") == 0
        assert page.is_disabled("#share")
    page.evaluate("window.rejectBatch=true")
    page.click("#prepare")
    page.wait_for_selector("text=Lot refusé")
    assert page.is_disabled("#share")
    browser.close()
    print("OK", browser.version)
