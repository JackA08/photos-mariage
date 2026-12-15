"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { settings } = require("../test-support/upload-load.cjs");
const { createClient, summary } = require("../test-support/upload-load-client.cjs");
const { listen } = require("../test-support/upload-load-storage.cjs");
const { guestLevels, makePhotos } = require("../test-support/upload-load-fixtures.cjs");
const { plan, prolonged } = require("../test-support/upload-load-capacity.cjs");
const { validateApproval, checkSignedUrl, transferBudget } = require("../test-support/upload-load-scaleway.cjs");

test("upload load settings accept only the six local scenarios and dedicated database", () => {
  for (const guests of guestLevels) {
    const config = settings(["--guests", String(guests)], {});
    assert.equal(config.guests, guests);
    assert.equal(config.databaseUrl.hostname, "127.0.0.1");
    assert.equal(config.databaseUrl.pathname, "/og_load_test");
  }
  for (const guests of ["0", "11", "51", "201", "50e0"]) {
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

test("an upload run identifies and fingerprints each synthetic photo deterministically", () => {
  const fixtures = [{ extension: "jpg", contentType: "image/jpeg", bytes: Buffer.from([255, 216, 255, 217]) }];
  const first = makePhotos(fixtures, 5, "abcd0123").flat();
  const second = makePhotos(fixtures, 5, "abcd0123").flat();
  assert.equal(first.length, 50);
  assert.deepEqual(first, second);
  assert.equal(new Set(first.map((photo) => photo.key)).size, 50);
  assert.equal(new Set(first.map((photo) => photo.proof.sha256)).size, 50);
  assert.equal(first[0].guest.lastName, "abcd0123-0");
  assert.notEqual(makePhotos(fixtures, 5, "abcd0124")[0][0].key, first[0].key);
});

test("rehearsal plans bound concurrency and model prolonged queues without network requests", () => {
  assert.deepEqual(guestLevels.map((n) => plan(n).photos), [50, 100, 250, 500, 1000, 2000]);
  assert.equal(plan(200).simultaneousPerGuest, 1);
  assert.equal(prolonged(20_000).gigabytes.peakIncludingWholeStage, 253.4);
  assert.ok(prolonged(20_000).worker.peakPending > prolonged(4_000).worker.peakPending);
  assert.throws(() => prolonged(50_000));
});

test("an explicit rehearsal permit expires before the wedding and cannot redirect traffic", () => {
  const mode = "upload";
  const guests = 5;
  const now = Date.parse("2026-12-19T13:00:00+01:00");
  const permit = {
    confirmation: "O&G RECETTE APPROUVÉE",
    api: "https://ogmariageapiad24f239-og-mariage-backend.functions.fnc.fr-par.scw.cloud",
    mode, guests, runId: "abcd0123", notBefore: "2026-12-19T13:00:00+01:00",
    expiresAt: "2026-12-19T13:30:00+01:00", maxSeconds: 240, maxTransferBytes: 300_000_000, maxPhotos: 50
  };
  assert.equal(validateApproval(permit, { now, guests, mode }), permit);
  for (const change of [{ api: "https://other.invalid" }, { maxPhotos: 100 }, { maxSeconds: 601 },
    { maxTransferBytes: 800_000_000 }, { confirmation: "" }, { expiresAt: "2026-12-31T01:00:00+01:00" }]) {
    assert.throws(() => validateApproval({ ...permit, ...change }, { now, guests, mode }));
  }
  assert.throws(() => validateApproval(permit, { now: now + 31 * 60_000, guests, mode }));
  const path = "/stage/9cd9ae85-8f99-43c0-a523-ae2330fcf629";
  const correct = "https://s3.fr-par.scw.cloud/og-mariage-photos" + path + "?X-Amz-Signature=synthetic";
  assert.equal(checkSignedUrl(correct, path).origin, "https://s3.fr-par.scw.cloud");
  assert.throws(() => checkSignedUrl(correct.replace("og-mariage-photos", "other"), path));
  assert.throws(() => checkSignedUrl(correct.replace("s3.fr-par.scw.cloud", "unapproved.invalid"), path));
  const budget = transferBudget(30);
  budget.add(25);
  assert.throws(() => budget.add(6));
  assert.equal(budget.total(), 25);
});
