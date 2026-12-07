"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const sharp = require("sharp");
const { sha256 } = require("../src/http");
const { makeDerivatives, processNext } = require("../src/processing");
const { databaseUrl, localDatabase, memoryStorage } = require("../test-support/local-services");

test("derivatives apply EXIF orientation, remove metadata and never enlarge", async () => {
  const original = await sharp({ create: { width: 120, height: 80, channels: 3, background: "blue" } })
    .jpeg().withMetadata({ orientation: 6 }).withExif({ IFD3: { GPSLatitudeRef: "N", GPSLatitude: "51/1 30/1 0/1" } }).toBuffer();
  const exif = (await sharp(original).metadata()).exif;
  assert.ok(exif);
  const tiff = exif.subarray(exif.toString("ascii", 0, 4) === "Exif" ? 6 : 0);
  const littleEndian = tiff.toString("ascii", 0, 2) === "II";
  const uint16 = (offset) => littleEndian ? tiff.readUInt16LE(offset) : tiff.readUInt16BE(offset);
  const uint32 = (offset) => littleEndian ? tiff.readUInt32LE(offset) : tiff.readUInt32BE(offset);
  const firstOffset = uint32(4);
  const gps = Array.from({ length: uint16(firstOffset) }, (_, index) => firstOffset + 2 + index * 12)
    .find((offset) => uint16(offset) === 0x8825);
  assert.notEqual(gps, undefined, "the source fixture must contain a GPS IFD");

  const versions = await makeDerivatives(original);
  for (const [variant, format] of [["consultation", "jpeg"], ["thumbnail", "webp"]]) {
    const meta = await sharp(versions[variant]).metadata();
    assert.equal(meta.format, format);
    assert.deepEqual([meta.width, meta.height], [80, 120]);
    for (const field of ["exif", "iptc", "xmp", "orientation"]) assert.equal(meta[field], undefined);
  }
});

test("persistent worker enforces a global slot and resumes expired leases", { skip: !databaseUrl }, async (t) => {
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const input = await sharp({ create: { width: 10, height: 20, channels: 3, background: "blue" } }).png().toBuffer();
  async function seed(suffix) {
    const { rows } = await pool.query(`
      INSERT INTO photos (idempotency_key, request_fingerprint_sha256, guest_first_name,
        guest_last_name, guest_search_key, status, original_object_key, original_sha256,
        original_size_bytes, original_mime_type, original_stored_at, width, height)
      VALUES ($1,$2,'A','B','a b','stored',$3,$2,$4,'image/png',now(),10,20)
      RETURNING *
    `, [randomUUID(), sha256(input), `originals/${suffix}`, input.length]);
    storage.objects.set(rows[0].original_object_key, input);
    return rows[0];
  }
  const first = await seed("first");
  const second = await seed("second");
  let release;
  let claimed;
  const hold = new Promise((resolve) => { release = resolve; });
  const held = new Promise((resolve) => { claimed = resolve; });
  const worker = processNext({ pool, storage, render: async (bytes) => {
    claimed();
    await hold;
    return makeDerivatives(bytes);
  } });
  await held;
  try {
    assert.equal((await processNext({ pool, storage })).status, "idle");
    await pool.query("UPDATE photos SET processing_lease_expires_at = now() - interval '1 minute' WHERE id = $1",
      [first.id]);
    assert.deepEqual(await processNext({ pool, storage }), { status: "ready", photoId: first.id });
  } finally {
    release();
  }
  assert.equal((await worker).status, "lease_expired");
  assert.deepEqual(await processNext({ pool, storage, render: async () => { throw new Error("synthetic decoder error"); } }),
    { status: "rejected", photoId: second.id });
  const firstAfter = (await pool.query("SELECT * FROM photos WHERE id = $1", [first.id])).rows[0];
  assert.match(firstAfter.thumbnail_object_key, /\/2\/thumbnail\.webp$/);
  assert.deepEqual(storage.objects.get(second.original_object_key), input);
});

test("automatic worker picks up a confirmation after idle and a pre-existing interrupted task", { skip: !databaseUrl }, async (t) => {
  const { createApp } = require("../src/app");
  const { runProcessing } = require("../src/processing");
  const { serve } = require("../test-support/local-services");
  const { setTimeout: delay } = require("node:timers/promises");
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const controller = new AbortController();
  const worker = runProcessing({ pool, storage }, { watch: true, signal: controller.signal, idleDelayMs: 15 });
  const image = await sharp({ create: { width: 8, height: 8, channels: 3, background: "blue" } }).png().toBuffer();
  const digest = sha256(image);
  try {
    const api = await serve(t, createApp({ pool, storage, corsOrigins: ["https://photos.example"] }));
    const key = randomUUID();
    const headers = { "Content-Type": "application/json", "Idempotency-Key": key };
    const proof = { sha256: digest, sizeBytes: image.length };
    const booking = await (await fetch(api + "/v1/photos/uploads", {
      method: "POST", headers, body: JSON.stringify({ idempotencyKey: key,
        guest: { firstName: "Ada", lastName: "Test" }, original: { fileName: "img.png", contentType: "image/png", ...proof } })
    })).json();
    storage.objects.set(new URL(booking.uploadUrl).pathname.slice(1), image);
    const confirmed = await fetch(`${api}/v1/photos/${booking.photoId}/confirm`, {
      method: "POST", headers, body: JSON.stringify(proof)
    });
    assert.equal((await confirmed.json()).durable, true);

    const orphan = randomUUID();
    const originalKey = "originals/" + orphan;
    storage.objects.set(originalKey, image);
    await pool.query(`
      INSERT INTO photos (idempotency_key, request_fingerprint_sha256, guest_first_name,
        guest_last_name, guest_search_key, status, original_object_key, original_sha256,
        original_size_bytes, original_mime_type, original_stored_at, width, height,
        processing_lease_expires_at, processing_attempts)
      VALUES ($1,$2,'A','B','a b','processing',$3,$2,$4,'image/png',now(),8,8,now() - interval '1 minute',1)
    `, [orphan, digest, originalKey, image.length]);

    let ready;
    for (let attempt = 0; attempt < 100; attempt++) {
      ready = await pool.query("SELECT processing_attempts FROM photos WHERE status = 'ready' ORDER BY processing_attempts");
      if (ready.rowCount === 2) break;
      await delay(20);
    }
    assert.deepEqual(ready.rows.map((row) => row.processing_attempts), [1, 2]);
  } finally {
    controller.abort();
    await worker;
  }
  assert.deepEqual(await runProcessing({ pool, storage }), {});
});
