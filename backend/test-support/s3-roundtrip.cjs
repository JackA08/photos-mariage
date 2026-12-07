"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { join } = require("node:path");
const { randomUUID } = require("node:crypto");
const sharp = require("sharp");
const { S3Client, CreateBucketCommand, PutObjectCommand } = require("@aws-sdk/client-s3");
const { createApp } = require("../src/app");
const { createStorage } = require("../src/storage");
const { verifyObject } = require("../src/object-transfer");
const { sha256 } = require("../src/http");
const { databaseUrl, localDatabase, serve } = require("./local-services");

test("Local S3 and PostgreSQL: signed PUT, original, derivatives and signed GET", { skip: !databaseUrl }, async (t) => {
  const endpoint = new URL(process.env.LOCAL_S3_ENDPOINT ?? "http://127.0.0.1:55439");
  assert.equal(endpoint.hostname, "127.0.0.1");
  const pool = await localDatabase(t);
  const credentials = { accessKeyId: "local-test", secretAccessKey: "synthetic-local-password" };
  const bucket = "og-" + randomUUID();
  const client = new S3Client({ endpoint: endpoint.origin, region: "fr-par", forcePathStyle: true, credentials });
  await client.send(new CreateBucketCommand({ Bucket: bucket }));
  const storage = createStorage({ endpoint: endpoint.origin, bucket, region: "fr-par", pathStyle: true, ...credentials });
  const api = await serve(t, createApp({ pool, storage, corsOrigins: ["https://photos.example"] }));
  assert.equal((await fetch(api + "/readyz")).status, 503);
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: "health/ready", Body: "ok" }));
  assert.equal((await fetch(api + "/readyz")).status, 200);
  const idempotencyKey = randomUUID();
  const original = await sharp({ create: { width: 1200, height: 900, channels: 3, background: "blue" } })
    .jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const headers = { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey };
  const confirmation = { sha256: sha256(original), sizeBytes: original.length };
  const reserve = await fetch(api + "/v1/photos/uploads", {
    method: "POST", headers, body: JSON.stringify({
      idempotencyKey, guest: { firstName: "Ada", lastName: "Lovelace" },
      original: { fileName: "exemple.jpg", contentType: "image/jpeg", ...confirmation }
    })
  });
  assert.equal(reserve.status, 201);
  const grant = await reserve.json();
  const stage = await fetch(grant.uploadUrl, { method: "PUT", headers: grant.uploadHeaders, body: original });
  assert.equal(stage.status, 200);
  const confirmed = await fetch(`${api}/v1/photos/${grant.photoId}/confirm`, {
    method: "POST", headers, body: JSON.stringify(confirmation)
  });
  assert.equal(confirmed.status, 200);
  assert.equal((await confirmed.json()).durable, true);
  const isolated = new URL(databaseUrl);
  const { rows: [{ schema }] } = await pool.query("SELECT current_schema() AS schema");
  isolated.searchParams.set("options", "-c search_path=" + schema);
  const job = await promisify(execFile)(process.execPath, [join(__dirname, "../src/process-photos.js"), "--job"], { env: {
    ...process.env, NODE_ENV: "development", DATABASE_URL: isolated.href, DATABASE_SSL: "false",
    S3_ENDPOINT: endpoint.origin, S3_BUCKET: bucket, S3_REGION: "fr-par",
    S3_ACCESS_KEY_ID: credentials.accessKeyId, S3_SECRET_ACCESS_KEY: credentials.secretAccessKey
  } });
  assert.match(job.stdout, /ready: 1/);
  await pool.query("UPDATE gallery_settings SET opened_at = now()");
  const gallery = await (await fetch(api + "/v1/photos")).json();
  const thumb = await fetch(gallery.photos[0].thumbnailUrl);
  const meta = await sharp(Buffer.from(await thumb.arrayBuffer())).metadata();
  assert.equal(meta.format, "webp");
  assert.deepEqual([meta.width, meta.height], [360, 480]);
  const access = await (await fetch(`${api}/v1/photos/${grant.photoId}/access-url?variant=original`)).json();
  const download = await fetch(access.url);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), original);
  const changed = await fetch(grant.uploadUrl, { method: "PUT", headers: grant.uploadHeaders, body: Buffer.alloc(42) });
  t.diagnostic(`PUT avec longueur différente : HTTP ${changed.status}.`);
  assert.equal(changed.status, 403);
  const unsigned = await fetch(new URL(grant.uploadUrl).origin + new URL(grant.uploadUrl).pathname,
    { method: "PUT", headers: grant.uploadHeaders, body: original });
  assert.equal(unsigned.status, 403);
  const withoutCondition = await fetch(grant.uploadUrl, {
    method: "PUT", headers: { "Content-Type": grant.uploadHeaders["Content-Type"] }, body: original
  });
  assert.equal(withoutCondition.status, 403);
  const chunked = await fetch(grant.uploadUrl, {
    method: "PUT", headers: grant.uploadHeaders, duplex: "half",
    body: new ReadableStream({ start(controller) { controller.enqueue(original); controller.close(); } })
  });
  assert.equal(chunked.status, 403);
  const expires = await storage.signUpload(`stage/${randomUUID()}`, {
    size: original.length, type: "image/jpeg", seconds: 1
  });
  await new Promise((resolve) => setTimeout(resolve, 2100));
  assert.equal((await fetch(expires, { method: "PUT", headers: grant.uploadHeaders, body: original })).status, 403);
  const replay = await fetch(grant.uploadUrl, {
    method: "PUT", headers: grant.uploadHeaders, body: Buffer.alloc(original.length, 1)
  });
  assert.equal(replay.status, 412);
  assert.equal(await verifyObject(storage, "stage/" + grant.uploadGrantId, original.length, confirmation.sha256), true);
  const originalKey = "originals/" + grant.photoId + "/" + confirmation.sha256;
  const replacement = await sharp({ create: { width: 20, height: 20, channels: 3, background: "red" } }).png().toBuffer();
  const { writeFile } = require("node:fs/promises");
  const { withTemporaryOriginal } = require("../src/object-transfer");
  await withTemporaryOriginal(async (file) => {
    await writeFile(file, replacement);
    await storage.writeOriginal(originalKey, file, replacement.length, "image/png");
  });
  assert.equal(await verifyObject(storage, originalKey, original.length, confirmation.sha256), true);
});

test("50 MiB confirmation can overlap a 48 MP HEIC derivative", {
  skip: !databaseUrl || !process.env.POSTAUDIT_48MP_FIXTURE
}, async (t) => {
  const { readFile } = require("node:fs/promises");
  const { performance } = require("node:perf_hooks");
  const { processNext } = require("../src/processing");
  const heic = await readFile(process.env.POSTAUDIT_48MP_FIXTURE);
  const endpoint = new URL(process.env.LOCAL_S3_ENDPOINT ?? "http://127.0.0.1:55439");
  assert.equal(endpoint.hostname, "127.0.0.1");
  const bucket = "og-" + randomUUID();
  const credentials = { accessKeyId: "local-test", secretAccessKey: "synthetic-local-password" };
  const client = new S3Client({ endpoint: endpoint.origin, region: "fr-par", forcePathStyle: true, credentials });
  await client.send(new CreateBucketCommand({ Bucket: bucket }));
  const storage = createStorage({ endpoint: endpoint.origin, bucket, region: "fr-par", pathStyle: true, ...credentials });
  const pool = await localDatabase(t);
  const api = await serve(t, createApp({ pool, storage, corsOrigins: ["https://photos.example"] }));

  async function stage(photo, mime) {
    const key = randomUUID();
    const headers = { "Content-Type": "application/json", "Idempotency-Key": key };
    const exact = { sha256: sha256(photo), sizeBytes: photo.length };
    const reservation = await fetch(api + "/v1/photos/uploads", {
      method: "POST", headers, body: JSON.stringify({ idempotencyKey: key,
        guest: { firstName: "Photo", lastName: "Synthétique" },
        original: { fileName: "synthese", contentType: mime, ...exact } })
    });
    assert.equal(reservation.status, 201);
    const grant = await reservation.json();
    assert.equal((await fetch(grant.uploadUrl, { method: "PUT", headers: grant.uploadHeaders, body: photo })).status, 200);
    return { ...grant, exact, confirm: () => fetch(api + "/v1/photos/" + grant.photoId + "/confirm",
      { method: "POST", headers, body: JSON.stringify(exact) }) };
  }

  const workerPhoto = await stage(heic, "image/heic");
  assert.equal((await workerPhoto.confirm()).status, 200);
  const base = await sharp({ create: { width: 1200, height: 900, channels: 3, background: "blue" } }).jpeg().toBuffer();
  const length = 50 * 1024 * 1024;
  let photo = Buffer.alloc(length);
  base.copy(photo, 0, 0, 2);
  let remaining = length - base.length;
  let offset = 2;
  while (remaining > 0) {
    const step = remaining <= 65_537 ? remaining : Math.min(65_537, remaining - 4);
    photo.writeUInt16BE(0xffef, offset);
    photo.writeUInt16BE(step - 2, offset + 2);
    offset += step;
    remaining -= step;
  }
  base.copy(photo, offset, 2);

  const tooLarge = randomUUID();
  const refused = await fetch(api + "/v1/photos/uploads", {
    method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": tooLarge },
    body: JSON.stringify({ idempotencyKey: tooLarge, guest: { firstName: "Photo", lastName: "Synthétique" },
      original: { fileName: "synthese", contentType: "image/jpeg", sizeBytes: length + 1, sha256: sha256(photo) } })
  });
  assert.equal(refused.status, 413);

  const full = await stage(photo, "image/jpeg");
  photo = null;
  let peak = process.memoryUsage.rss();
  const samples = setInterval(() => { peak = Math.max(peak, process.memoryUsage.rss()); }, 10);
  const start = performance.now();
  let confirmMs;
  try {
    const job = processNext({ pool, storage });
    for (let count = 0; count < 30; count++) {
      if ((await pool.query("SELECT status FROM photos WHERE id = $1", [workerPhoto.photoId])).rows[0].status === "processing") break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const before = performance.now();
    const confirmed = await full.confirm();
    confirmMs = Math.round(performance.now() - before);
    assert.equal(confirmed.status, 200);
    assert.equal((await confirmed.json()).sha256, full.exact.sha256);
    assert.equal((await job).status, "ready");
  } finally {
    clearInterval(samples);
  }
  assert.equal(await verifyObject(storage, "originals/" + full.photoId + "/" + full.exact.sha256, length, full.exact.sha256), true);
  t.diagnostic(JSON.stringify({ operation: "50 MiB + HEIC 48 MP", peakMiB: Math.round(peak / 2 ** 20),
    combinedMs: Math.round(performance.now() - start), confirmMs }));
});
