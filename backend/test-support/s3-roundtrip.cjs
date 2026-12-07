"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { randomUUID } = require("node:crypto");
const sharp = require("sharp");
const { S3Client, CreateBucketCommand, PutObjectCommand } = require("@aws-sdk/client-s3");
const { createApp } = require("../src/app");
const { createStorage } = require("../src/storage");
const { processNext } = require("../src/processing");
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
  assert.equal((await processNext({ pool, storage })).status, "ready");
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
