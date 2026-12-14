"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const indexPath = path.join(__dirname, "..", "..", "index.html");
const indexHtml = fs.readFileSync(indexPath, "utf8");

test("PWA loads the API client before the application and keeps the Scaleway configuration", () => {
  const apiClientScript = indexHtml.indexOf(
    '<script src="./api-client.js"></script>'
  );
  const applicationScript = indexHtml.indexOf('<script src="./app-ui.js"></script>');

  assert.ok(apiClientScript >= 0);
  assert.ok(applicationScript > apiClientScript);
  assert.match(indexHtml, /<meta name="og-api-adapter" content="scaleway">/);
  assert.ok(indexHtml.includes('<meta name="og-api-base-url" content="https://ogmariageapiad24f239-og-mariage-backend.functions.fnc.fr-par.scw.cloud">'));
});

test("PWA scripts parse and the CSP blocks inline event handlers", () => {
  const scripts = [...indexHtml.matchAll(/<script src="\.\/([\w-]+\.js)"><\/script>/g)];
  assert.equal(scripts.length, 5);
  for (const [, file] of scripts) {
    const source = fs.readFileSync(path.join(path.dirname(indexPath), file), "utf8");
    assert.doesNotThrow(() => new vm.Script(source, { filename: file }));
  }
  assert.match(indexHtml, /script-src 'self'/);
  assert.doesNotMatch(indexHtml, /\son[a-z]+="/i);
});

test("gallery has one save action and the agreed guest message", () => {
  assert.match(indexHtml, /id="downloadPhoto"[^>]*>\s*Enregistrer\s*<\/button>/);
  assert.doesNotMatch(indexHtml, /id="sharePhoto"/);
  assert.ok(indexHtml.includes("Rendez vous demain (01/01) pour voir toutes les photos à 9h !"));
});

for (const [device, mode, expected] of [
  ["iPhone", "ok", "share"], ["iPad", "ok", "share"], ["MacIntel", "touch", "share"],
  ["Android", "ok", "download"], ["MacIntel", "ok", "download"], ["unknown", "ok", "download"],
  ["iPhone", "unsupported", "download"], ["iPhone", "cancel", "cancel"],
  ["iPhone", "failed", "download"]
]) {
  test("save original on " + device + " / " + mode, async () => {
    const calls = [];
    const window = {};
    const blob = new Blob(["original"], { type: "image/jpeg" });
    const navigator = {
      userAgent: device, platform: device, maxTouchPoints: mode === "touch" ? 5 : 0,
      canShare: () => mode !== "unsupported",
      async share({ files }) {
        assert.equal(await files[0].text(), "original");
        if (mode === "failed") throw new Error("unavailable");
        if (mode === "cancel") {
          calls.push("cancel");
          throw Object.assign(new Error(), { name: "AbortError" });
        }
        calls.push("share");
      }
    };
    const document = {
      body: { append() {} },
      createElement: () => ({ click() { calls.push("download"); }, remove() {} })
    };
    vm.runInNewContext(fs.readFileSync(path.join(path.dirname(indexPath), "gallery-ui.js"), "utf8"),
      { window, navigator, document, File, URL, setTimeout: (callback) => callback() });
    let requests = 0;
    const save = () => window.OGGallery.saveOriginal(async () => {
      requests++;
      return { blob, name: "photo.jpg" };
    }, () => true);
    await Promise.all([save(), save()]);
    assert.equal(requests, 1);
    assert.deepEqual(calls, [expected]);
  });
}
