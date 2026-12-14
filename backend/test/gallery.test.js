"use strict";

const { fixture, setTime, paris, end } = require("../test-support/backup-fixture");
const { archive } = require("../src/archive");
const { sha256 } = require("../src/http");
const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { fileDisposition } = require("../src/gallery");
const { databaseUrl, localDatabase, memoryStorage, serve } = require("../test-support/local-services");

test("attachment uses a safe fallback and preserves names encoded as UTF-8", () => {
  assert.match(fileDisposition("Été \"photo\".heic"), /filename\*\=UTF-8''%C3%89t%C3%A9%20%22photo%22.heic/);
  assert.match(fileDisposition("Été \"photo\".heic"), /filename="_t_ _photo_.heic"/);
});

test("gallery locks every read variant and paginates at microsecond precision across filters", { skip: !databaseUrl }, async (t) => {
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const api = await serve(t, createApp({ pool, storage, corsOrigins: ["https://photos.example"] }));
  const rows = await seed(pool, storage, 1, 8);
  await fixture(storage).run(pool);
  await pool.query("UPDATE gallery_settings SET forced_locked = true");
  const status = await (await fetch(api + "/v1/gallery/status")).json();
  assert.equal(status.opened, false);
  assert.equal(status.opensAt, "2027-01-01T07:00:00.000Z");
  assert.equal((await fetch(api + "/v1/photos")).status, 423);
  for (const variant of ["thumbnail", "consultation", "original"]) {
    assert.equal((await fetch(`${api}/v1/photos/${rows[0].id}/access-url?variant=${variant}`)).status, 423);
  }
  await pool.query("UPDATE gallery_settings SET opened_at = now(), forced_locked = false");

  let cursor;
  const found = [];
  do {
    const parameter = cursor ? `&cursor=${encodeURIComponent(cursor)}` : "";
    const response = await fetch(`${api}/v1/photos?limit=2${parameter}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const page = await response.json();
    found.push(...page.photos.map((photo) => photo.id));
    cursor = page.nextCursor;
  } while (cursor);
  assert.deepEqual(found, rows.map((row) => row.id).reverse());

  const matches = await (await fetch(api + "/v1/photos?guest=martin%20elodie&mine=%C3%89lodie%20Martin")).json();
  assert.equal(matches.photos.length, 3);
  assert.equal(matches.photos[0].fileName, "3.png");
  assert.match(matches.photos[0].thumbnailUrl, /thumbnails\/3$/);
  const original = await (await fetch(`${api}/v1/photos/${rows[0].id}/access-url?variant=original`)).json();
  assert.match(original.url, /originals\/1$/);
  assert.equal(original.fileName, "1.png");
  await pool.query("UPDATE gallery_settings SET forced_locked = true");
  assert.equal((await fetch(api + "/v1/photos")).status, 423);
});

async function seed(pool, storage, start, end) {
  const { rows } = await pool.query(`
    INSERT INTO photos (idempotency_key, request_fingerprint_sha256, guest_first_name, guest_last_name,
      guest_search_key, original_file_name, expected_sha256, expected_size_bytes, expected_mime_type, status, original_object_key, original_sha256, original_size_bytes,
      original_mime_type, original_stored_at, width, height, consultation_object_key, consultation_version,
      thumbnail_object_key, thumbnail_version, created_at)
    SELECT gen_random_uuid(), repeat('a',64), CASE WHEN n > 3 THEN 'Ada' ELSE 'Élodie' END, 'Martin',
      CASE WHEN n > 3 THEN 'ada martin' ELSE 'elodie martin' END, n || '.png', $1, 100, 'image/png', 'ready', 'originals/' || n,
      $1, 100, 'image/png', now(), 10, 10, 'consultations/' || n, 1, 'thumbnails/' || n, 1,
      TIMESTAMPTZ '2026-01-01 01:01:01.000001+00' + (n * interval '1 microsecond')
      FROM generate_series($2::int,$3::int) n RETURNING id, idempotency_key
  `, [sha256(Buffer.alloc(100)), start, end]);
  for (let n = start; n <= end; n++) storage.objects.set("originals/" + n, Buffer.alloc(100));
  return rows;
}

test("receipt ownership, concurrent signatures, idempotent withdrawal and admin-only restore", { skip: !databaseUrl }, async t => {
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const backup = fixture(storage);
  await setTime(pool, "08:30");
  const [owner, namesake] = await seed(pool, storage, 1, 2);
  const api = await serve(t, createApp({ pool, storage, corsOrigins: ["https://photos.example"], adminPasswordHash: "enabled" }));
  const token = "x".repeat(43);
  await pool.query("INSERT INTO admin_sessions(token_hash,expires_at) VALUES($1,now()+interval '1 hour')", [sha256(token)]);
  const admin = { Authorization: "Bearer " + token };
  const path = "/v1/photos/" + owner.id;
  const post = (url, headers, body) => fetch(api + url, {
    method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body)
  });
  const key = { "Idempotency-Key": owner.idempotency_key };
  const wrong = { "Idempotency-Key": namesake.idempotency_key };
  const restore = "/v1/admin/photos/" + owner.id + "/restore";
  const open = "/v1/admin/gallery/open";
  await pool.query("UPDATE gallery_settings SET opens_at = gallery_time() + interval '1 day'");
  await backup.run(pool);
  await seed(pool, storage, 3, 3);

  assert.equal((await post(path + "/withdraw", key)).status, 423);
  await backup.run(pool);
  assert.equal((await post(open, admin)).status, 200);
  const mine = () => fetch(api + "/v1/photos?mine=elodie%20martin").then(r => r.json());
  assert.equal(JSON.stringify(await mine()).includes(owner.idempotency_key), false);
  assert.equal((await post(path + "/ownership", wrong)).status, 404);
  const proof = await (await post(path + "/ownership", key)).json();
  assert.ok(proof.nonce);
  const hide = headers => post(path + "/withdraw", headers, proof);
  assert.equal((await hide({ ...key, Origin: "https://evil.invalid" })).status, 403);
  assert.equal((await hide({})).status, 404);
  assert.equal((await hide(wrong)).status, 404);
  assert.equal((await post(path + "/withdraw", key, {})).status, 404);
  assert.equal((await post("/v1/photos/" + crypto.randomUUID() + "/withdraw", key, proof)).status, 404);

  const access = variant => fetch(api + path + "/access-url?variant=" + variant);
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const sign = storage.signRead;
  storage.signRead = async (...args) => {
    started.resolve();
    await release.promise;
    return sign(...args);
  };
  const reading = access("original");
  await started.promise;
  const hiding = hide(key);
  let blocked = false;
  try {
    for (let n = 0; n < 100 && !blocked; n++) {
      const locks = await pool.query(`
        SELECT FROM pg_stat_activity WHERE query LIKE '%SELECT hidden_at,%'
          AND wait_event_type = 'Lock' AND cardinality(pg_blocking_pids(pid)) > 0
      `);
      blocked = locks.rowCount > 0;
      if (!blocked) await new Promise(resolve => setTimeout(resolve, 10));
    }
  } finally {
    release.resolve();
  }
  assert.ok(blocked);
  assert.equal((await reading).status, 200);
  assert.equal((await hiding).status, 204);
  assert.equal((await hide(key)).status, 204);
  assert.equal((await mine()).photos.length, 2);
  for (const variant of ["original", "consultation", "thumbnail"]) assert.equal((await access(variant)).status, 404);
  assert.equal((await fetch(api + "/v1/admin/backup")).status, 401);
  const inventory = await (await fetch(api + "/v1/admin/backup", { headers: admin })).json();
  assert.ok(inventory.originals.find(item => item.photoId === owner.id).hiddenAt);
  const withdrawn = async () => {
    const response = await fetch(api + "/v1/admin/withdrawals", { headers: admin });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    return (await response.json()).photos;
  };
  const photos = await withdrawn();
  assert.equal(photos.length, 1);
  assert.equal(photos[0].id, owner.id);
  assert.equal(photos[0].eligible, true);
  assert.match(photos[0].thumbnail, /thumbnails\/1$/);
  assert.deepEqual(Object.keys(photos[0]).sort(), ["eligible", "guest", "hiddenAt", "id", "thumbnail"]);
  assert.equal((await post(restore, key)).status, 401);
  storage.objects.delete("originals/1");
  assert.equal((await post(restore, admin)).status, 409);
  storage.objects.set("originals/1", Buffer.from([...backup.versions.entries()].find(([k]) => k.includes(owner.id))[1].bytes));
  assert.equal((await access("original")).status, 404);
  await pool.query("UPDATE s3_backups SET verified_at=NULL,previously_public=true WHERE photo_id=$1", [owner.id]);
  assert.equal((await post(restore, admin)).status, 404);
  await setTime(pool, "09:00");
  assert.equal((await post(restore, admin)).status, 204);
  assert.deepEqual(await withdrawn(), []);
  assert.equal((await hide(key)).status, 404);
  assert.equal((await access("original")).status, 200);
  assert.deepEqual([...backup.versions.values()][0].bytes, storage.objects.get("originals/1"));
  assert.deepEqual((await pool.query("SELECT action FROM visibility_audit ORDER BY occurred_at")).rows.map(r => r.action),
    ["withdraw", "restore"]);
  for (let i = 0; i < 120; i++) {
    if ((await hide({})).status === 429) return;
  }
  assert.fail("missing rate limit");
});

test("worker publishes a previously archived stored photo without changing its proof", { skip: !databaseUrl }, async t => {
  const { processNext } = require("../src/processing");
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const input = await require("sharp")({ create: { width: 10, height: 10, channels: 3, background: "blue" } }).png().toBuffer();
  const { rows: [photo] } = await pool.query(`
    INSERT INTO photos (idempotency_key, request_fingerprint_sha256, guest_first_name,
      guest_last_name, guest_search_key, status, original_object_key, original_sha256,
      original_size_bytes, original_mime_type, original_stored_at, width, height)
    VALUES (gen_random_uuid(),$1,'A','B','a b','stored','originals/worker',$1,$2,'image/png',now(),10,10)
    RETURNING id, idempotency_key
  `, [sha256(input), input.length]);
  storage.objects.set("originals/worker", input);
  await setTime(pool, "09:01");
  const api = await serve(t, createApp({ pool, storage, corsOrigins: ["https://photos.example"] }));
  const backup = fixture(storage);
  await backup.run(pool);
  const list = () => fetch(api + "/v1/photos").then(r => r.json());
  assert.equal((await list()).photos.length, 0);
  assert.equal((await fetch(api + "/v1/photos/" + photo.id + "/access-url?variant=original")).status, 404);
  assert.equal((await processNext({ pool, storage })).status, "ready");
  assert.equal((await list()).photos[0].id, photo.id);
  const proof = await fetch(api + "/v1/photos/" + photo.id + "/ownership", {
    method: "POST", headers: { "Idempotency-Key": photo.idempotency_key }
  });
  assert.equal(proof.status, 200);
  assert.deepEqual([...backup.versions.values()][0].bytes, input);
});

test("Paris calendar, partial publication, late arrivals, admin overrides and incident recovery", { skip: !databaseUrl }, async t => {
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const backup = fixture(storage);
  const [first, missing, repaired] = await seed(pool, storage, 1, 3);
  const api = await serve(t, createApp({ pool, storage, corsOrigins: ["https://photos.example"], adminPasswordHash: "enabled" }));
  const token = "z".repeat(43);
  await pool.query("INSERT INTO admin_sessions(token_hash,expires_at) VALUES($1,now()+interval '1 hour')", [sha256(token)]);
  const admin = (suffix = "", method = "GET", body) => fetch(api + "/v1/admin/gallery" + suffix, {
    method, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify(body)
  });
  const list = async (suffix = "") => (await (await fetch(api + "/v1/photos" + suffix)).json()).photos.map(p => p.id);
  const access = (photo, variant) => fetch(api + "/v1/photos/" + photo.id + "/access-url?variant=" + variant);
  backup.options.denied.add("originals/2").add("originals/3");
  const early = await archive(pool, backup.store, end, new Date("2026-12-31T14:00+01:00"));
  assert.equal(early.verified, 1);
  assert.equal(early.failures, 2);
  backup.options.denied.delete("originals/3");
  const control = await backup.run(pool, "07:00");
  assert.equal(control.audit, true);
  assert.equal(control.pending, 1);
  assert.equal(backup.options.copies, 2);
  assert.equal(backup.options.reads, 2);
  await setTime(pool, "07:59:59");
  assert.equal((await fetch(api + "/v1/photos")).status, 423);
  assert.equal((await access(first, "original")).status, 423);
  assert.equal((await admin("/open", "POST")).status, 200);
  assert.deepEqual(await list(), [repaired.id, first.id]);
  await admin("", "PATCH", { opensAt: "2027-01-01T08:00:00+01:00" });
  assert.equal((await fetch(api + "/v1/photos")).status, 423);
  await setTime(pool, "08:00");
  assert.equal((await (await fetch(api + "/v1/gallery/status")).json()).opened, true);
  assert.deepEqual(await list(), [repaired.id, first.id]);
  const [late] = await seed(pool, storage, 4, 4);
  await setTime(pool, "08:30");
  assert.deepEqual(await list("?mine=elodie%20martin"), [repaired.id, first.id]);
  assert.deepEqual(await list("?guest=martin"), [repaired.id, first.id]);
  for (const variant of ["thumbnail", "consultation", "original"]) {
    assert.equal((await access(missing, variant)).status, 404);
    assert.equal((await access(late, variant)).status, 404);
  }
  assert.equal((await (await admin()).json()).backup.errors, 1);
  await setTime(pool, "09:00");
  assert.equal((await list()).length, 4);
  for (const variant of ["thumbnail", "consultation", "original"]) {
    assert.equal((await access(missing, variant)).status, 200);
  }
  const [newest] = await seed(pool, storage, 5, 5);
  assert.equal((await list())[0], newest.id);
  const own = action => api + "/v1/photos/" + missing.id + "/" + action;
  const headers = { "Idempotency-Key": missing.idempotency_key, "Content-Type": "application/json" };
  const proof = await (await fetch(own("ownership"), { method: "POST", headers })).json();
  assert.equal((await fetch(own("withdraw"), { method: "POST", headers, body: JSON.stringify(proof) })).status, 204);
  assert.equal((await backup.run(pool, "09:05")).pending, 1);
  assert.equal((await list()).length, 4);
  backup.options.denied.clear();
  assert.equal((await backup.run(pool, "09:10")).pending, 0);
  assert.equal((await access(missing, "original")).status, 404);
  assert.equal((await (await admin()).json()).backup.errors, 0);
  await admin("", "PATCH", { opensAt: "2027-01-01T10:00:00+01:00" });
  assert.equal((await fetch(api + "/v1/photos")).status, 423);
  await setTime(pool, "10:00");
  assert.equal((await list()).length, 4);
});

test("lost acknowledgement, wrong version, bad SHA and invalid retention never certify a copy", { skip: !databaseUrl }, async t => {
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const backup = fixture(storage);
  await seed(pool, storage, 1, 1);
  for (const settings of [{ lost: true }, { lost: false, wrongVersion: true },
    { wrongVersion: false, corrupt: true }, { corrupt: false, mode: "GOVERNANCE" }]) {
    Object.assign(backup.options, settings);
    assert.equal((await backup.run(pool)).pending, 1);
  }
  backup.options.mode = "COMPLIANCE";
  assert.equal((await backup.run(pool)).pending, 0);
  assert.equal(backup.options.copies, 1);
  assert.equal((await backup.run(pool)).verified, 0);
  const { rows: [proof] } = await pool.query("SELECT * FROM s3_backups");
  assert.equal(proof.digest, sha256(Buffer.alloc(100)));
  assert.equal(proof.version_id, "version-1");
  assert.equal(proof.attempts, 5);
  assert.equal((await archive(pool, backup.store, end, end)).outcome, "inactive");
});

test("atomic Job lease excludes overlapping runs and expires after interruption", { skip: !databaseUrl }, async t => {
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  await seed(pool, storage, 1, 1);
  const backup = fixture(storage);
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const check = backup.store.check;
  backup.store.check = async (...args) => { entered.resolve(); await release.promise; return check(...args); };
  const first = backup.run(pool);
  await entered.promise;
  try { assert.equal((await backup.run(pool)).outcome, "busy"); } finally { release.resolve(); }
  assert.equal((await first).outcome, "success");
  await pool.query("INSERT INTO backup_runs(id,audit_due) VALUES(gen_random_uuid(),false)");
  await pool.query("UPDATE backup_lease SET holder=gen_random_uuid(),expires_at=now()-interval '1 hour'");
  assert.equal((await backup.run(pool)).outcome, "success");
  assert.equal(backup.options.copies, 1);
  assert.equal((await pool.query("SELECT outcome FROM backup_runs WHERE finished_at IS NULL")).rowCount, 0);
  assert.equal((await pool.query("SELECT FROM backup_runs WHERE outcome='interrupted'")).rowCount, 1);
});

test("a rehearsal proof cannot certify Compliance during an outage", { skip: !databaseUrl }, async t => {
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  await seed(pool, storage, 1, 1);
  const rehearsal = fixture(storage, "VERSIONED");
  await assert.rejects(archive(pool, rehearsal.store, new Date("2027-01-03T19:00Z")), /BACKUP_END_AT/);
  assert.equal((await rehearsal.run(pool)).verified, 1);
  const live = fixture(storage);
  live.store.check = async () => { throw Object.assign(new Error(), { $metadata: { httpStatusCode: 403 } }); };
  assert.equal((await live.run(pool)).pending, 1);
  const { rows: [proof] } = await pool.query("SELECT * FROM s3_backups");
  assert.equal(proof.last_error, "ACCESS_DENIED");
  assert.equal(proof.verified_at, null);
  assert.equal(proof.version_id, "version-1");
});

test("no Job or legacy archive attestations cannot block 08:00 or bypass the 09:00 rule", { skip: !databaseUrl }, async t => {
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const [photo] = await seed(pool, storage, 1, 1);
  const api = await serve(t, createApp({ pool, storage, corsOrigins: ["https://photos.example"] }));
  await pool.query("INSERT INTO archive_runs(id,manifest_sha256,photo_count,total_bytes) VALUES(gen_random_uuid(),repeat('a',64),1,100)");
  await pool.query("INSERT INTO archived_photos SELECT $1,id FROM archive_runs", [photo.id]);
  await setTime(pool, "08:00");
  const list = () => fetch(api + "/v1/photos").then(r => r.json());
  assert.deepEqual((await list()).photos, []);
  await setTime(pool, "08:59:59");
  assert.deepEqual((await list()).photos, []);
  await setTime(pool, "09:00");
  assert.equal((await list()).photos[0].id, photo.id);
  await pool.query("UPDATE gallery_settings SET forced_locked=true");
  assert.equal((await fetch(api + "/v1/photos")).status, 423);
});

test("07:00 detects damage, preserves suspect copy and repairs without overwriting", { skip: !databaseUrl }, async t => {
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  await seed(pool, storage, 1, 1);
  const backup = fixture(storage);
  await backup.run(pool);
  await setTime(pool, "07:00");
  const first = [...backup.versions.values()][0];
  first.bytes = Buffer.alloc(20);
  assert.equal((await backup.run(pool, "07:00")).pending, 1);
  assert.equal((await backup.run(pool, "07:05")).pending, 0);
  assert.equal(backup.versions.size, 2);
  assert.equal(first.bytes.length, 20);
  assert.match((await pool.query("SELECT object_key FROM s3_backups")).rows[0].object_key, /\.repair$/);
});

test("late audit reports a lost version without unpublishing a previously public photo", { skip: !databaseUrl }, async t => {
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const backup = fixture(storage);
  const [photo] = await seed(pool, storage, 1, 1);
  await backup.run(pool);
  const api = await serve(t, createApp({ pool, storage, corsOrigins: ["https://photos.example"] }));
  await setTime(pool, "08:05");
  const list = () => fetch(api + "/v1/photos").then(r => r.json());
  assert.equal((await list()).photos[0].id, photo.id);
  backup.versions.clear();
  backup.options.denied.add("originals/1");
  assert.equal((await backup.run(pool, "08:05")).pending, 1);
  assert.equal((await list()).photos[0].id, photo.id);
  assert.equal((await pool.query("SELECT last_error FROM s3_backups")).rows[0].last_error, "VERSION_MISSING");
});
