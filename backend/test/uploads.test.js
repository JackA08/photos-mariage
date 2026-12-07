"use strict";

const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const test = require("node:test");
const sharp = require("sharp");
const { createApp } = require("../src/app");
const { sha256 } = require("../src/http");
const { createStorage } = require("../src/storage");
const { cleanExpiredGrants } = require("../src/uploads");
const { databaseUrl, localDatabase, memoryStorage, serve } = require("../test-support/local-services");

test("S3 presigning binds content length, MIME type and the temporary key", async () => {
  const storage = createStorage({
    endpoint: "http://127.0.0.1:23410", region: "fr-par", bucket: "photos",
    accessKeyId: "local-only", secretAccessKey: "local-only", pathStyle: true
  });
  const url = new URL(await storage.signUpload("stage/test", { size: 42, type: "image/png", seconds: 900 }));
  assert.equal(url.pathname, "/photos/stage/test");
  assert.equal(url.searchParams.get("X-Amz-SignedHeaders"), "content-length;content-type;host;if-none-match");
  const other = new URL(await storage.signUpload("stage/test", { size: 43, type: "image/png", seconds: 900 }));
  assert.notEqual(url.searchParams.get("X-Amz-Signature"), other.searchParams.get("X-Amz-Signature"));
});

test("photo reservation and confirmation survive concurrency, expiry, failure and API restart", {
  skip: !databaseUrl
}, async (t) => {
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const options = { pool, storage, corsOrigins: ["https://photos.example"], maxUploadBytes: 1024, finalizeConcurrency: 2 };
  let api = await serve(t, createApp(options));
  const png = await sharp({ create: { width: 10, height: 20, channels: 3, background: "blue" } }).png().toBuffer();
  const idempotencyKey = randomUUID();
  const original = { sizeBytes: png.length, sha256: sha256(png), contentType: "image/png", fileName: "photo.png" };
  const input = { idempotencyKey, guest: { firstName: "Élodie", lastName: "Martin" }, original };
  const request = (path, body, key = idempotencyKey) => fetch(api + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": key },
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  const oversized = await request("/v1/photos/uploads", { ...input, original: { ...original, sizeBytes: 1025 } });
  assert.equal(oversized.status, 413);
  const reservations = await Promise.all([request("/v1/photos/uploads", input), request("/v1/photos/uploads", input)]);
  assert.deepEqual(reservations.map((response) => response.status).sort(), [200, 201]);
  const [reservation, duplicate] = await Promise.all(reservations.map((response) => response.json()));
  assert.equal(reservation.photoId, duplicate.photoId);
  assert.equal(new URL(reservation.uploadUrl).pathname, new URL(duplicate.uploadUrl).pathname);
  assert.equal((await request("/v1/photos/uploads", { ...input, guest: { ...input.guest, lastName: "Autre" } })).status, 409);

  const confirmPath = `/v1/photos/${reservation.photoId}/confirm`;
  const confirmation = { sha256: original.sha256, sizeBytes: png.length };
  assert.equal((await request(confirmPath, confirmation, randomUUID())).status, 404);
  assert.equal((await request(confirmPath, confirmation)).status, 409);
  const firstStage = new URL(reservation.uploadUrl).pathname.slice(1);
  storage.objects.set(firstStage, Buffer.alloc(png.length, 1));
  assert.equal((await request(confirmPath, confirmation)).status, 409);
  assert.notEqual((await pool.query("SELECT invalidated_at FROM upload_grants")).rows[0].invalidated_at, null);

  await pool.query("UPDATE upload_grants SET expires_at = now() - interval '3 days'");
  const newReservation = await (await request("/v1/photos/uploads", input)).json();
  const newStage = new URL(newReservation.uploadUrl).pathname.slice(1);
  assert.notEqual(firstStage, newStage);
  assert.equal(await cleanExpiredGrants(pool, storage), 1);
  storage.objects.set(newStage, png);
  let failCommit = true;
  const failingPool = {
    connect: () => pool.connect(),
    query(sql, values) {
      if (failCommit && sql.includes("UPDATE photos SET status = 'stored'")) {
        failCommit = false;
        throw new Error("synthetic database failure");
      }
      return pool.query(sql, values);
    }
  };
  api = await serve(t, createApp({ ...options, pool: failingPool }));
  assert.equal((await request(confirmPath, confirmation)).status, 500);
  api = await serve(t, createApp(options));
  const confirmations = await Promise.all([
    request(confirmPath, confirmation), request(confirmPath, confirmation)
  ]);
  assert.deepEqual(confirmations.map((response) => response.status), [200, 200]);
  for (const response of confirmations) {
    assert.deepEqual(await response.json(), {
      photoId: reservation.photoId, status: "stored", durable: true, ...confirmation
    });
  }
  storage.objects.set(newStage, Buffer.alloc(png.length, 2));
  assert.deepEqual(storage.objects.get(`originals/${reservation.photoId}/${original.sha256}`), png);
  const secured = await (await request("/v1/photos/uploads", input)).json();
  assert.equal(secured.durable, true);
  assert.equal(secured.uploadUrl, undefined);
  const state = await (await request(`/v1/photos/${reservation.photoId}/processing`)).json();
  assert.equal(state.status, "stored");

  const badKey = randomUUID();
  const badOriginal = { ...original, contentType: "image/jpeg" };
  const bad = await (await request("/v1/photos/uploads", { ...input, idempotencyKey: badKey, original: badOriginal }, badKey)).json();
  storage.objects.set(new URL(bad.uploadUrl).pathname.slice(1), png);
  assert.equal((await request(`/v1/photos/${bad.photoId}/confirm`, confirmation, badKey)).status, 415);
});

test("upload validation checks framing, real MIME and dimensions before publishing", async () => {
  const { writeFile } = require("node:fs/promises");
  const { inspectUpload } = require("../src/image-info");
  const { withTemporaryOriginal } = require("../src/object-transfer");
  const image = (width) => sharp({ create: { width, height: 12, channels: 3, background: "blue" } });
  await withTemporaryOriginal(async (file) => {
    for (const format of ["png", "jpeg", "webp"]) {
      const buffer = await image(24)[format]().toBuffer();
      await writeFile(file, buffer);
      assert.deepEqual(await inspectUpload(file, "image/" + format, buffer.length), { width: 24, height: 12 });
      const truncated = buffer.subarray(0, buffer.length - 13);
      await writeFile(file, truncated);
      await assert.rejects(inspectUpload(file, "image/" + format, truncated.length));
      await assert.rejects(inspectUpload(file, "image/heic", truncated.length));
    }
    const wide = await image(16_385).png().toBuffer();
    await writeFile(file, wide);
    await assert.rejects(inspectUpload(file, "image/png", wide.length));
  });
});

test("original reads reject truncated, oversized and incorrect objects", async () => {
  const { Readable } = require("node:stream");
  const { verifyObject } = require("../src/object-transfer");
  const digest = sha256("abc");
  for (const [data, reportedSize] of [["ab", 3], ["abcd", 3], ["zzz", 3], ["abc", 4]]) {
    const storage = { openRead: async () => ({ stream: Readable.from([Buffer.from(data)]), size: reportedSize }) };
    await assert.rejects(verifyObject(storage, "stage/synthetic", 3, digest), { code: "UPLOAD_INTEGRITY_MISMATCH" });
  }
});

test("grant cleanup preserves the recovery window and originals, and database pruning needs no S3 deletion", { skip: !databaseUrl }, async (t) => {
  const { pruneUploadGrants } = require("../src/uploads");
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const id = randomUUID();
  await pool.query(`
    INSERT INTO photos (id, idempotency_key, request_fingerprint_sha256, guest_first_name,
      guest_last_name, guest_search_key) VALUES ($1,$1,$2,'A','B','a b')
  `, [id, sha256("proof")]);
  const { rows } = await pool.query(`
    INSERT INTO upload_grants (photo_id, expires_at)
    VALUES ($1, now() + interval '10 minutes'), ($1, now() - interval '47 hours'),
      ($1, now() - interval '49 hours'), ($1, now() - interval '50 hours')
    RETURNING id
  `, [id]);
  for (const grant of rows) storage.objects.set(`stage/${grant.id}`, Buffer.from("temp"));
  const original = `originals/${id}/${sha256("proof")}`;
  storage.objects.set(original, Buffer.from("proof"));
  const last = rows.pop();
  await pool.query("UPDATE upload_grants SET expires_at = now() + interval '1 minute' WHERE id = $1", [last.id]);
  assert.equal(await cleanExpiredGrants(pool, storage), 1);
  assert.equal(storage.objects.has(`stage/${rows[2].id}`), false);
  await pool.query("UPDATE upload_grants SET expires_at = now() - interval '49 hours' WHERE id = $1", [last.id]);
  assert.equal(await pruneUploadGrants(pool), 1);
  assert.equal(storage.objects.has(`stage/${last.id}`), true);
  assert.deepEqual((await pool.query("SELECT id FROM upload_grants ORDER BY id")).rows.map(({ id }) => id),
    rows.slice(0, 2).map(({ id }) => id).sort());
  assert.equal(storage.objects.has(original), true);
});

test("two API instances seal the same upload once and can recover an expired valid staging grant", { skip: !databaseUrl }, async (t) => {
  const { ApiError } = require("../src/http");
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const options = { pool, storage, corsOrigins: ["https://photos.example"] };
  const apis = await Promise.all([serve(t, createApp(options)), serve(t, createApp(options))]);
  const image = await sharp({ create: { width: 10, height: 20, channels: 3, background: "blue" } }).png().toBuffer();
  const key = randomUUID();
  const proof = { sha256: sha256(image), sizeBytes: image.length };
  const body = { original: { fileName: "photo.png", contentType: "image/png", ...proof },
    idempotencyKey: key, guest: { firstName: "Ada", lastName: "Test" } };
  const post = (api, path, data) => fetch(api + path, { method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": key }, body: JSON.stringify(data) });
  const first = await (await post(apis[0], "/v1/photos/uploads", body)).json();
  storage.objects.set(`stage/${first.uploadGrantId}`, image);
  await pool.query("UPDATE upload_grants SET expires_at = now() - interval '1 minute'");
  const updated = await (await post(apis[0], "/v1/photos/uploads", body)).json();
  assert.notEqual(updated.uploadGrantId, first.uploadGrantId);

  // S3 can report 403 for a missing object when the role cannot ListBucket.
  const read = storage.openRead;
  storage.openRead = async (name) => {
    const current = await read(name);
    if (!current) throw new ApiError(503, "STORAGE_READ_DENIED", "Object unavailable.");
    return current;
  };
  const writeOriginal = storage.writeOriginal;
  let competing = 0;
  let ready;
  const barrier = new Promise((resolve) => { ready = resolve; });
  storage.writeOriginal = async (...args) => {
    if (++competing === 2) ready();
    await Promise.race([barrier, new Promise((_, reject) => {
      const timeout = setTimeout(() => reject(new Error("No competing confirmation.")), 5000);
      timeout.unref();
    })]);
    return writeOriginal(...args);
  };
  const responses = await Promise.all(apis.map((api) => post(api, `/v1/photos/${first.photoId}/confirm`, proof)));
  assert.deepEqual(responses.map(({ status }) => status), [200, 200]);
  for (const response of responses) assert.equal((await response.json()).sha256, proof.sha256);
  const finalKey = `originals/${first.photoId}/${proof.sha256}`;
  assert.deepEqual(storage.objects.get(finalKey), image);
  assert.equal(Array.from(storage.objects.keys()).filter((name) => name.startsWith("originals/")).length, 1);
});
