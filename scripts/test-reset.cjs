"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const source = require("node:fs").readFileSync("photo-queue.js", "utf8");

function queue(search, now, locks) {
  const window = {};
  vm.runInNewContext(source, {
    window, location: { search }, URLSearchParams, navigator: { locks },
    Date: { parse: Date.parse, now: () => Date.parse(now) }
  });
  return window.OGPhotoQueue;
}

const before = "2026-12-30T22:59:59.999Z";
test("seul le lien de recette autorise l’opération", async () => {
  for (const search of ["", "?test=0", "?admin=1"]) {
    assert.equal(await queue(search, before).resetTests(), "expired");
  }
});

test("fermeture à minuit à Paris, y compris sans réseau", async () => {
  assert.equal(queue("?test=1", before).testsEnabled(), true);
  assert.equal(await queue("?test=1", "2026-12-30T23:00:00Z").resetTests(), "expired");
});

test("aucun accès IndexedDB sans exclusion mutuelle", async () => {
  assert.equal(await queue("?test=1", before).resetTests(), "unsupported");
  const locks = { request(name, options, run) {
    assert.equal(name, "og-uploads");
    assert.equal(options.ifAvailable, true);
    return run(null);
  }};
  assert.equal(await queue("?test=1", before, locks).resetTests(), "busy");
});
