"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const indexPath = path.join(__dirname, "..", "..", "index.html");
const indexHtml = fs.readFileSync(indexPath, "utf8");

test("PWA loads the API client before its inline code and keeps GAS as default", () => {
  const apiClientScript = indexHtml.indexOf(
    '<script src="./api-client.js"></script>'
  );
  const inlineScript = indexHtml.indexOf("<script>", apiClientScript);

  assert.ok(apiClientScript >= 0);
  assert.ok(inlineScript > apiClientScript);
  assert.match(indexHtml, /<meta name="og-api-adapter" content="gas">/);
});

test("PWA inline JavaScript parses without executing application code", () => {
  const scripts = [...indexHtml.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map((match) => match[1])
    .filter((script) => script.trim().length > 0);

  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new vm.Script(scripts[0], { filename: indexPath }));
});
