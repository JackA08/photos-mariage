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
