"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { randomUUID } = require("node:crypto");
const { performance } = require("node:perf_hooks");
const sharp = require("sharp");
const { createApp } = require("../src/app");
const { sha256 } = require("../src/http");
const { makeDerivatives } = require("../src/processing");
const { databaseUrl, localDatabase, memoryStorage, serve } = require("./local-services");

const ms = (value) => Number(value.toFixed(1));
const mib = (value) => ms(value / 2 ** 20);

test("synthetic 4,000 and 20,000 gallery rows; 10 to 200 concurrent requests", { skip: !databaseUrl }, async (t) => {
  const pool = await localDatabase(t);
  const api = await serve(t, createApp({ pool, storage: memoryStorage(), corsOrigins: ["https://photos.example"] }));
  await pool.query("UPDATE gallery_settings SET opened_at = now()");
  for (const [first, count] of [[1, 4000], [4001, 20000]]) {
    await pool.query(`
      INSERT INTO photos (idempotency_key, request_fingerprint_sha256, guest_first_name, guest_last_name,
        guest_search_key, status, original_object_key, original_sha256, original_size_bytes, original_mime_type,
        original_stored_at, width, height, consultation_object_key, consultation_version,
        thumbnail_object_key, thumbnail_version, created_at)
      SELECT gen_random_uuid(), repeat('a',64), 'Ada', 'Invité ' || (n % 200), 'ada invite ' || (n % 200),
        'ready', 'originals/o' || n, repeat('b',64), 4000000, 'image/jpeg', now(), 12, 12,
        'consultations/c' || n, 1, 'thumbnails/t' || n, 1, now() - interval '1 hour' + n * interval '1 microsecond'
      FROM generate_series($1::int,$2::int) n
    `, [first, count]);
    await pool.query("ANALYZE photos");
    let cursor = null;
    let seen = 0;
    const began = performance.now();
    const ids = new Set();
    do {
      const response = await fetch(api + "/v1/photos" + (cursor ? "?cursor=" + cursor : ""));
      assert.equal(response.status, 200);
      const page = await response.json();
      for (const photo of page.photos) ids.add(photo.id);
      cursor = page.nextCursor;
      seen += page.photos.length;
      assert.ok(seen <= count);
    } while (cursor);
    assert.equal(seen, count);
    assert.equal(ids.size, count);
    t.diagnostic(JSON.stringify({ photos: count, completeScanMs: ms(performance.now() - began) }));
    for (const clients of [10, 50, 100, 200]) {
      const cpu = process.cpuUsage();
      const start = performance.now();
      const latencies = await Promise.all(Array.from({ length: clients }, async (_, index) => {
        const before = performance.now();
        const response = await fetch(api + "/v1/photos" + (index % 2 ? "?guest=ada&mine=ada%20invite%201" : ""));
        const photos = await response.json();
        if (response.status !== 200 || photos.photos.length < 1) return null;
        return performance.now() - before;
      }));
      const errors = latencies.filter((value) => value === null).length;
      const sorted = latencies.filter((value) => value !== null).sort((a, b) => a - b);
      const duration = performance.now() - start;
      const usage = process.cpuUsage(cpu);
      t.diagnostic(JSON.stringify({ photos: count, clients, p95Ms: ms(sorted[Math.ceil(sorted.length * .95) - 1]),
        requestsPerSecond: ms(clients / duration * 1000), errors,
        processCpuMs: ms((usage.user + usage.system) / 1000), rssMiB: mib(process.memoryUsage().rss), pgConnections: pool.totalCount }));
      assert.equal(errors, 0);
    }
  }

  for (const clients of [10, 50, 100, 200]) {
    const start = performance.now();
    const statuses = await Promise.all(Array.from({ length: clients }, async (_, index) => {
      const idempotencyKey = randomUUID();
      const response = await fetch(api + "/v1/photos/uploads", {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({ idempotencyKey, guest: { firstName: "Ada", lastName: "Invité " + index },
          original: { fileName: "photo.jpg", contentType: "image/jpeg", sizeBytes: 4_000_000, sha256: sha256("simulation") } })
      });
      await response.arrayBuffer();
      return response.status;
    }));
    const errors = statuses.filter((status) => status !== 201).length;
    t.diagnostic(JSON.stringify({ reservations: clients, wallMs: ms(performance.now() - start), errors }));
    assert.equal(errors, 0);
  }
});

test("derivative duration and peak RSS for synthetic JPEG 12, 24 and 48 MP", async (t) => {
  for (const [width, height] of [[4000, 3000], [6000, 4000], [8000, 6000]]) {
    const source = Buffer.from(`<svg width="${width}" height="${height}"><defs><linearGradient id="a"><stop stop-color="#33594b"/><stop offset="1" stop-color="#b93569"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#a)"/></svg>`);
    const original = await sharp(source).jpeg({ quality: 92 }).toBuffer();
    let peak = process.memoryUsage().rss;
    const sample = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 10);
    const start = performance.now();
    const cpu = process.cpuUsage();
    let outputs;
    try {
      outputs = await makeDerivatives(original);
    } finally {
      clearInterval(sample);
    }
    const duration = performance.now() - start;
    const usage = process.cpuUsage(cpu);
    const preview = await sharp(outputs.consultation).metadata();
    const thumb = await sharp(outputs.thumbnail).metadata();
    assert.equal(preview.width, 2000);
    assert.equal(thumb.width, 480);
    t.diagnostic(JSON.stringify({ megapixels: width * height / 1e6, originalBytes: original.length,
      previewBytes: outputs.consultation.length, thumbBytes: outputs.thumbnail.length,
      processingMs: ms(duration), processCpuMs: ms((usage.user + usage.system) / 1000), peakRssMiB: mib(peak) }));
  }
});
