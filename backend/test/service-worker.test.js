"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("activation deletes only stale caches owned by this application", async () => {
  const source = fs.readFileSync(
    path.join(__dirname, "..", "..", "service-worker.js"),
    "utf8"
  );
  const listeners = new Map();
  const deletedCaches = [];
  const staleCaches = [
    "photos-mariage-v1-5",
    "photos-mariage-v2-7-scaleway",
    "photos-mariage-v2-23-retraits",
    "photos-mariage-v2-galerie-verrouillee",
    "photos-mariage-v2-selection-photos"
  ];
  let installedCache;
  const context = {
    // Le navigateur résout les chemins relatifs depuis le service worker.
    Request: class extends Request {
      constructor(url, options) {
        super(new URL(url, "https://gallery.test/service-worker.js"), options);
      }
    },
    self: {
      addEventListener(name, callback) {
        listeners.set(name, callback);
      },
      clients: {
        claim() {
          return Promise.resolve();
        }
      },
      skipWaiting() {}
    },
    caches: {
      async open(name) {
        installedCache = name;
        return {
          async addAll(requests) {
            assert.ok(requests.length > 0);
            for (const request of requests) assert.equal(request.cache, "reload");
          }
        };
      },
      async keys() {
        return [...staleCaches, installedCache, "another-app-v1"];
      },
      async delete(name) {
        deletedCaches.push(name);
        return true;
      }
    },
    fetch() {
      throw new Error("Network fetch is not expected in this test.");
    }
  };

  vm.runInNewContext(source, context);

  for (const event of ["install", "activate"]) {
    let task;
    listeners.get(event)({ waitUntil(promise) { task = promise; } });
    await task;
  }

  assert.match(installedCache, /^photos-mariage-/);
  assert.ok(!staleCaches.includes(installedCache));
  assert.deepEqual(deletedCaches, staleCaches);
});

test("service worker leaves cross-origin and signed storage requests out of Cache Storage", () => {
  const script = fs.readFileSync(path.join(__dirname, "..", "..", "service-worker.js"), "utf8");
  const handlers = new Map();
  vm.runInNewContext(script, {
    URL,
    self: {
      location: new URL("https://photos.example"),
      addEventListener(name, callback) { handlers.set(name, callback); }
    },
    caches: {
      open() { throw new Error("A signed object must never access the shell cache."); }
    }
  });
  const respondWith = () => assert.fail("Storage requests must bypass the service worker.");
  for (const [url, method] of [
    ["https://storage.example/thumbnail?X-Amz-Signature=synthetic", "GET"],
    ["https://storage.example/stage?X-Amz-Signature=synthetic", "PUT"],
    ["https://photos.example/v1/photos/uploads", "POST"]
  ]) {
    handlers.get("fetch")({ request: { url, method }, respondWith });
  }
});
