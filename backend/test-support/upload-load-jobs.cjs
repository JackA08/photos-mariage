"use strict";

const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");
const { GetObjectCommand } = require("@aws-sdk/client-s3");
const { archive } = require("../src/archive");
const { backupStore } = require("../src/backup-store");
const { verifyObject } = require("../src/object-transfer");
const { setTime, end } = require("./backup-fixture");
const { summary } = require("./upload-load-client.cjs");

async function runBackup(pool, config, bucket, s3, expectedBytes, expectedCount, signal) {
  const store = backupStore(config, { BACKUP_BUCKET: bucket, BACKUP_MODE: "VERSIONED" }, s3);
  const localClock = new Date("2026-12-19T10:00:00Z");
  const times = [];
  const delayFromProof = [];
  const { rows } = await pool.query("SELECT id, original_stored_at FROM photos");
  const storedAt = new Map(rows.map((row) => [row.id, row.original_stored_at.getTime()]));
  const measured = { ...store, async check(row, key, now, stats) {
    signal.throwIfAborted();
    const start = performance.now();
    const proof = await store.check(row, key, now, stats);
    times.push(performance.now() - start);
    delayFromProof.push(Date.now() - storedAt.get(row.id));
    return proof;
  } };
  const began = performance.now();
  const first = await archive(pool, measured, end, localClock, localClock);
  const fullRunMs = performance.now() - began;
  assert.equal(first.outcome, "success");
  assert.equal(first.verified, expectedCount);
  assert.equal(first.failures, 0);
  assert.equal(first.pending, 0);
  assert.equal(first.copiedBytes, expectedBytes);
  assert.equal(first.readBytes, expectedBytes);
  const idleStart = performance.now();
  const idle = await archive(pool, store, end, localClock, localClock);
  assert.equal(idle.outcome, "success");
  assert.equal(idle.copiedBytes, 0);
  assert.equal(idle.verified, 0);
  return { ...first, fullRunMs, idleRunMs: performance.now() - idleStart,
    copyAndVerify: summary(times), storedToVerified: summary(delayFromProof) };
}

async function auditBackups(pool, s3, expectedCount, signal) {
  const { rows } = await pool.query(`
    SELECT b.bucket, b.object_key, b.version_id, b.digest, b.bytes, b.verified_at, b.attempts,
      b.last_error, p.original_object_key, p.original_sha256, p.original_size_bytes
    FROM photos p LEFT JOIN s3_backups b ON b.photo_id = p.id
  `);
  assert.equal(rows.length, expectedCount);
  const keys = new Set();
  for (const row of rows) {
    signal.throwIfAborted();
    assert.ok(row.verified_at && row.version_id && row.last_error === null);
    assert.equal(row.attempts, 1);
    assert.equal(row.object_key, row.original_object_key);
    assert.equal(row.digest, row.original_sha256);
    assert.equal(row.bytes, row.original_size_bytes);
    const object = await s3.send(new GetObjectCommand({
      Bucket: row.bucket, Key: row.object_key, VersionId: row.version_id
    }), { abortSignal: signal });
    assert.equal(object.VersionId, row.version_id);
    assert.equal(await verifyObject({ openRead: async () => ({ stream: object.Body, size: object.ContentLength, signal }) },
      row.object_key, Number(row.bytes), row.digest), true);
    keys.add("backup/" + row.object_key);
  }
  assert.equal(keys.size, expectedCount);
  return keys;
}

async function galleryList(api, runId, expected, signal) {
  const response = await fetch(api + "/v1/photos?limit=40&guest=" + encodeURIComponent("OGLOAD " + runId),
    { signal, redirect: "error" });
  if (expected === 423) {
    assert.equal(response.status, 423);
    await response.arrayBuffer();
    return [];
  }
  assert.equal(response.status, 200);
  const { photos } = await response.json();
  assert.equal(photos.length, expected);
  return photos;
}

async function beforeBackup(pool, api, runId, signal) {
  await setTime(pool, "07:59");
  await galleryList(api, runId, 423, signal);
  await setTime(pool, "08:30");
  await galleryList(api, runId, 0, signal);
}

async function checkGallery(api, storageOrigin, runId, visitors, expected, signal) {
  const lists = [];
  const thumbnails = [];
  await Promise.all(Array.from({ length: visitors }, async (_, index) => {
    const start = performance.now();
    const photos = await galleryList(api, runId, expected, signal);
    lists.push(performance.now() - start);
    const url = new URL(photos[index % photos.length].thumbnailUrl);
    assert.equal(url.origin, storageOrigin);
    const thumbStart = performance.now();
    const response = await fetch(url, { signal, redirect: "error" });
    assert.equal(response.status, 200);
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.equal(Buffer.from(bytes.subarray(8, 12)).toString(), "WEBP");
    thumbnails.push(performance.now() - thumbStart);
  }));
  return { visitors, visiblePhotos: expected, list: summary(lists), thumbnail: summary(thumbnails) };
}

module.exports = { runBackup, auditBackups, beforeBackup, checkGallery };
