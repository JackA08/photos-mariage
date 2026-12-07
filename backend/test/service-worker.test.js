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
  const context = {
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
      async keys() {
        return [
          "photos-mariage-v1-5",
          "photos-mariage-v2-5",
          "another-app-v1"
        ];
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

  let activation;
  listeners.get("activate")({
    waitUntil(promise) {
      activation = promise;
    }
  });
  await activation;

  assert.deepEqual(deletedCaches, ["photos-mariage-v1-5"]);
});
