"use strict";
// Run from repository root with Node 22, backend dependencies and a local TEST_DATABASE_URL.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { fixture } = require("../backend/test-support/backup-fixture");
const { sha256 } = require("../backend/src/http");
const reference = "04995f051414aa05154d6c4601cc4a9f2625312d";

test("007 → 009 → reference API with gallery locked", async t => {
  const dir = fs.mkdtempSync(require("node:os").tmpdir() + "/og-rollback-");
  t.after(() => fs.rmSync(dir, { recursive: true }));
  execFileSync("tar", ["-xf", "-", "-C", dir], {
    input: execFileSync("git", ["archive", reference + ":backend"])
  });
  assert.deepEqual(fs.readFileSync(dir + "/package-lock.json"), fs.readFileSync("backend/package-lock.json"));
  fs.symlinkSync(fs.realpathSync("backend/node_modules"), dir + "/node_modules");
  const { databaseUrl, localDatabase, memoryStorage, serve } = require(dir + "/test-support/local-services");
  assert.ok(databaseUrl, "Local TEST_DATABASE_URL required");
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const options = { pool, storage, corsOrigins: ["https://photos.example"], maxUploadBytes: 1024, finalizeConcurrency: 2 };
  const old = await serve(t, require(dir + "/src/app").createApp(options));
  const next = await serve(t, require("../backend/src/app").createApp(options));
  const status = async (api, path) => (await fetch(api + path)).status;
  assert.equal(await status(old, "/readyz"), 200);
  assert.equal(await status(next, "/readyz"), 503);
  const png = await require("../backend/node_modules/sharp")({
    create: { width: 10, height: 20, channels: 3, background: "blue" }
  }).png().toBuffer();
  async function upload(api) {
    const idempotencyKey = randomUUID();
    const post = (path, data) => fetch(api + path, { method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(data) });
    const confirmation = { sizeBytes: png.length, sha256: sha256(png) };
    const reservation = await post("/v1/photos/uploads", { idempotencyKey,
      guest: { firstName: "Ada", lastName: "Test" },
      original: { ...confirmation, contentType: "image/png", fileName: "test.png" } });
    assert.equal(reservation.status, 201);
    const { photoId, uploadUrl } = await reservation.json();
    storage.objects.set(new URL(uploadUrl).pathname.slice(1), png);
    const path = "/v1/photos/" + photoId;
    assert.ok((await post(path + "/confirm", confirmation)).ok);
    assert.deepEqual(await require(dir + "/src/processing").processNext({ pool, storage }), { status: "ready", photoId });
    return { path, idempotencyKey };
  }
  const lock = () => pool.query("UPDATE gallery_settings SET forced_locked=true, opened_at=NULL WHERE id=1");
  await lock();
  const { path, idempotencyKey } = await upload(old);
  const { runMigrations } = require("../backend/src/db/migrate");
  assert.deepEqual(await runMigrations(pool), ["008_gallery_protection.sql", "009_s3_backup.sql"]);
  assert.deepEqual(await runMigrations(pool), []);
  assert.deepEqual(await require(dir + "/src/db/migrate").runMigrations(pool), []);
  assert.equal(await status(next, "/readyz"), 200);
  await upload(next);
  const backup = fixture(storage, "VERSIONED");
  assert.equal((await backup.run(pool, "07:00")).verified, 2);
  assert.deepEqual([...backup.versions.values()][0].bytes, png);
  await pool.query("UPDATE gallery_settings SET opened_at=now(), forced_locked=false WHERE id=1");
  const post = (action, data) => fetch(next + path + action, { method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(data) });
  const proof = await (await post("/ownership")).json();
  assert.ok((await post("/withdraw", proof)).ok);
  const access = path + "/access-url?variant=original";
  assert.equal(await status(next, access), 404);
  assert.equal(await status(old, access), 200); // Old API ignores withdrawals. Lock before switching.
  await lock();
  for (const api of [old, next]) {
    assert.equal(await status(api, "/readyz"), 200);
    assert.equal(await status(api, "/v1/photos"), 423);
    assert.equal(await status(api, access), 423);
  }
  await upload(old);
  assert.equal((await pool.query("SELECT FROM photos WHERE hidden_at IS NOT NULL")).rowCount, 1);
});
