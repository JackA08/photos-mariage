"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { passwordHash, validateOpening } = require("../src/admin");
const { sha256 } = require("../src/http");
const { databaseUrl, localDatabase, memoryStorage, serve } = require("../test-support/local-services");

test("opening times require real dates and explicit offsets", () => {
  assert.equal(validateOpening("2027-01-01T08:00:00+01:00").toISOString(), "2027-01-01T07:00:00.000Z");
  assert.equal(validateOpening("2027-06-01T08:00:00+02:00").toISOString(), "2027-06-01T06:00:00.000Z");
  assert.equal(validateOpening("2027-02-31T08:00:00+01:00"), null);
  assert.equal(validateOpening("2027-01-01T08:00:00"), null);
});

test("admin sessions expire and revoke, and settings changes are authenticated and audited", { skip: !databaseUrl }, async (t) => {
  const pool = await localDatabase(t);
  const password = "a local test password";
  const api = await serve(t, createApp({ pool, storage: memoryStorage(), adminPasswordHash: await passwordHash(password),
    corsOrigins: ["https://photos.example"] }));
  const request = (path, method, token, body, origin) => fetch(api + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: "Bearer " + token }),
      ...(origin && { Origin: origin })
    },
    body: body && JSON.stringify(body)
  });
  const session = "/v1/admin/sessions";
  const gallery = "/v1/admin/gallery";
  assert.equal((await request(gallery + "/open", "POST")).status, 401);
  assert.equal((await request(session, "POST", null, { password }, "https://unrelated.invalid")).status, 403);
  assert.equal((await request(session, "POST", null, { password: "wrong" })).status, 401);
  const { token, expiresAt } = await (await request(session, "POST", null, { password })).json();
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(Date.parse(expiresAt) - Date.now() > 7_190_000);
  const existing = (await pool.query("SELECT token_hash FROM admin_sessions")).rows[0];
  assert.equal(existing.token_hash, sha256(token));
  assert.equal((await request(gallery, "GET", token)).status, 200);
  assert.equal((await request(gallery, "PATCH", token, { opensAt: "invalid" })).status, 422);
  const scheduled = await (await request(gallery, "PATCH", token, { opensAt: "2099-01-01T08:00:00+01:00" })).json();
  assert.equal(scheduled.opened, false);
  assert.equal(scheduled.opensAt, "2099-01-01T07:00:00.000Z");
  assert.equal((await request(gallery + "/open", "POST", token)).status, 423);
  assert.equal((await request(gallery, "PATCH", token, { opensAt: "2026-01-01T08:00:00+01:00" })).status, 423);
  await pool.query("UPDATE archive_health SET healthy = true");
  await pool.query("INSERT INTO archive_runs(id,manifest_sha256,photo_count,total_bytes) VALUES(gen_random_uuid(),repeat('a',64),0,0)");
  assert.equal((await (await request(gallery + "/open", "POST", token)).json()).opened, true);
  assert.equal((await (await request(gallery + "/lock", "POST", token)).json()).forcedLocked, true);
  assert.equal((await request("/v1/photos")).status, 423);
  const reopenedSchedule = await (await request(gallery, "PATCH", token, { opensAt: "2099-01-02T08:00:00+01:00" })).json();
  assert.equal(reopenedSchedule.opened, false);
  assert.equal(reopenedSchedule.forcedLocked, false);
  assert.equal(reopenedSchedule.opensAt, "2099-01-02T07:00:00.000Z");
  assert.equal((await request(session + "/current", "DELETE", token)).status, 204);
  assert.equal((await request(gallery, "GET", token)).status, 401);
  const second = await (await request(session, "POST", null, { password })).json();
  await pool.query("UPDATE admin_sessions SET created_at = now() - interval '3 hours', expires_at = now() - interval '1 hour'");
  assert.equal((await request(gallery, "GET", second.token)).status, 401);
  assert.deepEqual((await pool.query("SELECT action FROM admin_audit ORDER BY id")).rows.map((row) => row.action),
    ["login", "schedule", "open", "lock", "schedule", "logout", "login"]);
  await pool.query("UPDATE admin_login_window SET attempts = 20");
  assert.equal((await request(session, "POST", null, { password })).status, 429);
});
