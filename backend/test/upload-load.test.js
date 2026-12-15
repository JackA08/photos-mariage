"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { settings } = require("../test-support/upload-load.cjs");
const { createClient, summary } = require("../test-support/upload-load-client.cjs");
const { listen } = require("../test-support/upload-load-storage.cjs");

test("upload load settings accept only the three local scenarios and dedicated database", () => {
  for (const guests of [10, 25, 50]) {
    const config = settings(["--guests", String(guests)], {});
    assert.equal(config.guests, guests);
    assert.equal(config.databaseUrl.hostname, "127.0.0.1");
    assert.equal(config.databaseUrl.pathname, "/og_load_test");
  }
  for (const guests of ["0", "11", "51", "200", "50e0"]) {
    assert.throws(() => settings(["--guests", guests], {}), /Choisir --guests/);
  }
  for (const url of [
    "https://127.0.0.1:55436/og_load_test",
    "postgres://og_load:og_load@db.example:55436/og_load_test",
    "postgres://og_load:og_load@127.0.0.1:55436/og_prod",
    "postgres://og_load:og_load@127.0.0.1:55436/og_load_test?host=db.example",
    "postgres://other:other@127.0.0.1:55436/og_load_test"
  ]) {
    assert.throws(() => settings([], { LOAD_TEST_DATABASE_URL: url }), /PostgreSQL doit être local/);
  }
  assert.throws(() => settings(["--error-rate", "1"], {}), /taux d’erreurs/);
  assert.throws(() => settings([], { NODE_USE_ENV_PROXY: "1" }), /boucle locale/);
});

test("upload timing summary keeps percentiles and empty samples explicit", () => {
  assert.deepEqual(summary([40, 10, 20, 30, 50]), {
    count: 5, meanMs: 30, p50Ms: 30, p95Ms: 50, p99Ms: 50
  });
  assert.deepEqual(summary([]), { count: 0 });
});

test("the load client aborts on a sustained window of unexpected failures", async (t) => {
  const api = await listen((_request, response) => {
    response.writeHead(503, { "Content-Type": "application/json" });
    response.end('{"error":{"code":"UNEXPECTED_FAILURE"}}');
  });
  t.after(() => api.close());
  const controller = new AbortController();
  const client = createClient({ api: api.origin, storageOrigin: api.origin, controller, errorRate: .1 });
  const photo = { key: "local", guest: 0, proof: { sha256: "synthetic", sizeBytes: 10 } };

  const failed = await Promise.allSettled(Array.from({ length: 20 }, () => client.verifyReplay(photo, "local")));
  assert.ok(failed.every(({ status }) => status === "rejected"));
  assert.match(controller.signal.reason.message, /trop d’erreurs inattendues/);
  assert.equal(client.metrics().stages.replayReserve.http[503], 20);
  assert.equal(client.metrics().injected503Seen, false);
});
