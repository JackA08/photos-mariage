"use strict";

const fs = require("node:fs/promises");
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
  await archive(pool, storage, await volume(t));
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

async function volume(t) {
  const root = await fs.mkdtemp("/tmp/photos22-");
  t.after(() => fs.rm(root, { recursive: true }));
  await fs.writeFile(root + "/.archive-22", "");
  return root;
}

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

test("archive verifies real files, blocks incomplete opening and isolates late arrivals", { skip: !databaseUrl }, async t => {
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const root = await volume(t);
  const api = await serve(t, createApp({ pool, storage, corsOrigins: ["https://photos.example"] }));
  const [first, second] = await seed(pool, storage, 1, 2);
  await pool.query("UPDATE gallery_settings SET opens_at = now()");
  const list = () => fetch(api + "/v1/photos");
  const ownership = row => fetch(api + "/v1/photos/" + row.id + "/ownership", {
    method: "POST", headers: { "Idempotency-Key": row.idempotency_key }
  });
  assert.equal((await ownership(first)).status, 423);
  storage.objects.delete("originals/2");
  await assert.rejects(archive(pool, storage, root), /Missing original/);
  storage.objects.set("originals/2", Buffer.alloc(100, 1));
  await assert.rejects(archive(pool, storage, root), /Integrity/);
  assert.equal((await pool.query("SELECT FROM archived_photos")).rowCount, 0);
  assert.equal((await list()).status, 423);
  storage.objects.set("originals/2", Buffer.alloc(100));
  const result = await archive(pool, storage, root);
  const manifest = await fs.readFile(root + "/" + result.id + ".json");
  assert.equal(sha256(manifest), result.digest);
  assert.equal(JSON.parse(manifest).count, 2);
  assert.equal(result.bytes, 200);
  assert.equal((await ownership(second)).status, 200);
  const source = root + "/" + first.id;
  await fs.rename(source, source + ".saved");
  await fs.symlink(source + ".saved", source);
  await assert.rejects(archive(pool, storage, root), /Regular archive file/);
  assert.equal((await list()).status, 423);
  await fs.rename(source + ".saved", source);
  await archive(pool, storage, root);
  const [late] = await seed(pool, storage, 3, 3);
  assert.equal((await (await list()).json()).photos.length, 2);
  assert.equal((await ownership(late)).status, 404);
  assert.equal((await fetch(api + "/v1/photos/" + late.id + "/access-url?variant=original")).status, 404);
  await archive(pool, storage, root);
  assert.equal((await ownership(late)).status, 200);
  const file = root + "/" + first.id;
  await fs.chmod(file, 0o600);
  await fs.writeFile(file, "bad");
  await assert.rejects(archive(pool, storage, root), /Integrity/);
  assert.equal(await fs.readFile(file, "utf8"), "bad");
  assert.equal((await list()).status, 423);
});

test("receipt ownership, concurrent signatures, idempotent withdrawal and admin-only restore", { skip: !databaseUrl }, async t => {
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const root = await volume(t);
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
  await pool.query("UPDATE gallery_settings SET opens_at = now() + interval '1 day'");
  await archive(pool, storage, root);
  await seed(pool, storage, 3, 3);
  assert.equal((await post(open, admin)).status, 423);
  assert.equal((await post(path + "/withdraw", key)).status, 423);
  await archive(pool, storage, root);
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
  assert.equal((await post(restore, key)).status, 401);
  assert.equal((await post(restore, admin)).status, 204);
  assert.equal((await hide(key)).status, 404);
  assert.equal((await access("original")).status, 200);
  assert.deepEqual(await fs.readFile(root + "/" + owner.id), storage.objects.get("originals/1"));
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
  await pool.query("UPDATE gallery_settings SET opens_at = now()");
  const api = await serve(t, createApp({ pool, storage, corsOrigins: ["https://photos.example"] }));
  const root = await volume(t);
  await archive(pool, storage, root);
  const list = () => fetch(api + "/v1/photos").then(r => r.json());
  assert.equal((await list()).photos.length, 0);
  assert.equal((await processNext({ pool, storage })).status, "ready");
  assert.equal((await list()).photos[0].id, photo.id);
  const proof = await fetch(api + "/v1/photos/" + photo.id + "/ownership", {
    method: "POST", headers: { "Idempotency-Key": photo.idempotency_key }
  });
  assert.equal(proof.status, 200);
  assert.deepEqual(await fs.readFile(root + "/" + photo.id), input);
});

test("archive CLI reads through the S3 SDK from loopback only", { skip: !databaseUrl }, async t => {
  const { execFile } = require("node:child_process");
  const { promisify } = require("node:util");
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const root = await volume(t);
  const [photo] = await seed(pool, storage, 1, 1);
  const endpoint = await serve(t, require("express")().get("/private/originals/1", (_req, res) => {
    res.send(storage.objects.get("originals/1"));
  }));
  const db = new URL(databaseUrl);
  const { rows: [scope] } = await pool.query("SELECT current_schema() AS name");
  db.searchParams.set("options", "-c search_path=" + scope.name);
  const { stdout } = await promisify(execFile)(process.execPath, [require.resolve("../src/archive")], {
    env: { NODE_ENV: "test", DATABASE_URL: db.href, ARCHIVE_DIR: root,
      S3_ENDPOINT: endpoint, S3_BUCKET: "private", S3_ACCESS_KEY_ID: "local", S3_SECRET_ACCESS_KEY: "local" }
  });
  assert.match(stdout, /count: 1/);
  assert.deepEqual(await fs.readFile(root + "/" + photo.id), storage.objects.get("originals/1"));
  assert.equal((await pool.query("SELECT FROM archived_photos")).rowCount, 1);
});
